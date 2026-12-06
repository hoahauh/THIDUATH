import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  db,
  hashPassword,
  mapClassRow,
  mapEntryRow,
  mapFeedbackRow,
  mapGoogleSheetSourceRow,
  mapRuleRow,
  mapSanctionRow,
  mapUserRow,
  mapWeekRow,
  verifyPassword,
} from './server/db.ts';
import {
  askLienDoiAssistant,
  generatePedagogicalAdvice,
  parseDutyNoteWithAI,
} from './server/gemini.ts';
import { analyzeGoogleSheetData, commitGoogleSheetImport } from './server/googleSheets.ts';
import { computeClassWeeklySummary, formatScore, RANK_LABELS } from './src/shared/scoring.ts';
import type {
  ClassWeeklySummary,
  GoogleSheetDatasetType,
  GoogleSheetSyncMode,
  ScoringRule,
  UserPublic,
  WeeklySanction,
} from './src/shared/types.ts';

const PORT = 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

interface TokenPayload {
  uid: number;
  role: UserPublic['role'];
  scope: 'full' | 'password_change_only';
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  authUser?: UserPublic;
  tokenScope?: 'full' | 'password_change_only';
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_INITIAL_PASSWORD || '').trim();
}

function isAdminBootstrapped(): boolean {
  if (getEnvAdminPasscode().length > 0) return true;
  const row = db
    .prepare("SELECT password_hash FROM users WHERE username = 'tpt_phuochiep'")
    .get() as { password_hash: string } | undefined;
  return Boolean(row && row.password_hash && row.password_hash.length > 0);
}

function requireAuth(allowPasswordChangeScope = false) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
      return;
    }
    const token = header.slice(7).trim();
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
      return;
    }
    const row = db.prepare('SELECT * FROM users WHERE id = ? AND is_active = 1').get(payload.uid) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(401).json({ error: 'Tài khoản không tồn tại hoặc đã bị khóa.' });
      return;
    }
    const user = mapUserRow(row);
    req.authUser = user;
    req.tokenScope = payload.scope;

    if (!allowPasswordChangeScope && (payload.scope === 'password_change_only' || user.mustChangePassword)) {
      res.status(403).json({
        code: 'PASSWORD_CHANGE_REQUIRED',
        error: 'Bạn cần đổi mật khẩu trong lần đăng nhập đầu tiên trước khi truy cập hệ thống.',
      });
      return;
    }
    next();
  };
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Chức năng này chỉ dành cho Tổng phụ trách Đội (Admin).' });
    return;
  }
  next();
}

function buildSummariesForWeek(weekId: number): ClassWeeklySummary[] {
  const weekRow = db.prepare('SELECT * FROM emulation_weeks WHERE id = ?').get(weekId) as
    | Record<string, unknown>
    | undefined;
  if (!weekRow) return [];
  const weekInfo = mapWeekRow(weekRow);

  const classes = (db.prepare('SELECT * FROM classes ORDER BY grade ASC, name ASC').all() as Record<string, unknown>[]).map(
    mapClassRow,
  );
  const classNameMap = new Map(classes.map((c) => [c.id, c.name]));

  const rules = (db.prepare('SELECT * FROM scoring_rules').all() as Record<string, unknown>[]).map(mapRuleRow);
  const rulesMap = new Map<string, ScoringRule>(rules.map((r) => [r.id, r]));

  const entries = (
    db
      .prepare(
        `SELECT e.*, r.name AS rule_name, r.section AS rule_section, r.category AS rule_category,
                r.category_label AS rule_category_label, r.points AS rule_points,
                r.extra_class_points AS rule_extra_class_points, r.unit AS rule_unit,
                r.applies_to_monthly_only AS applies_to_monthly_only, c.name AS class_name
         FROM score_entries e
         JOIN scoring_rules r ON r.id = e.rule_id
         JOIN classes c ON c.id = e.class_id
         WHERE e.week_id = ?
         ORDER BY e.entry_date DESC, e.id DESC`,
      )
      .all(weekId) as Record<string, unknown>[]
  ).map(mapEntryRow);

  const sanctions = (
    db.prepare('SELECT * FROM weekly_sanctions WHERE week_id = ?').all(weekId) as Record<string, unknown>[]
  ).map(mapSanctionRow);
  const sanctionByClass = new Map<number, WeeklySanction>(sanctions.map((s) => [s.classId, s]));

  // Check if any cancelled red-flag class transfers bonus points to another class
  const transferRecipientBonus = new Map<number, { points: number; fromClassName: string }>();
  for (const s of sanctions) {
    if (s.redFlagCancelled && s.transferredToClassId) {
      // Calculate the cancelled class's raw earned points before cancellation, or standard transfer of 10 bonus points (capped at 100)
      transferRecipientBonus.set(s.transferredToClassId, {
        points: 10,
        fromClassName: classNameMap.get(s.classId) || '',
      });
    }
  }

  const pendingFbRows = db
    .prepare(
      `SELECT class_id, COUNT(*) as cnt FROM teacher_feedback
       WHERE week_id = ? AND status = 'pending'
       GROUP BY class_id`,
    )
    .all(weekId) as Array<{ class_id: number; cnt: number }>;
  const fbMap = new Map(pendingFbRows.map((r) => [r.class_id, r.cnt]));

  return classes.map((classInfo) => {
    const classEntries = entries.filter((e) => e.classId === classInfo.id);
    const sanction = sanctionByClass.get(classInfo.id) || null;
    const transferIn = transferRecipientBonus.get(classInfo.id);

    return computeClassWeeklySummary({
      classInfo,
      weekInfo,
      entries: classEntries,
      rulesMap,
      sanction,
      pendingFeedbackCount: fbMap.get(classInfo.id) || 0,
      transferredBonusPoints: transferIn ? transferIn.points : 0,
      transferredToClassName:
        sanction?.redFlagCancelled && sanction.transferredToClassId
          ? classNameMap.get(sanction.transferredToClassId) || null
          : null,
      transferredFromClassName: transferIn ? transferIn.fromClassName : null,
    });
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // --- AUTH ENDPOINTS ---
  app.get('/api/auth/status', (_req, res) => {
    const bootstrapped = isAdminBootstrapped();
    const envConfigured = getEnvAdminPasscode().length > 0;
    const roster = (
      db
        .prepare(
          'SELECT username, full_name, role, password_hash, must_change_password FROM users WHERE is_active = 1 ORDER BY id ASC',
        )
        .all() as Array<{
        username: string;
        full_name: string;
        role: string;
        password_hash: string;
        must_change_password: number;
      }>
    ).map((u) => ({
      username: u.username,
      fullName: u.full_name,
      role: u.role,
      activated: Boolean(
        (u.username === 'tpt_phuochiep' && envConfigured) || (u.password_hash && u.password_hash.length > 0),
      ),
      mustChangePassword: Boolean(u.must_change_password),
    }));
    res.json({
      bootstrapped,
      envAdminConfigured: envConfigured,
      roster,
    });
  });

  app.post('/api/auth/bootstrap-admin', (req, res) => {
    if (isAdminBootstrapped()) {
      res.status(409).json({ error: 'Tài khoản Tổng phụ trách Đội đã được kích hoạt trước đó.' });
      return;
    }
    const adminPassword = String(req.body?.adminPassword || '');
    const staffTempPassword = String(req.body?.staffTempPassword || '');

    if (adminPassword.length < 8 || adminPassword.length > 128) {
      res.status(400).json({ error: 'Mật khẩu Tổng phụ trách phải có từ 8 đến 128 ký tự.' });
      return;
    }
    if (staffTempPassword && (staffTempPassword.length < 6 || staffTempPassword.length > 128)) {
      res.status(400).json({ error: 'Mật khẩu tạm cấp cho Đội Cờ đỏ / GVCN cần tối thiểu 6 ký tự.' });
      return;
    }

    const adminHash = hashPassword(adminPassword);
    const tx = db.transaction(() => {
      const updated = db
        .prepare(
          "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE username = 'tpt_phuochiep' AND password_hash = ''",
        )
        .run(adminHash);
      if (updated.changes === 0) {
        throw new Error('ALREADY_CLAIMED');
      }
      if (staffTempPassword) {
        const staffUsers = db
          .prepare("SELECT id FROM users WHERE username != 'tpt_phuochiep' AND password_hash = ''")
          .all() as Array<{ id: number }>;
        const stmt = db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?');
        for (const u of staffUsers) {
          stmt.run(hashPassword(staffTempPassword), u.id);
        }
      }
    });

    try {
      tx();
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
        res.status(409).json({ error: 'Tài khoản Tổng phụ trách Đội đã được kích hoạt trước đó.' });
        return;
      }
      throw err;
    }

    const adminRow = db.prepare("SELECT * FROM users WHERE username = 'tpt_phuochiep'").get() as Record<string, unknown>;
    const user = mapUserRow(adminRow);
    const token = signToken({ uid: user.id, role: user.role, scope: 'full' });
    res.json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM users WHERE lower(username) = ? AND is_active = 1')
      .get(username) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
      return;
    }

    const envAdminPass = getEnvAdminPasscode();
    let valid = false;
    if (String(row.username) === 'tpt_phuochiep' && envAdminPass.length > 0) {
      // Configured process.env passcode always overrides fallback hash
      const a = Buffer.from(password);
      const b = Buffer.from(envAdminPass);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      const storedHash = String(row.password_hash || '');
      if (!storedHash) {
        res.status(403).json({
          error:
            'Tài khoản này chưa được Tổng phụ trách cấp mật khẩu ban đầu. Vui lòng liên hệ Tổng phụ trách Đội.',
        });
        return;
      }
      valid = verifyPassword(password, storedHash);
    }

    if (!valid) {
      res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
      return;
    }

    const user = mapUserRow(row);
    const scope = user.mustChangePassword ? 'password_change_only' : 'full';
    const token = signToken({ uid: user.id, role: user.role, scope });
    res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth(true), (req: AuthedRequest, res) => {
    res.json({ user: req.authUser, scope: req.tokenScope });
  });

  app.post('/api/auth/change-password', requireAuth(true), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Vui lòng nhập mật khẩu hiện tại và mật khẩu mới.' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'Mật khẩu mới phải có từ 8 đến 128 ký tự.' });
      return;
    }
    if (newPassword === currentPassword) {
      res.status(400).json({ error: 'Mật khẩu mới không được trùng với mật khẩu tạm ban đầu.' });
      return;
    }

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as {
      password_hash: string;
    };

    const envAdminPass = getEnvAdminPasscode();
    let currentMatches = false;
    if (user.username === 'tpt_phuochiep' && envAdminPass.length > 0) {
      const a = Buffer.from(currentPassword);
      const b = Buffer.from(envAdminPass);
      currentMatches = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      currentMatches = verifyPassword(currentPassword, row.password_hash);
    }

    if (!currentMatches) {
      res.status(400).json({ error: 'Mật khẩu hiện tại không đúng.' });
      return;
    }

    const newHash = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(newHash, user.id);

    const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown>;
    const updatedUser = mapUserRow(updatedRow);
    const fullToken = signToken({ uid: updatedUser.id, role: updatedUser.role, scope: 'full' });
    res.json({ token: fullToken, user: updatedUser });
  });

  // --- CORE DATA ROUTES ---
  app.get('/api/bootstrap-data', requireAuth(), (_req: AuthedRequest, res) => {
    const classes = (db.prepare('SELECT * FROM classes ORDER BY grade ASC, name ASC').all() as Record<string, unknown>[]).map(
      mapClassRow,
    );
    const rules = (db.prepare('SELECT * FROM scoring_rules ORDER BY section ASC, category ASC, id ASC').all() as Record<string, unknown>[]).map(
      mapRuleRow,
    );
    const weeks = (db.prepare('SELECT * FROM emulation_weeks ORDER BY week_number DESC').all() as Record<string, unknown>[]).map(
      mapWeekRow,
    );
    res.json({ classes, rules, weeks });
  });

  app.get('/api/weeks/:weekId/summary', requireAuth(), (req: AuthedRequest, res) => {
    const weekId = Number(req.params.weekId);
    if (!Number.isInteger(weekId) || weekId <= 0) {
      res.status(400).json({ error: 'Mã tuần thi đua không hợp lệ.' });
      return;
    }
    const summaries = buildSummariesForWeek(weekId);
    res.json({ summaries });
  });

  app.get('/api/analytics/period', requireAuth(), (req: AuthedRequest, res) => {
    const scope = String(req.query.scope || 'month'); // 'month' | 'semester'
    const monthNumber = Number(req.query.monthNumber || 12);
    const semester = Number(req.query.semester || 1);

    const weekRows = (
      scope === 'semester'
        ? db.prepare('SELECT * FROM emulation_weeks WHERE semester = ? ORDER BY week_number ASC').all(semester)
        : db.prepare('SELECT * FROM emulation_weeks WHERE month_number = ? ORDER BY week_number ASC').all(monthNumber)
    ) as Record<string, unknown>[];

    const weeks = weekRows.map(mapWeekRow);
    const classes = (db.prepare('SELECT * FROM classes ORDER BY grade ASC, name ASC').all() as Record<string, unknown>[]).map(
      mapClassRow,
    );

    const allWeekSummaries = weeks.map((w) => ({
      week: w,
      summaries: buildSummariesForWeek(w.id),
    }));

    const aggregated = classes.map((cls) => {
      const classWeeks = allWeekSummaries
        .map((ws) => ws.summaries.find((s) => s.classInfo.id === cls.id))
        .filter((s): s is ClassWeeklySummary => Boolean(s));

      const count = classWeeks.length || 1;
      const avgDiscipline =
        Math.round((classWeeks.reduce((acc, s) => acc + s.disciplineScore, 0) / count) * 100) / 100;
      const avgMovement =
        Math.round((classWeeks.reduce((acc, s) => acc + s.movementScore, 0) / count) * 100) / 100;
      const monthlyTaskDeduction = classWeeks.reduce((acc, s) => acc + s.monthlyOnlyDeduction, 0);
      const rawAvgTotal =
        Math.round((classWeeks.reduce((acc, s) => acc + s.finalTotalScore, 0) / count) * 100) / 100;
      const periodScore = Math.max(0, Math.round((rawAvgTotal - monthlyTaskDeduction) * 100) / 100);
      const demotionCount = classWeeks.filter((s) => s.isDemoted).length;
      const cancelledCount = classWeeks.filter((s) => s.isCancelled).length;
      const totalDeductions =
        Math.round(classWeeks.reduce((acc, s) => acc + s.disciplineDeductions, 0) * 100) / 100;
      const totalBonuses =
        Math.round(classWeeks.reduce((acc, s) => acc + s.movementBonuses, 0) * 100) / 100;

      return {
        classInfo: cls,
        weeksCount: classWeeks.length,
        avgDiscipline,
        avgMovement,
        monthlyTaskDeduction,
        periodScore,
        demotionCount,
        cancelledCount,
        totalDeductions,
        totalBonuses,
        weeklyScores: classWeeks.map((s) => ({
          weekNumber: s.weekInfo.weekNumber,
          score: s.finalTotalScore,
          rank: s.finalRank,
        })),
      };
    });

    aggregated.sort((a, b) => b.periodScore - a.periodScore);
    res.json({ weeks, aggregated });
  });

  app.post('/api/weeks', requireAuth(), requireAdmin, (req: AuthedRequest, res) => {
    const weekNumber = Number(req.body?.weekNumber);
    const monthNumber = Number(req.body?.monthNumber);
    const semester = Number(req.body?.semester || 1);
    const startDate = String(req.body?.startDate || '').trim();
    const endDate = String(req.body?.endDate || '').trim();

    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 40) {
      res.status(400).json({ error: 'Số tuần phải từ 1 đến 40.' });
      return;
    }
    if (!Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12) {
      res.status(400).json({ error: 'Tháng phải từ 1 đến 12.' });
      return;
    }
    if (!startDate || !endDate) {
      res.status(400).json({ error: 'Vui lòng nhập ngày bắt đầu và kết thúc tuần.' });
      return;
    }

    try {
      const info = db
        .prepare(
          `INSERT INTO emulation_weeks (week_number, month_number, semester, school_year, start_date, end_date, status)
           VALUES (?, ?, ?, '2026–2027', ?, ?, 'open')`,
        )
        .run(weekNumber, monthNumber, semester === 2 ? 2 : 1, startDate, endDate);
      const row = db.prepare('SELECT * FROM emulation_weeks WHERE id = ?').get(info.lastInsertRowid) as Record<
        string,
        unknown
      >;
      res.status(201).json({ week: mapWeekRow(row) });
    } catch {
      res.status(409).json({ error: `Tuần ${weekNumber} đã tồn tại trong hệ thống.` });
    }
  });

  app.patch('/api/weeks/:weekId/status', requireAuth(), requireAdmin, (req: AuthedRequest, res) => {
    const weekId = Number(req.params.weekId);
    const status = req.body?.status === 'approved' ? 'approved' : 'open';
    const user = req.authUser!;

    const exists = db.prepare('SELECT id FROM emulation_weeks WHERE id = ?').get(weekId);
    if (!exists) {
      res.status(404).json({ error: 'Không tìm thấy tuần thi đua.' });
      return;
    }

    if (status === 'approved') {
      db.prepare(
        "UPDATE emulation_weeks SET status = 'approved', approved_by = ?, approved_at = datetime('now') WHERE id = ?",
      ).run(user.fullName, weekId);
    } else {
      db.prepare("UPDATE emulation_weeks SET status = 'open', approved_by = NULL, approved_at = NULL WHERE id = ?").run(
        weekId,
      );
    }
    const row = db.prepare('SELECT * FROM emulation_weeks WHERE id = ?').get(weekId) as Record<string, unknown>;
    res.json({ week: mapWeekRow(row) });
  });

  // --- SCORE ENTRIES (NỀ NẾP & PHONG TRÀO) ---
  app.get('/api/entries', requireAuth(), (req: AuthedRequest, res) => {
    const weekId = Number(req.query.weekId);
    const classId = req.query.classId ? Number(req.query.classId) : null;
    const user = req.authUser!;

    if (!Number.isInteger(weekId) || weekId <= 0) {
      res.status(400).json({ error: 'Thiếu mã tuần thi đua.' });
      return;
    }

    // Homeroom teachers only inspect detailed log entries of their own homeroom class
    if (user.role === 'homeroom_teacher') {
      const allowedClassId = user.assignedClassIds[0];
      if (!allowedClassId || (classId && classId !== allowedClassId)) {
        res.status(403).json({ error: 'Giáo viên chủ nhiệm chỉ xem được sổ ghi nhận chi tiết của lớp mình phụ trách.' });
        return;
      }
      const rows = db
        .prepare(
          `SELECT e.*, r.name AS rule_name, r.section AS rule_section, r.category AS rule_category,
                  r.category_label AS rule_category_label, r.points AS rule_points,
                  r.extra_class_points AS rule_extra_class_points, r.unit AS rule_unit,
                  r.applies_to_monthly_only AS applies_to_monthly_only, c.name AS class_name
           FROM score_entries e
           JOIN scoring_rules r ON r.id = e.rule_id
           JOIN classes c ON c.id = e.class_id
           WHERE e.week_id = ? AND e.class_id = ?
           ORDER BY e.entry_date DESC, e.id DESC`,
        )
        .all(weekId, allowedClassId) as Record<string, unknown>[];
      res.json({ entries: rows.map(mapEntryRow) });
      return;
    }

    const rows = classId
      ? (db
          .prepare(
            `SELECT e.*, r.name AS rule_name, r.section AS rule_section, r.category AS rule_category,
                    r.category_label AS rule_category_label, r.points AS rule_points,
                    r.extra_class_points AS rule_extra_class_points, r.unit AS rule_unit,
                    r.applies_to_monthly_only AS applies_to_monthly_only, c.name AS class_name
             FROM score_entries e
             JOIN scoring_rules r ON r.id = e.rule_id
             JOIN classes c ON c.id = e.class_id
             WHERE e.week_id = ? AND e.class_id = ?
             ORDER BY e.entry_date DESC, e.id DESC`,
          )
          .all(weekId, classId) as Record<string, unknown>[])
      : (db
          .prepare(
            `SELECT e.*, r.name AS rule_name, r.section AS rule_section, r.category AS rule_category,
                    r.category_label AS rule_category_label, r.points AS rule_points,
                    r.extra_class_points AS rule_extra_class_points, r.unit AS rule_unit,
                    r.applies_to_monthly_only AS applies_to_monthly_only, c.name AS class_name
             FROM score_entries e
             JOIN scoring_rules r ON r.id = e.rule_id
             JOIN classes c ON c.id = e.class_id
             WHERE e.week_id = ?
             ORDER BY e.entry_date DESC, e.id DESC`,
          )
          .all(weekId) as Record<string, unknown>[]);

    res.json({ entries: rows.map(mapEntryRow) });
  });

  app.post('/api/entries', requireAuth(), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== 'admin' && user.role !== 'red_flag') {
      res.status(403).json({ error: 'Chỉ Tổng phụ trách và Đội Cờ đỏ mới có quyền ghi nhận điểm thi đua.' });
      return;
    }

    const weekId = Number(req.body?.weekId);
    const classId = Number(req.body?.classId);
    const ruleId = String(req.body?.ruleId || '').trim();
    const entryDate = String(req.body?.entryDate || '').trim();
    const session = req.body?.session === 'chieu' || req.body?.session === 'ca_ngay' ? req.body.session : 'sang';
    const quantity = Number(req.body?.quantity || 1);
    const note = String(req.body?.note || '').trim().slice(0, 400);

    if (!Number.isInteger(weekId) || !Number.isInteger(classId) || !ruleId || !entryDate) {
      res.status(400).json({ error: 'Vui lòng điền đầy đủ thông tin lớp, ngày, tuần và tiêu chí chấm điểm.' });
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      res.status(400).json({ error: 'Số lượng vi phạm / thành tích phải từ 1 đến 100.' });
      return;
    }

    if (user.role === 'red_flag' && !user.assignedClassIds.includes(classId)) {
      res.status(403).json({ error: 'Đội Cờ đỏ chỉ được nhập điểm cho các lớp được phân công phụ trách.' });
      return;
    }

    const weekRow = db.prepare('SELECT status FROM emulation_weeks WHERE id = ?').get(weekId) as
      | { status: string }
      | undefined;
    if (!weekRow) {
      res.status(404).json({ error: 'Tuần thi đua không tồn tại.' });
      return;
    }
    if (weekRow.status === 'approved' && user.role !== 'admin') {
      res.status(403).json({ error: 'Tuần thi đua này đã được Tổng phụ trách duyệt chốt, không thể chỉnh sửa.' });
      return;
    }

    const ruleRow = db.prepare('SELECT id FROM scoring_rules WHERE id = ? AND is_active = 1').get(ruleId);
    if (!ruleRow) {
      res.status(400).json({ error: 'Tiêu chí chấm điểm không hợp lệ hoặc đang tạm ngưng.' });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO score_entries (week_id, class_id, rule_id, entry_date, session, quantity, note, created_by_user_id, created_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(weekId, classId, ruleId, entryDate, session, quantity, note, user.id, user.fullName);

    const inserted = db
      .prepare(
        `SELECT e.*, r.name AS rule_name, r.section AS rule_section, r.category AS rule_category,
                r.category_label AS rule_category_label, r.points AS rule_points,
                r.extra_class_points AS rule_extra_class_points, r.unit AS rule_unit,
                r.applies_to_monthly_only AS applies_to_monthly_only, c.name AS class_name
         FROM score_entries e
         JOIN scoring_rules r ON r.id = e.rule_id
         JOIN classes c ON c.id = e.class_id
         WHERE e.id = ?`,
      )
      .get(info.lastInsertRowid) as Record<string, unknown>;

    res.status(201).json({ entry: mapEntryRow(inserted) });
  });

  app.delete('/api/entries/:entryId', requireAuth(), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== 'admin' && user.role !== 'red_flag') {
      res.status(403).json({ error: 'Bạn không có quyền xóa bản ghi điểm.' });
      return;
    }

    const entryId = Number(req.params.entryId);
    const existing = db
      .prepare(
        `SELECT e.*, w.status AS week_status FROM score_entries e
         JOIN emulation_weeks w ON w.id = e.week_id WHERE e.id = ?`,
      )
      .get(entryId) as { id: number; class_id: number; created_by_user_id: number; week_status: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy bản ghi cần xóa.' });
      return;
    }
    if (user.role === 'red_flag') {
      if (existing.week_status === 'approved') {
        res.status(403).json({ error: 'Tuần thi đua đã chốt duyệt, không thể xóa bản ghi.' });
        return;
      }
      if (!user.assignedClassIds.includes(existing.class_id)) {
        res.status(403).json({ error: 'Bạn chỉ được xóa bản ghi thuộc lớp mình phụ trách.' });
        return;
      }
    }

    db.prepare('DELETE FROM score_entries WHERE id = ?').run(entryId);
    res.json({ deleted: true });
  });

  // --- SANCTIONS & RANK DEMOTIONS (ADMIN ONLY — Section 3.3) ---
  app.put('/api/sanctions/:weekId/:classId', requireAuth(), requireAdmin, (req: AuthedRequest, res) => {
    const weekId = Number(req.params.weekId);
    const classId = Number(req.params.classId);
    if (!Number.isInteger(weekId) || !Number.isInteger(classId)) {
      res.status(400).json({ error: 'Tham số tuần hoặc lớp không hợp lệ.' });
      return;
    }

    const fraudPenalty = req.body?.fraudPenalty ? 1 : 0;
    const fraudNote = String(req.body?.fraudNote || '').trim().slice(0, 400);
    const redFlagCancelled = req.body?.redFlagCancelled ? 1 : 0;
    const transferredToClassId =
      redFlagCancelled && Number.isInteger(Number(req.body?.transferredToClassId)) && Number(req.body?.transferredToClassId) !== classId
        ? Number(req.body.transferredToClassId)
        : null;
    const transferNote = String(req.body?.transferNote || '').trim().slice(0, 400);
    const schoolViolence = req.body?.schoolViolence ? 1 : 0;
    const noPeriodicMeeting = req.body?.noPeriodicMeeting ? 1 : 0;
    const unpaidFundOver5 = req.body?.unpaidFundOver5 ? 1 : 0;
    const demotionNote = String(req.body?.demotionNote || '').trim().slice(0, 400);
    const pedagogicalAdvice = String(req.body?.pedagogicalAdvice || '').trim().slice(0, 1000);
    const updatedBy = req.authUser!.fullName;

    db.prepare(
      `INSERT INTO weekly_sanctions
         (week_id, class_id, fraud_penalty, fraud_note, red_flag_cancelled, transferred_to_class_id,
          transfer_note, school_violence, no_periodic_meeting, unpaid_fund_over_5, demotion_note,
          pedagogical_advice, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(week_id, class_id) DO UPDATE SET
         fraud_penalty = excluded.fraud_penalty,
         fraud_note = excluded.fraud_note,
         red_flag_cancelled = excluded.red_flag_cancelled,
         transferred_to_class_id = excluded.transferred_to_class_id,
         transfer_note = excluded.transfer_note,
         school_violence = excluded.school_violence,
         no_periodic_meeting = excluded.no_periodic_meeting,
         unpaid_fund_over_5 = excluded.unpaid_fund_over_5,
         demotion_note = excluded.demotion_note,
         pedagogical_advice = excluded.pedagogical_advice,
         updated_by = excluded.updated_by,
         updated_at = datetime('now')`,
    ).run(
      weekId,
      classId,
      fraudPenalty,
      fraudNote,
      redFlagCancelled,
      transferredToClassId,
      transferNote,
      schoolViolence,
      noPeriodicMeeting,
      unpaidFundOver5,
      demotionNote,
      pedagogicalAdvice,
      updatedBy,
    );

    const row = db
      .prepare('SELECT * FROM weekly_sanctions WHERE week_id = ? AND class_id = ?')
      .get(weekId, classId) as Record<string, unknown>;
    res.json({ sanction: mapSanctionRow(row) });
  });

  // --- TEACHER FEEDBACK / PETITIONS (GVCN & ADMIN) ---
  app.get('/api/feedback', requireAuth(), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const weekId = req.query.weekId ? Number(req.query.weekId) : null;

    if (user.role === 'homeroom_teacher') {
      const classId = user.assignedClassIds[0];
      if (!classId) {
        res.json({ feedback: [] });
        return;
      }
      const rows = (
        weekId
          ? db
              .prepare(
                `SELECT f.*, c.name AS class_name FROM teacher_feedback f
                 JOIN classes c ON c.id = f.class_id
                 WHERE f.class_id = ? AND f.week_id = ?
                 ORDER BY f.created_at DESC, f.id DESC`,
              )
              .all(classId, weekId)
          : db
              .prepare(
                `SELECT f.*, c.name AS class_name FROM teacher_feedback f
                 JOIN classes c ON c.id = f.class_id
                 WHERE f.class_id = ?
                 ORDER BY f.created_at DESC, f.id DESC`,
              )
              .all(classId)
      ) as Record<string, unknown>[];
      res.json({ feedback: rows.map(mapFeedbackRow) });
      return;
    }

    const rows = (
      weekId
        ? db
            .prepare(
              `SELECT f.*, c.name AS class_name FROM teacher_feedback f
               JOIN classes c ON c.id = f.class_id
               WHERE f.week_id = ?
               ORDER BY f.status ASC, f.created_at DESC, f.id DESC`,
            )
            .all(weekId)
        : db
            .prepare(
              `SELECT f.*, c.name AS class_name FROM teacher_feedback f
               JOIN classes c ON c.id = f.class_id
               ORDER BY f.status ASC, f.created_at DESC, f.id DESC`,
            )
            .all()
    ) as Record<string, unknown>[];
    res.json({ feedback: rows.map(mapFeedbackRow) });
  });

  app.post('/api/feedback', requireAuth(), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const weekId = Number(req.body?.weekId);
    const classId = Number(req.body?.classId);
    const subject = String(req.body?.subject || '').trim().slice(0, 160);
    const message = String(req.body?.message || '').trim().slice(0, 1500);

    if (!Number.isInteger(weekId) || !Number.isInteger(classId) || !subject || !message) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ tiêu đề và nội dung kiến nghị.' });
      return;
    }
    if (user.role === 'homeroom_teacher' && !user.assignedClassIds.includes(classId)) {
      res.status(403).json({ error: 'Giáo viên chủ nhiệm chỉ gửi kiến nghị cho lớp mình phụ trách.' });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO teacher_feedback (week_id, class_id, author_user_id, author_name, subject, message, status)
         VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      )
      .run(weekId, classId, user.id, user.fullName, subject, message);

    const row = db
      .prepare(
        `SELECT f.*, c.name AS class_name FROM teacher_feedback f
         JOIN classes c ON c.id = f.class_id WHERE f.id = ?`,
      )
      .get(info.lastInsertRowid) as Record<string, unknown>;
    res.status(201).json({ feedback: mapFeedbackRow(row) });
  });

  app.patch('/api/feedback/:id/reply', requireAuth(), requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const adminReply = String(req.body?.adminReply || '').trim().slice(0, 1500);
    const status = req.body?.status === 'reviewed' ? 'reviewed' : 'resolved';

    if (!adminReply) {
      res.status(400).json({ error: 'Vui lòng nhập nội dung phản hồi của Tổng phụ trách Đội.' });
      return;
    }

    const updated = db
      .prepare(
        `UPDATE teacher_feedback
         SET admin_reply = ?, status = ?, replied_by = ?, replied_at = datetime('now')
         WHERE id = ?`,
      )
      .run(adminReply, status, req.authUser!.fullName, id);

    if (updated.changes === 0) {
      res.status(404).json({ error: 'Không tìm thấy kiến nghị cần phản hồi.' });
      return;
    }

    const row = db
      .prepare(
        `SELECT f.*, c.name AS class_name FROM teacher_feedback f
         JOIN classes c ON c.id = f.class_id WHERE f.id = ?`,
      )
      .get(id) as Record<string, unknown>;
    res.json({ feedback: mapFeedbackRow(row) });
  });

  // --- SCORING RULES CONFIGURATION (ADMIN ONLY) ---
  app.patch('/api/rules/:ruleId', requireAuth(), requireAdmin, (req: AuthedRequest, res) => {
    const ruleId = String(req.params.ruleId || '');
    const name = String(req.body?.name || '').trim().slice(0, 200);
    const points = Number(req.body?.points);
    const extraClassPoints = Number(req.body?.extraClassPoints ?? 0);
    const note = String(req.body?.note || '').trim().slice(0, 400);
    const isActive = req.body?.isActive === false ? 0 : 1;

    if (!name || Number.isNaN(points) || points < -50 || points > 50) {
      res.status(400).json({ error: 'Tên tiêu chí hoặc mức điểm không hợp lệ (từ -50 đến +50).' });
      return;
    }

    const updated = db
      .prepare(
        'UPDATE scoring_rules SET name = ?, points = ?, extra_class_points = ?, note = ?, is_active = ? WHERE id = ?',
      )
      .run(name, points, Number.isNaN(extraClassPoints) ? 0 : extraClassPoints, note, isActive, ruleId);

    if (updated.changes === 0) {
      res.status(404).json({ error: 'Không tìm thấy tiêu chí cần cập nhật.' });
      return;
    }

    const row = db.prepare('SELECT * FROM scoring_rules WHERE id = ?').get(ruleId) as Record<string, unknown>;
    res.json({ rule: mapRuleRow(row) });
  });

  // --- USER & ACCOUNT MANAGEMENT (ADMIN ONLY) ---
  app.get('/api/admin/users', requireAuth(), requireAdmin, (_req, res) => {
    const rows = db.prepare('SELECT * FROM users ORDER BY id ASC').all() as Record<string, unknown>[];
    res.json({ users: rows.map(mapUserRow) });
  });

  app.post('/api/admin/users', requireAuth(), requireAdmin, (req, res) => {
    const username = String(req.body?.username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '');
    const fullName = String(req.body?.fullName || '').trim().slice(0, 120);
    const role = req.body?.role as UserPublic['role'];
    const tempPassword = String(req.body?.tempPassword || '');
    const assignedClassIds = Array.isArray(req.body?.assignedClassIds)
      ? req.body.assignedClassIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];

    if (!username || username.length < 3 || !fullName) {
      res.status(400).json({ error: 'Tên đăng nhập (>= 3 ký tự) và họ tên là bắt buộc.' });
      return;
    }
    if (!['admin', 'red_flag', 'homeroom_teacher'].includes(role)) {
      res.status(400).json({ error: 'Vai trò phân quyền không hợp lệ.' });
      return;
    }
    if (tempPassword.length < 6 || tempPassword.length > 128) {
      res.status(400).json({ error: 'Mật khẩu tạm ban đầu phải có tối thiểu 6 ký tự.' });
      return;
    }

    try {
      const info = db
        .prepare(
          `INSERT INTO users (username, full_name, role, password_hash, assigned_class_ids, must_change_password, is_active)
           VALUES (?, ?, ?, ?, ?, 1, 1)`,
        )
        .run(username, fullName, role, hashPassword(tempPassword), JSON.stringify(assignedClassIds));
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
      res.status(201).json({ user: mapUserRow(row) });
    } catch {
      res.status(409).json({ error: `Tên đăng nhập "${username}" đã tồn tại.` });
    }
  });

  app.patch('/api/admin/users/:userId', requireAuth(), requireAdmin, (req, res) => {
    const userId = Number(req.params.userId);
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }

    const fullName = req.body?.fullName ? String(req.body.fullName).trim().slice(0, 120) : String(existing.full_name);
    const assignedClassIds = Array.isArray(req.body?.assignedClassIds)
      ? JSON.stringify(req.body.assignedClassIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))
      : String(existing.assigned_class_ids);
    const isActive =
      req.body?.isActive !== undefined && String(existing.username) !== 'tpt_phuochiep'
        ? req.body.isActive
          ? 1
          : 0
        : Number(existing.is_active);
    const resetPassword = req.body?.resetPassword ? String(req.body.resetPassword) : '';

    if (resetPassword) {
      if (resetPassword.length < 6 || resetPassword.length > 128) {
        res.status(400).json({ error: 'Mật khẩu cấp lại phải có tối thiểu 6 ký tự.' });
        return;
      }
      db.prepare(
        'UPDATE users SET full_name = ?, assigned_class_ids = ?, is_active = ?, password_hash = ?, must_change_password = 1 WHERE id = ?',
      ).run(fullName, assignedClassIds, isActive, hashPassword(resetPassword), userId);
    } else {
      db.prepare('UPDATE users SET full_name = ?, assigned_class_ids = ?, is_active = ? WHERE id = ?').run(
        fullName,
        assignedClassIds,
        isActive,
        userId,
      );
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
    res.json({ user: mapUserRow(updated) });
  });

  // --- GOOGLE SHEET ONLINE DATABASE SYNC (ADMIN ONLY) ---
  const VALID_SHEET_DATASETS = new Set<GoogleSheetDatasetType>(['entries', 'classes', 'rules', 'weeks']);

  app.get('/api/admin/google-sheets/sources', requireAuth(), requireAdmin, (_req, res) => {
    const rows = db.prepare('SELECT * FROM google_sheet_sources ORDER BY id DESC').all() as Record<string, unknown>[];
    res.json({ sources: rows.map(mapGoogleSheetSourceRow) });
  });

  app.post('/api/admin/google-sheets/sources', requireAuth(), requireAdmin, (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 120);
    const sheetUrl = String(req.body?.sheetUrl || '').trim().slice(0, 1000);
    const datasetType = String(req.body?.datasetType || 'entries') as GoogleSheetDatasetType;
    const sheetTabName = String(req.body?.sheetTabName || '').trim().slice(0, 100);
    const syncMode: GoogleSheetSyncMode = req.body?.syncMode === 'replace' ? 'replace' : 'upsert';

    if (!name || !sheetUrl) {
      res.status(400).json({ error: 'Vui lòng nhập tên nguồn dữ liệu và đường dẫn Google Sheet.' });
      return;
    }
    if (!VALID_SHEET_DATASETS.has(datasetType)) {
      res.status(400).json({ error: 'Loại dữ liệu đồng bộ không hợp lệ.' });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO google_sheet_sources (name, sheet_url, dataset_type, sheet_tab_name, sync_mode)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(name, sheetUrl, datasetType, sheetTabName, syncMode);

    const row = db
      .prepare('SELECT * FROM google_sheet_sources WHERE id = ?')
      .get(info.lastInsertRowid) as Record<string, unknown>;
    res.status(201).json({ source: mapGoogleSheetSourceRow(row) });
  });

  app.delete('/api/admin/google-sheets/sources/:id', requireAuth(), requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Mã nguồn không hợp lệ.' });
      return;
    }
    const deleted = db.prepare('DELETE FROM google_sheet_sources WHERE id = ?').run(id);
    if (deleted.changes === 0) {
      res.status(404).json({ error: 'Không tìm thấy cấu hình Google Sheet cần xóa.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/admin/google-sheets/preview', requireAuth(), requireAdmin, async (req, res) => {
    const sheetUrl = String(req.body?.sheetUrl || '').trim();
    const datasetType = String(req.body?.datasetType || 'entries') as GoogleSheetDatasetType;
    const sheetTabName = String(req.body?.sheetTabName || '').trim();
    const defaultWeekId = req.body?.defaultWeekId ? Number(req.body.defaultWeekId) : null;

    if (!VALID_SHEET_DATASETS.has(datasetType)) {
      res.status(400).json({ error: 'Loại dữ liệu không hợp lệ.' });
      return;
    }

    try {
      const analysis = await analyzeGoogleSheetData({
        db,
        datasetType,
        sheetUrl,
        sheetTabName,
        defaultWeekId,
      });
      res.json({
        datasetType,
        resolvedUrl: analysis.resolvedUrl,
        headers: analysis.headers,
        totalRows: analysis.totalRows,
        validCount: analysis.prepared.items.length,
        issues: analysis.issues,
        previewRows: analysis.previewRows,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể đọc dữ liệu từ Google Sheet.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/admin/google-sheets/sync', requireAuth(), requireAdmin, async (req: AuthedRequest, res) => {
    const sheetUrl = String(req.body?.sheetUrl || '').trim();
    const datasetType = String(req.body?.datasetType || 'entries') as GoogleSheetDatasetType;
    const sheetTabName = String(req.body?.sheetTabName || '').trim();
    const syncMode: GoogleSheetSyncMode = req.body?.syncMode === 'replace' ? 'replace' : 'upsert';
    const defaultWeekId = req.body?.defaultWeekId ? Number(req.body.defaultWeekId) : null;
    const sourceId = req.body?.sourceId ? Number(req.body.sourceId) : null;

    if (!VALID_SHEET_DATASETS.has(datasetType)) {
      res.status(400).json({ error: 'Loại dữ liệu không hợp lệ.' });
      return;
    }

    try {
      const analysis = await analyzeGoogleSheetData({
        db,
        datasetType,
        sheetUrl,
        sheetTabName,
        defaultWeekId,
      });

      if (analysis.prepared.items.length === 0) {
        const firstIssue = analysis.issues[0]?.message || 'Không có dòng dữ liệu hợp lệ nào để nhập vào hệ thống.';
        res.status(400).json({ error: firstIssue, issues: analysis.issues });
        return;
      }

      const result = commitGoogleSheetImport({
        db,
        analysis,
        syncMode,
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
      });

      if (sourceId && Number.isInteger(sourceId)) {
        db.prepare(
          `UPDATE google_sheet_sources
           SET last_synced_at = datetime('now'), last_sync_summary = ?
           WHERE id = ?`,
        ).run(result.summary, sourceId);
      }

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Đồng bộ dữ liệu từ Google Sheet thất bại.';
      res.status(400).json({ error: message });
    }
  });

  // --- GEMINI AI ROUTES (SERVER-SIDE ONLY) ---
  app.post('/api/gemini/pedagogical-advice', requireAuth(), async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const weekId = Number(req.body?.weekId);
    const classId = Number(req.body?.classId);
    if (!Number.isInteger(weekId) || !Number.isInteger(classId)) {
      res.status(400).json({ error: 'Thiếu mã tuần hoặc mã lớp.' });
      return;
    }
    if (user.role === 'homeroom_teacher' && !user.assignedClassIds.includes(classId)) {
      res.status(403).json({ error: 'Giáo viên chủ nhiệm chỉ tạo kiến nghị cho lớp mình phụ trách.' });
      return;
    }

    const summaries = buildSummariesForWeek(weekId);
    const target = summaries.find((s) => s.classInfo.id === classId);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy dữ liệu thi đua của lớp trong tuần này.' });
      return;
    }

    try {
      const advice = await generatePedagogicalAdvice(target);
      if (req.authUser?.role === 'admin') {
        db.prepare(
          `INSERT INTO weekly_sanctions (week_id, class_id, pedagogical_advice, updated_by, updated_at)
           VALUES (?, ?, ?, ?, datetime('now'))
           ON CONFLICT(week_id, class_id) DO UPDATE SET
             pedagogical_advice = excluded.pedagogical_advice,
             updated_by = excluded.updated_by,
             updated_at = datetime('now')`,
        ).run(weekId, classId, advice, req.authUser.fullName);
      }
      res.json({ advice });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi kết nối tới Trợ lý AI Gemini.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/gemini/parse-duty-note', requireAuth(), async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== 'admin' && user.role !== 'red_flag') {
      res.status(403).json({ error: 'Chỉ Tổng phụ trách và Đội Cờ đỏ được sử dụng công cụ bóc tách sổ trực.' });
      return;
    }
    const rawText = String(req.body?.rawText || '').trim();
    if (rawText.length < 5 || rawText.length > 2500) {
      res.status(400).json({ error: 'Vui lòng nhập nội dung ghi chép sổ trực từ 5 đến 2500 ký tự.' });
      return;
    }

    try {
      const rules = (db.prepare('SELECT * FROM scoring_rules WHERE is_active = 1').all() as Record<string, unknown>[]).map(
        mapRuleRow,
      );
      const parsed = await parseDutyNoteWithAI({ rawText, rules });
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể phân tích ghi chép sổ trực lúc này.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/gemini/assistant', requireAuth(), async (req: AuthedRequest, res) => {
    const question = String(req.body?.question || '').trim();
    const weekId = req.body?.weekId ? Number(req.body.weekId) : null;
    if (question.length < 2 || question.length > 2000) {
      res.status(400).json({ error: 'Vui lòng nhập câu hỏi từ 2 đến 2000 ký tự.' });
      return;
    }

    let contextSummary = '';
    if (weekId && Number.isInteger(weekId)) {
      const summaries = buildSummariesForWeek(weekId);
      if (summaries.length > 0) {
        const w = summaries[0].weekInfo;
        contextSummary =
          `Tuần ${w.weekNumber} (Tháng ${w.monthNumber}, HK${w.semester}, ${w.startDate} → ${w.endDate}):\n` +
          summaries
            .map(
              (s) =>
                `- Lớp ${s.classInfo.name} (${s.classInfo.homeroomTeacher}): Nề nếp ${formatScore(s.disciplineScore)}/60, Học tập 0, Phong trào ${formatScore(s.movementScore)}/40, Tổng ${formatScore(s.finalTotalScore)}/100, Xếp loại: ${RANK_LABELS[s.finalRank]}${s.isDemoted ? ` (Hạ bậc: ${s.demotionReasons.join(', ')})` : ''}${s.fraudPenaltyPoints > 0 ? ' (Trừ 20đ gian lận)' : ''}`,
            )
            .join('\n');
      }
    }

    try {
      const answer = await askLienDoiAssistant({ question, contextSummary });
      res.json({ answer });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể kết nối Trợ lý Liên đội lúc này.';
      res.status(502).json({ error: message });
    }
  });

  // --- VITE / STATIC FRONTEND SERVING ---
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'));
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Liên đội TH&THCS Phước Hiệp server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
