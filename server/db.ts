import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { DEFAULT_SCORING_RULES } from '../src/shared/scoring.ts';
import type {
  EmulationWeek,
  GoogleSheetDatasetType,
  GoogleSheetSource,
  GoogleSheetSyncMode,
  SchoolClass,
  ScoreEntry,
  ScoringRule,
  TeacherFeedback,
  UserPublic,
  UserRole,
  WeeklySanction,
} from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'lien_doi_phuoc_hiep.db');
export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// --- Password Hashing (scrypt + per-user random salt) ---
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// --- Schema Initialization ---
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'red_flag', 'homeroom_teacher')),
    password_hash TEXT NOT NULL DEFAULT '',
    assigned_class_ids TEXT NOT NULL DEFAULT '[]',
    must_change_password INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    grade INTEGER NOT NULL,
    unit_type TEXT NOT NULL CHECK(unit_type IN ('sao_nhi_dong', 'chi_doi')),
    unit_title TEXT NOT NULL,
    homeroom_teacher TEXT NOT NULL,
    student_count INTEGER NOT NULL DEFAULT 32
  );

  CREATE TABLE IF NOT EXISTS scoring_rules (
    id TEXT PRIMARY KEY,
    section TEXT NOT NULL CHECK(section IN ('discipline', 'movement')),
    category TEXT NOT NULL,
    category_label TEXT NOT NULL,
    name TEXT NOT NULL,
    points REAL NOT NULL,
    extra_class_points REAL NOT NULL DEFAULT 0,
    unit TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    applies_to_monthly_only INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS emulation_weeks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    week_number INTEGER UNIQUE NOT NULL,
    month_number INTEGER NOT NULL,
    semester INTEGER NOT NULL DEFAULT 1,
    school_year TEXT NOT NULL DEFAULT '2026–2027',
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'approved')),
    approved_by TEXT,
    approved_at TEXT
  );

  CREATE TABLE IF NOT EXISTS score_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    week_id INTEGER NOT NULL REFERENCES emulation_weeks(id) ON DELETE CASCADE,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    rule_id TEXT NOT NULL REFERENCES scoring_rules(id),
    entry_date TEXT NOT NULL,
    session TEXT NOT NULL DEFAULT 'sang' CHECK(session IN ('sang', 'chieu', 'ca_ngay')),
    quantity INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    created_by_user_id INTEGER NOT NULL REFERENCES users(id),
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS weekly_sanctions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    week_id INTEGER NOT NULL REFERENCES emulation_weeks(id) ON DELETE CASCADE,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    fraud_penalty INTEGER NOT NULL DEFAULT 0,
    fraud_note TEXT NOT NULL DEFAULT '',
    red_flag_cancelled INTEGER NOT NULL DEFAULT 0,
    transferred_to_class_id INTEGER REFERENCES classes(id),
    transfer_note TEXT NOT NULL DEFAULT '',
    school_violence INTEGER NOT NULL DEFAULT 0,
    no_periodic_meeting INTEGER NOT NULL DEFAULT 0,
    unpaid_fund_over_5 INTEGER NOT NULL DEFAULT 0,
    demotion_note TEXT NOT NULL DEFAULT '',
    pedagogical_advice TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(week_id, class_id)
  );

  CREATE TABLE IF NOT EXISTS teacher_feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    week_id INTEGER NOT NULL REFERENCES emulation_weeks(id) ON DELETE CASCADE,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    author_user_id INTEGER NOT NULL REFERENCES users(id),
    author_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'reviewed', 'resolved')),
    admin_reply TEXT NOT NULL DEFAULT '',
    replied_by TEXT,
    replied_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS google_sheet_sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sheet_url TEXT NOT NULL,
    dataset_type TEXT NOT NULL CHECK(dataset_type IN ('entries', 'classes', 'rules', 'weeks')),
    sheet_tab_name TEXT NOT NULL DEFAULT '',
    sync_mode TEXT NOT NULL DEFAULT 'upsert' CHECK(sync_mode IN ('upsert', 'replace')),
    last_synced_at TEXT,
    last_sync_summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// --- Seed Initial Domain Data (Idempotent) ---
function seedDatabase(): void {
  // 1. Scoring rules
  const ruleCount = (db.prepare('SELECT COUNT(*) as c FROM scoring_rules').get() as { c: number }).c;
  if (ruleCount === 0) {
    const insertRule = db.prepare(`
      INSERT INTO scoring_rules
        (id, section, category, category_label, name, points, extra_class_points, unit, note, applies_to_monthly_only, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const tx = db.transaction(() => {
      for (const r of DEFAULT_SCORING_RULES) {
        insertRule.run(
          r.id,
          r.section,
          r.category,
          r.categoryLabel,
          r.name,
          r.points,
          r.extraClassPoints,
          r.unit,
          r.note,
          r.appliesToMonthlyOnly ? 1 : 0,
          r.isActive ? 1 : 0,
        );
      }
    });
    tx();
  }

  // 2. Primary Classes (Sao Nhi đồng Khối 1-3 & Chi đội Khối 4-5)
  const classCount = (db.prepare('SELECT COUNT(*) as c FROM classes').get() as { c: number }).c;
  if (classCount === 0) {
    const classesSeed = [
      { name: '1A', grade: 1, unitType: 'sao_nhi_dong', unitTitle: 'Sao Chăm Ngoan', teacher: 'Cô Nguyễn Thị Lan', count: 31 },
      { name: '1B', grade: 1, unitType: 'sao_nhi_dong', unitTitle: 'Sao Vâng Lời', teacher: 'Cô Trần Thị Thu Hà', count: 30 },
      { name: '2A', grade: 2, unitType: 'sao_nhi_dong', unitTitle: 'Sao Đoàn Kết', teacher: 'Cô Phạm Ngọc Bích', count: 32 },
      { name: '2B', grade: 2, unitType: 'sao_nhi_dong', unitTitle: 'Sao Siêng Năng', teacher: 'Cô Lê Thị Thanh Thảo', count: 31 },
      { name: '3A', grade: 3, unitType: 'sao_nhi_dong', unitTitle: 'Sao Tự Giác', teacher: 'Cô Võ Thị Hồng Nhung', count: 33 },
      { name: '3B', grade: 3, unitType: 'sao_nhi_dong', unitTitle: 'Sao Hiếu Thảo', teacher: 'Thầy Đặng Quốc Bảo', count: 32 },
      { name: '4A', grade: 4, unitType: 'chi_doi', unitTitle: 'Chi đội Kim Đồng', teacher: 'Cô Huỳnh Thị Mỹ Duyên', count: 34 },
      { name: '4B', grade: 4, unitType: 'chi_doi', unitTitle: 'Chi đội Võ Thị Sáu', teacher: 'Thầy Nguyễn Hữu Tín', count: 33 },
      { name: '5A', grade: 5, unitType: 'chi_doi', unitTitle: 'Chi đội Lê Văn Tám', teacher: 'Cô Bùi Thị Kim Anh', count: 35 },
      { name: '5B', grade: 5, unitType: 'chi_doi', unitTitle: 'Chi đội Nguyễn Bá Ngọc', teacher: 'Thầy Phan Minh Tuấn', count: 34 },
    ];
    const insertClass = db.prepare(`
      INSERT INTO classes (name, grade, unit_type, unit_title, homeroom_teacher, student_count)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const tx = db.transaction(() => {
      for (const c of classesSeed) {
        insertClass.run(c.name, c.grade, c.unitType, c.unitTitle, c.teacher, c.count);
      }
    });
    tx();
  }

  // 3. Roster accounts (password_hash starts empty — zero hardcoded passwords!)
  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount === 0) {
    const classRows = db.prepare('SELECT id, name, grade FROM classes ORDER BY grade, name').all() as Array<{
      id: number;
      name: string;
      grade: number;
    }>;
    const saoIds = classRows.filter((c) => c.grade <= 3).map((c) => c.id);
    const chiDoiIds = classRows.filter((c) => c.grade >= 4).map((c) => c.id);
    const byName = new Map(classRows.map((c) => [c.name, c.id]));

    const insertUser = db.prepare(`
      INSERT INTO users (username, full_name, role, password_hash, assigned_class_ids, must_change_password, is_active)
      VALUES (?, ?, ?, '', ?, ?, 1)
    `);
    const tx = db.transaction(() => {
      insertUser.run('tpt_phuochiep', 'Thầy Nguyễn Minh Khang (Tổng phụ trách Đội)', 'admin', '[]', 0);
      insertUser.run('codo_sao', 'Đội Cờ đỏ Nhóm 1 (Phụ trách Khối 1–3)', 'red_flag', JSON.stringify(saoIds), 1);
      insertUser.run('codo_chidoi', 'Đội Cờ đỏ Nhóm 2 (Phụ trách Khối 4–5)', 'red_flag', JSON.stringify(chiDoiIds), 1);
      insertUser.run('gvcn_1a', 'Cô Nguyễn Thị Lan (GVCN 1A)', 'homeroom_teacher', JSON.stringify([byName.get('1A')]), 1);
      insertUser.run('gvcn_3a', 'Cô Võ Thị Hồng Nhung (GVCN 3A)', 'homeroom_teacher', JSON.stringify([byName.get('3A')]), 1);
      insertUser.run('gvcn_4a', 'Cô Huỳnh Thị Mỹ Duyên (GVCN 4A)', 'homeroom_teacher', JSON.stringify([byName.get('4A')]), 1);
      insertUser.run('gvcn_5b', 'Thầy Phan Minh Tuấn (GVCN 5B)', 'homeroom_teacher', JSON.stringify([byName.get('5B')]), 1);
    });
    tx();
  }

  // 4. Emulation Weeks (Tuần 12, 13, 14 — Học kỳ I, 2026–2027)
  const weekCount = (db.prepare('SELECT COUNT(*) as c FROM emulation_weeks').get() as { c: number }).c;
  if (weekCount === 0) {
    const insertWeek = db.prepare(`
      INSERT INTO emulation_weeks (week_number, month_number, semester, school_year, start_date, end_date, status, approved_by, approved_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertWeek.run(12, 11, 1, '2026–2027', '2026-11-16', '2026-11-20', 'approved', 'Thầy Nguyễn Minh Khang (Tổng phụ trách Đội)', '2026-11-21 10:30:00');
    insertWeek.run(13, 11, 1, '2026–2027', '2026-11-23', '2026-11-27', 'approved', 'Thầy Nguyễn Minh Khang (Tổng phụ trách Đội)', '2026-11-28 10:15:00');
    insertWeek.run(14, 12, 1, '2026–2027', '2026-11-30', '2026-12-04', 'open', null, null);
  }

  // 5. Realistic Score Entries & Sanctions for Weeks 12, 13, 14
  const entryCount = (db.prepare('SELECT COUNT(*) as c FROM score_entries').get() as { c: number }).c;
  if (entryCount === 0) {
    const weeks = db.prepare('SELECT id, week_number FROM emulation_weeks').all() as Array<{ id: number; week_number: number }>;
    const weekMap = new Map(weeks.map((w) => [w.week_number, w.id]));
    const classes = db.prepare('SELECT id, name FROM classes').all() as Array<{ id: number; name: string }>;
    const classMap = new Map(classes.map((c) => [c.name, c.id]));
    const codo1 = db.prepare('SELECT id, full_name FROM users WHERE username = ?').get('codo_sao') as { id: number; full_name: string };
    const codo2 = db.prepare('SELECT id, full_name FROM users WHERE username = ?').get('codo_chidoi') as { id: number; full_name: string };
    const adminUser = db.prepare('SELECT id, full_name FROM users WHERE username = ?').get('tpt_phuochiep') as { id: number; full_name: string };
    const gvcn3a = db.prepare('SELECT id, full_name FROM users WHERE username = ?').get('gvcn_3a') as { id: number; full_name: string };

    const insertEntry = db.prepare(`
      INSERT INTO score_entries (week_id, class_id, rule_id, entry_date, session, quantity, note, created_by_user_id, created_by_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedEntries: Array<[number, string, string, string, 'sang' | 'chieu' | 'ca_ngay', number, string, { id: number; full_name: string }]> = [
      // TUẦN 14 (Current Open Week: 30/11 - 04/12)
      [14, '1A', 'nn_chuyen_can_di_muon', '2026-12-01', 'sang', 1, 'Trời mưa nhỏ đầu giờ', codo1],
      [14, '1A', 'pt_cong_truong_nhi', '2026-12-03', 'ca_ngay', 1, 'Hội thi Vẽ tranh "Ngôi trường Xanh – Sạch – Đẹp"', adminUser],
      [14, '1B', 'nn_ve_sinh_vo_sua', '2026-12-01', 'sang', 2, 'Hành lang trước cửa lớp sau giờ ra chơi', codo1],
      [14, '1B', 'nn_tap_the_chao_co_ghe', '2026-11-30', 'sang', 2, 'Thiếu 2 ghế nhựa Chào cờ thứ Hai', codo1],
      [14, '2A', 'nn_chuyen_can_nghi_cp', '2026-12-02', 'sang', 1, 'HS nghỉ ốm có giấy phụ huynh', codo1],
      [14, '2A', 'pt_cong_truong_nhat', '2026-12-04', 'ca_ngay', 1, 'Giải Nhất Văn nghệ chào mừng ngày 22/12 cấp Trường', adminUser],
      [14, '2B', 'nn_ve_sinh_lop_dien', '2026-12-02', 'chieu', 1, 'Quên tắt 01 quạt trần khi ra về', codo1],
      [14, '2B', 'nn_trang_phuc_dong_phuc', '2026-12-03', 'sang', 1, 'Đi dép lê chưa đúng quy định', codo1],
      [14, '3A', 'nn_trang_phuc_dong_phuc', '2026-12-02', 'sang', 2, 'Cờ đỏ ghi nhận 2 em mặc áo khoác mỏng trong lớp', codo1],
      [14, '3A', 'nn_ve_sinh_vo_sua', '2026-12-03', 'sang', 1, 'Vỏ sữa ở hộc bàn tổ 2', codo1],
      [14, '3B', 'nn_tap_the_the_duc', '2026-12-01', 'sang', 1, '3 HS tổ 1 nói chuyện trong giờ thể dục giữa giờ', codo1],
      [14, '3B', 'nn_ve_sinh_san_truong', '2026-12-03', 'sang', 1, 'Chưa quét lá khu vực bồn hoa phân công', codo1],
      [14, '4A', 'nn_trang_phuc_dong_phuc', '2026-12-01', 'sang', 1, '01 đội viên quên khăn quàng đỏ', codo2],
      [14, '4A', 'pt_cong_xa_khac', '2026-12-04', 'ca_ngay', 1, 'Giải Nhì Hội thi Nghi thức Đội cấp Xã', adminUser],
      [14, '4B', 'nn_tap_the_chao_co_xep_hang', '2026-11-30', 'sang', 1, 'Xếp hàng Chào cờ chậm 3 phút', codo2],
      [14, '4B', 'nn_chuyen_can_nghi_kp', '2026-12-02', 'sang', 1, 'Nghỉ học chưa báo GVCN', codo2],
      [14, '4B', 'nn_ve_sinh_cau_thang', '2026-12-03', 'chieu', 1, 'Cầu thang khu B còn giấy vụn', codo2],
      [14, '4B', 'pt_tru_hop_muon_bao_cao_cham', '2026-12-04', 'chieu', 1, 'Chi đội trưởng họp giao ban muộn 10 phút', adminUser],
      [14, '5A', 'nn_chuyen_can_di_muon', '2026-12-02', 'sang', 1, 'Muộn trống đầu giờ sáng', codo2],
      [14, '5A', 'pt_cong_truong_ba', '2026-12-03', 'ca_ngay', 1, 'Giải Ba Kể chuyện sách theo chủ đề cấp Trường', adminUser],
      [14, '5B', 'nn_trang_phuc_dong_phuc', '2026-12-01', 'sang', 2, '2 đội viên thiếu khăn quàng đỏ buổi sáng', codo2],
      [14, '5B', 'nn_dao_duc_noi_tuc_ve_bay', '2026-12-02', 'chieu', 1, 'Vẽ phấn lên bảng góc học tập', codo2],
      [14, '5B', 'nn_ve_sinh_lop_dien', '2026-12-04', 'chieu', 1, 'Chưa sắp xếp bàn ghế ngay ngắn cuối tuần', codo2],

      // TUẦN 13 (Approved)
      [13, '1A', 'pt_cong_truong_kk', '2026-11-26', 'ca_ngay', 1, 'Phong trào Vở sạch chữ đẹp đợt 1', adminUser],
      [13, '1B', 'nn_chuyen_can_di_muon', '2026-11-24', 'sang', 2, 'Đi muộn buổi sáng', codo1],
      [13, '2A', 'nn_ve_sinh_vo_sua', '2026-11-25', 'sang', 1, 'Vỏ sữa cạnh thùng rác', codo1],
      [13, '2B', 'nn_tap_the_chao_co_ghe', '2026-11-23', 'sang', 3, 'Thiếu 3 ghế Chào cờ', codo1],
      [13, '3A', 'pt_cong_truong_ba', '2026-11-27', 'ca_ngay', 1, 'Giải Ba làm báo tường Tri ân thầy cô', adminUser],
      [13, '3B', 'nn_ve_sinh_lop_dien', '2026-11-26', 'chieu', 1, 'Quên tắt đèn hành lang', codo1],
      [13, '4A', 'nn_chuyen_can_nghi_cp', '2026-11-24', 'sang', 2, 'Nghỉ có phép', codo2],
      [13, '4B', 'nn_dao_duc_danh_nhau_qua_vat', '2026-11-25', 'sang', 1, 'Mua quà vặt cổng trường', codo2],
      [13, '4B', 'pt_tru_khong_huong_ung', '2026-11-27', 'ca_ngay', 1, 'Chưa nộp kế hoạch nhỏ đợt 1 đúng hạn', adminUser],
      [13, '5A', 'pt_cong_truong_nhat', '2026-11-27', 'ca_ngay', 1, 'Giải Nhất Báo tường 20/11 cấp Trường', adminUser],
      [13, '5B', 'nn_trang_phuc_dong_phuc', '2026-11-24', 'sang', 3, 'Thiếu khăn quàng đỏ', codo2],
      [13, '5B', 'nn_tap_the_the_duc', '2026-11-26', 'sang', 1, 'Tập thể dục chưa đều', codo2],

      // TUẦN 12 (Approved)
      [12, '1A', 'nn_chuyen_can_nghi_cp', '2026-11-18', 'sang', 1, 'Có phép phụ huynh', codo1],
      [12, '1B', 'nn_ve_sinh_lop_dien', '2026-11-19', 'chieu', 1, 'Quên đóng cửa sổ', codo1],
      [12, '2A', 'pt_cong_truong_nhi', '2026-11-20', 'ca_ngay', 1, 'Giải Nhì Hội thi Cắm hoa 20/11', adminUser],
      [12, '2B', 'nn_ve_sinh_san_truong', '2026-11-17', 'sang', 1, 'Sân trực nhật còn giấy', codo1],
      [12, '3A', 'nn_chuyen_can_di_muon', '2026-11-18', 'sang', 1, 'Đi muộn 5 phút', codo1],
      [12, '3B', 'nn_tap_the_chao_co_xep_hang', '2026-11-16', 'sang', 1, 'Xếp hàng chậm', codo1],
      [12, '4A', 'pt_cong_truong_nhat', '2026-11-20', 'ca_ngay', 1, 'Giải Nhất Hội thi Văn nghệ 20/11', adminUser],
      [12, '4B', 'nn_trang_phuc_dong_phuc', '2026-11-17', 'sang', 2, 'Thiếu khăn quàng', codo2],
      [12, '5A', 'nn_ve_sinh_vo_sua', '2026-11-19', 'sang', 1, 'Vỏ sữa chưa ép gọn', codo2],
      [12, '5B', 'nn_chuyen_can_bo_tiet', '2026-11-18', 'chieu', 1, 'Ra ngoài khu vực trực không xin phép', codo2],
    ];

    const tx = db.transaction(() => {
      for (const item of seedEntries) {
        const wId = weekMap.get(item[0]);
        const cId = classMap.get(item[1]);
        if (wId && cId) {
          insertEntry.run(wId, cId, item[2], item[3], item[4], item[5], item[6], item[7].id, item[7].full_name);
        }
      }

      // Sample demotion sanction on 5B in Week 14 (>5 đội viên chưa tham gia quỹ tiết kiệm Đội)
      const w14 = weekMap.get(14)!;
      const c5b = classMap.get('5B')!;
      db.prepare(`
        INSERT INTO weekly_sanctions
          (week_id, class_id, unpaid_fund_over_5, demotion_note, updated_by)
        VALUES (?, ?, 1, ?, ?)
      `).run(
        w14,
        c5b,
        'Ghi nhận 06 đội viên chưa tham gia quỹ tiết kiệm Đội đợt tháng 12 (không thuộc diện miễn giảm).',
        adminUser.full_name,
      );

      // Sample GVCN feedback/petition from 3A on Week 14 about summer jacket exception!
      const c3a = classMap.get('3A')!;
      db.prepare(`
        INSERT INTO teacher_feedback
          (week_id, class_id, author_user_id, author_name, subject, message, status)
        VALUES (?, ?, ?, ?, ?, ?, 'pending')
      `).run(
        w14,
        c3a,
        gvcn3a.id,
        gvcn3a.full_name,
        'Đề nghị xem xét lại mục trừ điểm đồng phục ngày 02/12',
        'Kính gửi Thầy Tổng phụ trách, sáng ngày 02/12 có 02 em học sinh lớp 3A mặc áo khoác nhẹ ngồi trong lớp nhưng vẫn đeo đủ khăn quàng và mặc đúng đồng phục bên trong. Theo quy định 3.2 (không trừ điểm mặc áo khoác trong lớp), kính nhờ Thầy kiểm tra và điều chỉnh lại giúp Sao Nhi đồng 3A ạ.',
      );
    });
    tx();
  }
}

seedDatabase();

// --- Data Mappers ---
export function mapUserRow(row: Record<string, unknown>): UserPublic {
  let assigned: number[] = [];
  try {
    assigned = JSON.parse(String(row.assigned_class_ids || '[]'));
  } catch {
    assigned = [];
  }
  return {
    id: Number(row.id),
    username: String(row.username),
    fullName: String(row.full_name),
    role: row.role as UserRole,
    assignedClassIds: Array.isArray(assigned) ? assigned.map(Number) : [],
    mustChangePassword: Boolean(row.must_change_password),
    isActive: Boolean(row.is_active),
    passwordConfigured: Boolean(row.password_hash && String(row.password_hash).length > 0),
    createdAt: String(row.created_at),
  };
}

export function mapClassRow(row: Record<string, unknown>): SchoolClass {
  return {
    id: Number(row.id),
    name: String(row.name),
    grade: Number(row.grade),
    unitType: row.unit_type as 'sao_nhi_dong' | 'chi_doi',
    unitTitle: String(row.unit_title),
    homeroomTeacher: String(row.homeroom_teacher),
    studentCount: Number(row.student_count),
  };
}

export function mapRuleRow(row: Record<string, unknown>): ScoringRule {
  return {
    id: String(row.id),
    section: row.section as 'discipline' | 'movement',
    category: row.category as ScoringRule['category'],
    categoryLabel: String(row.category_label),
    name: String(row.name),
    points: Number(row.points),
    extraClassPoints: Number(row.extra_class_points),
    unit: String(row.unit),
    note: String(row.note || ''),
    appliesToMonthlyOnly: Boolean(row.applies_to_monthly_only),
    isActive: Boolean(row.is_active),
  };
}

export function mapWeekRow(row: Record<string, unknown>): EmulationWeek {
  return {
    id: Number(row.id),
    weekNumber: Number(row.week_number),
    monthNumber: Number(row.month_number),
    semester: Number(row.semester),
    schoolYear: String(row.school_year),
    startDate: String(row.start_date),
    endDate: String(row.end_date),
    status: row.status as 'open' | 'approved',
    approvedBy: row.approved_by ? String(row.approved_by) : null,
    approvedAt: row.approved_at ? String(row.approved_at) : null,
  };
}

export function mapEntryRow(row: Record<string, unknown>): ScoreEntry {
  return {
    id: Number(row.id),
    weekId: Number(row.week_id),
    classId: Number(row.class_id),
    ruleId: String(row.rule_id),
    entryDate: String(row.entry_date),
    session: row.session as 'sang' | 'chieu' | 'ca_ngay',
    quantity: Number(row.quantity),
    note: String(row.note || ''),
    createdByUserId: Number(row.created_by_user_id),
    createdByName: String(row.created_by_name),
    createdAt: String(row.created_at),
    ruleName: row.rule_name ? String(row.rule_name) : undefined,
    ruleSection: row.rule_section ? (row.rule_section as 'discipline' | 'movement') : undefined,
    ruleCategory: row.rule_category ? (row.rule_category as ScoringRule['category']) : undefined,
    ruleCategoryLabel: row.rule_category_label ? String(row.rule_category_label) : undefined,
    rulePoints: row.rule_points !== undefined ? Number(row.rule_points) : undefined,
    ruleExtraClassPoints: row.rule_extra_class_points !== undefined ? Number(row.rule_extra_class_points) : undefined,
    ruleUnit: row.rule_unit ? String(row.rule_unit) : undefined,
    appliesToMonthlyOnly: row.applies_to_monthly_only !== undefined ? Boolean(row.applies_to_monthly_only) : undefined,
    className: row.class_name ? String(row.class_name) : undefined,
  };
}

export function mapSanctionRow(row: Record<string, unknown>): WeeklySanction {
  return {
    id: Number(row.id),
    weekId: Number(row.week_id),
    classId: Number(row.class_id),
    fraudPenalty: Boolean(row.fraud_penalty),
    fraudNote: String(row.fraud_note || ''),
    redFlagCancelled: Boolean(row.red_flag_cancelled),
    transferredToClassId: row.transferred_to_class_id ? Number(row.transferred_to_class_id) : null,
    transferredFromClassId: null,
    transferNote: String(row.transfer_note || ''),
    schoolViolence: Boolean(row.school_violence),
    noPeriodicMeeting: Boolean(row.no_periodic_meeting),
    unpaidFundOver5: Boolean(row.unpaid_fund_over_5),
    demotionNote: String(row.demotion_note || ''),
    pedagogicalAdvice: String(row.pedagogical_advice || ''),
    updatedBy: String(row.updated_by || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export function mapFeedbackRow(row: Record<string, unknown>): TeacherFeedback {
  return {
    id: Number(row.id),
    weekId: Number(row.week_id),
    classId: Number(row.class_id),
    className: row.class_name ? String(row.class_name) : undefined,
    authorUserId: Number(row.author_user_id),
    authorName: String(row.author_name),
    subject: String(row.subject),
    message: String(row.message),
    status: row.status as 'pending' | 'reviewed' | 'resolved',
    adminReply: String(row.admin_reply || ''),
    repliedBy: row.replied_by ? String(row.replied_by) : null,
    repliedAt: row.replied_at ? String(row.replied_at) : null,
    createdAt: String(row.created_at),
  };
}

export function mapGoogleSheetSourceRow(row: Record<string, unknown>): GoogleSheetSource {
  return {
    id: Number(row.id),
    name: String(row.name),
    sheetUrl: String(row.sheet_url),
    datasetType: row.dataset_type as GoogleSheetDatasetType,
    sheetTabName: String(row.sheet_tab_name || ''),
    syncMode: (row.sync_mode as GoogleSheetSyncMode) || 'upsert',
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    lastSyncSummary: String(row.last_sync_summary || ''),
    createdAt: String(row.created_at),
  };
}
