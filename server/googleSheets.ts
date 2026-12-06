import type { Database as SqliteDatabase } from 'better-sqlite3';
import type {
  GoogleSheetDatasetType,
  GoogleSheetPreviewResult,
  GoogleSheetRowIssue,
  GoogleSheetSyncMode,
  GoogleSheetSyncResult,
  RuleCategory,
  RuleSection,
} from '../src/shared/types.ts';

const ALLOWED_GOOGLE_HOSTS = new Set([
  'docs.google.com',
  'sheets.googleapis.com',
  'script.google.com',
  'script.googleusercontent.com',
]);

const VALID_RULE_CATEGORIES = new Set<RuleCategory>([
  'trang_phuc',
  've_sinh',
  'tap_the',
  'chuyen_can',
  'dao_duc',
  'trang_tri',
  'phong_trao_tru',
  'thanh_tich_truong',
  'thanh_tich_xa',
]);

function normalizeKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeTextValue(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

function parseFlexibleNumber(raw: string, fallback: number | null = null): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function parseBooleanFlag(raw: string, fallback = false): boolean {
  const v = normalizeTextValue(raw);
  if (!v) return fallback;
  if (['1', 'true', 'co', 'yes', 'x', 'bat', 'active', 'dung'].includes(v)) return true;
  if (['0', 'false', 'khong', 'no', 'tat', 'inactive', 'sai'].includes(v)) return false;
  return fallback;
}

function parseDateString(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const month = Number(m);
    const day = Number(d);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const vnMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (vnMatch) {
    const [, d, m, y] = vnMatch;
    const month = Number(m);
    const day = Number(d);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  return null;
}

export function resolveGoogleSheetUrl(rawInput: string, sheetTabName = ''): string {
  const input = rawInput.trim();
  const tab = sheetTabName.trim();

  if (!input) {
    throw new Error('Vui lòng nhập đường dẫn Google Sheet hoặc mã Sheet ID.');
  }

  // Allow bare Google Spreadsheet ID
  if (/^[a-zA-Z0-9_-]{20,}$/.test(input) && !input.includes('://')) {
    const base = `https://docs.google.com/spreadsheets/d/${input}/gviz/tq?tqx=out:csv`;
    return tab ? `${base}&sheet=${encodeURIComponent(tab)}` : base;
  }

  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error('Đường dẫn Google Sheet không hợp lệ. Vui lòng dán đầy đủ URL bắt đầu bằng https://');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Chỉ hỗ trợ kết nối bảo mật HTTPS tới Google Sheets / Google Apps Script.');
  }
  if (!ALLOWED_GOOGLE_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      'Chỉ hỗ trợ đường dẫn thuộc Google Sheets (docs.google.com) hoặc Google Apps Script (script.google.com).',
    );
  }

  // Google Apps Script Web App JSON endpoint
  if (parsed.hostname.toLowerCase().startsWith('script.google')) {
    if (tab && !parsed.searchParams.has('sheet')) {
      parsed.searchParams.set('sheet', tab);
    }
    return parsed.toString();
  }

  // Already a published web link (/spreadsheets/d/e/.../pub or /pubhtml)
  if (parsed.pathname.includes('/spreadsheets/d/e/')) {
    if (parsed.pathname.endsWith('/pubhtml')) {
      parsed.pathname = parsed.pathname.slice(0, -4);
    }
    parsed.searchParams.set('output', 'csv');
    return parsed.toString();
  }

  // Already a direct export or gviz link
  if (parsed.pathname.includes('/gviz/tq') || parsed.pathname.includes('/export')) {
    if (parsed.pathname.includes('/gviz/tq')) {
      parsed.searchParams.set('tqx', 'out:csv');
      if (tab) parsed.searchParams.set('sheet', tab);
    }
    return parsed.toString();
  }

  // Standard Google Sheets URL: https://docs.google.com/spreadsheets/d/<ID>/edit#gid=0
  const idMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!idMatch) {
    throw new Error('Không tìm thấy mã bảng tính (Spreadsheet ID) trong đường dẫn Google Sheet.');
  }

  const spreadsheetId = idMatch[1];
  if (tab) {
    return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
  }

  // Check gid from query or hash (#gid=...)
  let gid = parsed.searchParams.get('gid');
  if (!gid && parsed.hash) {
    const hashMatch = parsed.hash.match(/gid=(\d+)/);
    if (hashMatch) gid = hashMatch[1];
  }

  if (gid) {
    return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${encodeURIComponent(gid)}`;
  }

  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv`;
}

export function parseCsvRows(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  return rows;
}

interface RawSheetData {
  resolvedUrl: string;
  headers: string[];
  records: Array<{ rowNumber: number; fields: Record<string, string> }>;
}

export async function fetchGoogleSheetRecords(sheetUrl: string, sheetTabName = ''): Promise<RawSheetData> {
  const resolvedUrl = resolveGoogleSheetUrl(sheetUrl, sheetTabName);

  let response: Response;
  try {
    response = await fetch(resolvedUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Accept: 'text/csv, application/json;q=0.9, */*;q=0.8',
        'User-Agent': 'LienDoiPhuocHiep-Sync/1.0',
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Lỗi mạng';
    throw new Error(`Không thể kết nối tới Google Sheet (${detail}). Vui lòng kiểm tra lại kết nối Internet và URL.`);
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        'Google Sheet chưa được mở quyền xem công khai. Vui lòng vào Chia sẻ → Bất kỳ ai có đường liên kết đều có thể xem (hoặc Xuất bản lên web dạng CSV).',
      );
    }
    if (response.status === 404) {
      throw new Error('Không tìm thấy Google Sheet hoặc tên Tab không tồn tại (HTTP 404).');
    }
    throw new Error(`Google Sheet phản hồi lỗi HTTP ${response.status}.`);
  }

  const bodyText = await response.text();
  const trimmed = bodyText.trim();
  if (!trimmed) {
    throw new Error('Google Sheet trống, không có dữ liệu.');
  }

  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
    throw new Error(
      'Google Sheet yêu cầu đăng nhập Google nên không đọc được dữ liệu. Vui lòng bật quyền "Bất kỳ ai có đường liên kết đều có thể xem" hoặc dùng link "Xuất bản lên web (CSV)".',
    );
  }

  // Handle JSON (Apps Script Web App)
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(json)
        ? json
        : json && typeof json === 'object'
          ? ((json as Record<string, unknown>).rows ??
            (json as Record<string, unknown>).data ??
            (json as Record<string, unknown>).items)
          : null;

      if (Array.isArray(list)) {
        const objects = list.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
        if (objects.length === 0) {
          return { resolvedUrl, headers: [], records: [] };
        }
        const headers = Array.from(new Set(objects.flatMap((obj) => Object.keys(obj))));
        const records = objects.map((obj, idx) => {
          const fields: Record<string, string> = {};
          for (const [k, v] of Object.entries(obj)) {
            fields[normalizeKey(k)] = v === null || v === undefined ? '' : String(v).trim();
          }
          return { rowNumber: idx + 2, fields };
        });
        return { resolvedUrl, headers, records };
      }
    } catch {
      // Fall through to CSV parser if not valid JSON
    }
  }

  // Handle CSV
  const rows = parseCsvRows(bodyText);
  if (rows.length < 2) {
    throw new Error('Bảng tính cần có ít nhất 1 dòng tiêu đề cột và 1 dòng dữ liệu.');
  }

  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  const normalizedHeaders = headers.map((h) => normalizeKey(h));
  const records: Array<{ rowNumber: number; fields: Record<string, string> }> = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row.some((c) => c.trim().length > 0)) continue;
    const fields: Record<string, string> = {};
    for (let col = 0; col < normalizedHeaders.length; col += 1) {
      const key = normalizedHeaders[col];
      if (!key) continue;
      fields[key] = (row[col] || '').trim();
    }
    records.push({ rowNumber: i + 1, fields });
  }

  return { resolvedUrl, headers, records };
}

function pickField(fields: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const val = fields[alias];
    if (val !== undefined && val !== '') return val;
  }
  return '';
}

interface ParsedClassItem {
  name: string;
  grade: number;
  unitType: 'sao_nhi_dong' | 'chi_doi';
  unitTitle: string;
  homeroomTeacher: string;
  studentCount: number;
}

interface ParsedRuleItem {
  id: string;
  section: RuleSection;
  category: RuleCategory;
  categoryLabel: string;
  name: string;
  points: number;
  extraClassPoints: number;
  unit: string;
  note: string;
  appliesToMonthlyOnly: boolean;
  isActive: boolean;
}

interface ParsedWeekItem {
  weekNumber: number;
  monthNumber: number;
  semester: number;
  schoolYear: string;
  startDate: string;
  endDate: string;
  status: 'open' | 'approved';
}

interface ParsedEntryItem {
  weekId: number;
  weekNumber: number;
  classId: number;
  className: string;
  ruleId: string;
  ruleName: string;
  entryDate: string;
  session: 'sang' | 'chieu' | 'ca_ngay';
  quantity: number;
  note: string;
}

type PreparedImport =
  | { datasetType: 'classes'; items: ParsedClassItem[] }
  | { datasetType: 'rules'; items: ParsedRuleItem[] }
  | { datasetType: 'weeks'; items: ParsedWeekItem[] }
  | { datasetType: 'entries'; items: ParsedEntryItem[] };

export interface PreparedSheetAnalysis {
  resolvedUrl: string;
  headers: string[];
  totalRows: number;
  issues: GoogleSheetRowIssue[];
  prepared: PreparedImport;
  previewRows: Array<Record<string, string | number | boolean>>;
}

export async function analyzeGoogleSheetData(params: {
  db: SqliteDatabase;
  datasetType: GoogleSheetDatasetType;
  sheetUrl: string;
  sheetTabName?: string;
  defaultWeekId?: number | null;
}): Promise<PreparedSheetAnalysis> {
  const { db, datasetType, sheetUrl, sheetTabName = '', defaultWeekId = null } = params;
  const raw = await fetchGoogleSheetRecords(sheetUrl, sheetTabName);
  const issues: GoogleSheetRowIssue[] = [];

  if (datasetType === 'classes') {
    const items: ParsedClassItem[] = [];
    for (const rec of raw.records) {
      const f = rec.fields;
      const rawName = pickField(f, ['name', 'class_name', 'classname', 'ten_lop', 'lop', 'chi_doi_lop']);
      const name = rawName.replace(/^lớp\s+/i, '').trim().toUpperCase();
      if (!name) {
        issues.push({ rowNumber: rec.rowNumber, message: 'Thiếu tên lớp (cột name / Lớp).' });
        continue;
      }

      const rawGrade = pickField(f, ['grade', 'khoi', 'khoi_lop']);
      const inferredGrade = name.match(/^(\d)/)?.[1];
      const grade = Math.trunc(parseFlexibleNumber(rawGrade, inferredGrade ? Number(inferredGrade) : null) || 0);
      if (grade < 1 || grade > 5) {
        issues.push({ rowNumber: rec.rowNumber, message: `Lớp "${name}" có khối không hợp lệ (${grade || 'trống'}, phải từ 1–5).` });
        continue;
      }

      const rawUnitType = normalizeTextValue(pickField(f, ['unit_type', 'unittype', 'loai_don_vi', 'loai']));
      const unitType: 'sao_nhi_dong' | 'chi_doi' =
        rawUnitType.includes('chi') || rawUnitType === 'chi_doi'
          ? 'chi_doi'
          : rawUnitType.includes('sao') || rawUnitType === 'sao_nhi_dong'
            ? 'sao_nhi_dong'
            : grade <= 3
              ? 'sao_nhi_dong'
              : 'chi_doi';

      const unitTitle =
        pickField(f, ['unit_title', 'unittitle', 'ten_sao_chi_doi', 'ten_don_vi', 'sao_chi_doi', 'don_vi']) ||
        `${unitType === 'sao_nhi_dong' ? 'Sao' : 'Chi đội'} ${name}`;
      const homeroomTeacher =
        pickField(f, ['homeroom_teacher', 'homeroomteacher', 'gvcn', 'giao_vien_chu_nhiem', 'giao_vien']) ||
        'Chưa cập nhật';
      const studentCount = Math.max(
        1,
        Math.min(100, Math.trunc(parseFlexibleNumber(pickField(f, ['student_count', 'studentcount', 'si_so']), 32) || 32)),
      );

      items.push({ name, grade, unitType, unitTitle, homeroomTeacher, studentCount });
    }

    return {
      resolvedUrl: raw.resolvedUrl,
      headers: raw.headers,
      totalRows: raw.records.length,
      issues,
      prepared: { datasetType: 'classes', items },
      previewRows: items.slice(0, 15).map((item) => ({
        'Tên lớp': item.name,
        Khối: item.grade,
        'Loại hình': item.unitType === 'sao_nhi_dong' ? 'Sao Nhi đồng' : 'Chi đội',
        'Tên Sao/Chi đội': item.unitTitle,
        GVCN: item.homeroomTeacher,
        'Sĩ số': item.studentCount,
      })),
    };
  }

  if (datasetType === 'rules') {
    const items: ParsedRuleItem[] = [];
    for (const rec of raw.records) {
      const f = rec.fields;
      const name = pickField(f, ['name', 'rule_name', 'rulename', 'ten_tieu_chi', 'tieu_chi']);
      if (!name) {
        issues.push({ rowNumber: rec.rowNumber, message: 'Thiếu tên tiêu chí (name / Tên tiêu chí).' });
        continue;
      }

      const rawId = pickField(f, ['id', 'rule_id', 'ruleid', 'ma_tieu_chi', 'ma']);
      const id = rawId
        ? normalizeKey(rawId)
        : `gs_${normalizeKey(name).slice(0, 48)}`;
      if (!id) {
        issues.push({ rowNumber: rec.rowNumber, message: `Không thể tạo mã tiêu chí cho "${name}".` });
        continue;
      }

      const rawSection = normalizeTextValue(pickField(f, ['section', 'phan', 'nhom_lon']));
      const points = parseFlexibleNumber(pickField(f, ['points', 'diem', 'diem_don_vi']), null);
      if (points === null || points < -50 || points > 50) {
        issues.push({ rowNumber: rec.rowNumber, message: `Tiêu chí "${name}" có mức điểm không hợp lệ (-50 đến +50).` });
        continue;
      }

      const section: RuleSection =
        rawSection.includes('movement') || rawSection.includes('phong trao') || rawSection.includes('phong_trao')
          ? 'movement'
          : rawSection.includes('discipline') || rawSection.includes('ne nep') || rawSection.includes('ne_nep')
            ? 'discipline'
            : points > 0
              ? 'movement'
              : 'discipline';

      const rawCat = normalizeKey(pickField(f, ['category', 'ma_nhom'])) as RuleCategory;
      const category: RuleCategory = VALID_RULE_CATEGORIES.has(rawCat)
        ? rawCat
        : section === 'discipline'
          ? 'tap_the'
          : points > 0
            ? 'thanh_tich_truong'
            : 'phong_trao_tru';

      const categoryLabel =
        pickField(f, ['category_label', 'categorylabel', 'nhom', 'ten_nhom']) ||
        (section === 'discipline' ? 'Nề nếp' : 'Phong trào');
      const extraClassPoints =
        parseFlexibleNumber(pickField(f, ['extra_class_points', 'extraclasspoints', 'phu_tru_lop', 'phu_tru']), 0) || 0;
      const unit = pickField(f, ['unit', 'don_vi', 'dvt']) || 'lần';
      const note = pickField(f, ['note', 'ghi_chu']).slice(0, 400);
      const appliesToMonthlyOnly = parseBooleanFlag(
        pickField(f, ['applies_to_monthly_only', 'appliestomonthlyonly', 'chi_tinh_thang', 'tinh_thang']),
        false,
      );
      const isActive = parseBooleanFlag(pickField(f, ['is_active', 'isactive', 'bat', 'kich_hoat', 'trang_thai']), true);

      items.push({
        id,
        section,
        category,
        categoryLabel,
        name: name.slice(0, 200),
        points,
        extraClassPoints,
        unit,
        note,
        appliesToMonthlyOnly,
        isActive,
      });
    }

    return {
      resolvedUrl: raw.resolvedUrl,
      headers: raw.headers,
      totalRows: raw.records.length,
      issues,
      prepared: { datasetType: 'rules', items },
      previewRows: items.slice(0, 15).map((item) => ({
        Mã: item.id,
        Phần: item.section === 'discipline' ? 'Nề nếp' : 'Phong trào',
        Nhóm: item.categoryLabel,
        'Tên tiêu chí': item.name,
        Điểm: item.points,
        'Đơn vị': item.unit,
        Bật: item.isActive ? 'Có' : 'Tắt',
      })),
    };
  }

  if (datasetType === 'weeks') {
    const items: ParsedWeekItem[] = [];
    for (const rec of raw.records) {
      const f = rec.fields;
      const weekNumber = Math.trunc(
        parseFlexibleNumber(pickField(f, ['week_number', 'weeknumber', 'tuan', 'so_tuan']), 0) || 0,
      );
      if (weekNumber < 1 || weekNumber > 40) {
        issues.push({ rowNumber: rec.rowNumber, message: 'Số tuần phải nằm trong khoảng 1–40 (cột week_number / Tuần).' });
        continue;
      }

      const startDate = parseDateString(pickField(f, ['start_date', 'startdate', 'tu_ngay', 'ngay_bat_dau']));
      const endDate = parseDateString(pickField(f, ['end_date', 'enddate', 'den_ngay', 'ngay_ket_thuc']));
      if (!startDate || !endDate) {
        issues.push({
          rowNumber: rec.rowNumber,
          message: `Tuần ${weekNumber}: thiếu hoặc sai định dạng ngày bắt đầu/kết thúc (YYYY-MM-DD hoặc DD/MM/YYYY).`,
        });
        continue;
      }

      const inferredMonth = Number(endDate.slice(5, 7)) || 9;
      const monthNumber = Math.trunc(
        parseFlexibleNumber(pickField(f, ['month_number', 'monthnumber', 'thang']), inferredMonth) || inferredMonth,
      );
      const rawSem = Math.trunc(parseFlexibleNumber(pickField(f, ['semester', 'hoc_ky', 'hk']), 1) || 1);
      const semester = rawSem === 2 ? 2 : 1;
      const schoolYear = pickField(f, ['school_year', 'schoolyear', 'nam_hoc']) || '2026–2027';
      const rawStatus = normalizeTextValue(pickField(f, ['status', 'trang_thai']));
      const status: 'open' | 'approved' =
        rawStatus.includes('approved') || rawStatus.includes('duyet') || rawStatus.includes('chot') ? 'approved' : 'open';

      items.push({
        weekNumber,
        monthNumber: Math.max(1, Math.min(12, monthNumber)),
        semester,
        schoolYear,
        startDate,
        endDate,
        status,
      });
    }

    return {
      resolvedUrl: raw.resolvedUrl,
      headers: raw.headers,
      totalRows: raw.records.length,
      issues,
      prepared: { datasetType: 'weeks', items },
      previewRows: items.slice(0, 15).map((item) => ({
        Tuần: item.weekNumber,
        Tháng: item.monthNumber,
        'Học kỳ': item.semester,
        'Năm học': item.schoolYear,
        'Từ ngày': item.startDate,
        'Đến ngày': item.endDate,
        'Trạng thái': item.status === 'approved' ? 'Đã duyệt' : 'Đang mở',
      })),
    };
  }

  // datasetType === 'entries'
  const dbClasses = db.prepare('SELECT id, name FROM classes').all() as Array<{ id: number; name: string }>;
  const classByNormName = new Map(dbClasses.map((c) => [normalizeTextValue(c.name), c]));

  const dbWeeks = db.prepare('SELECT id, week_number, end_date FROM emulation_weeks').all() as Array<{
    id: number;
    week_number: number;
    end_date: string;
  }>;
  const weekByNumber = new Map(dbWeeks.map((w) => [w.week_number, w]));
  const weekById = new Map(dbWeeks.map((w) => [w.id, w]));

  const dbRules = db.prepare('SELECT id, name, is_active FROM scoring_rules').all() as Array<{
    id: string;
    name: string;
    is_active: number;
  }>;
  const ruleById = new Map(dbRules.map((r) => [normalizeKey(r.id), r]));
  const ruleByNormName = new Map(dbRules.map((r) => [normalizeTextValue(r.name), r]));

  const items: ParsedEntryItem[] = [];
  for (const rec of raw.records) {
    const f = rec.fields;

    // Resolve week
    const rawWeek = pickField(f, ['week_number', 'weeknumber', 'tuan', 'so_tuan']);
    let targetWeek = rawWeek ? weekByNumber.get(Math.trunc(parseFlexibleNumber(rawWeek, 0) || 0)) : undefined;
    if (!targetWeek && !rawWeek && defaultWeekId) {
      targetWeek = weekById.get(defaultWeekId);
    }
    if (!targetWeek) {
      issues.push({
        rowNumber: rec.rowNumber,
        message: rawWeek
          ? `Không tìm thấy Tuần ${rawWeek} trong hệ thống.`
          : 'Thiếu cột Tuần (week_number) và chưa chọn Tuần mặc định.',
      });
      continue;
    }

    // Resolve class
    const rawClass = pickField(f, ['class_name', 'classname', 'lop', 'ten_lop', 'chi_doi']);
    const cleanClass = normalizeTextValue(rawClass.replace(/^lớp\s+/i, ''));
    const targetClass = classByNormName.get(cleanClass);
    if (!targetClass) {
      issues.push({
        rowNumber: rec.rowNumber,
        message: `Không tìm thấy lớp "${rawClass || '(trống)'}" trong danh sách lớp.`,
      });
      continue;
    }

    // Resolve rule by ID or exact/partial Name
    const rawRuleId = pickField(f, ['rule_id', 'ruleid', 'ma_tieu_chi']);
    const rawRuleName = pickField(f, ['rule_name', 'rulename', 'tieu_chi', 'ten_tieu_chi', 'loi_vi_pham', 'thanh_tich']);
    let targetRule = rawRuleId ? ruleById.get(normalizeKey(rawRuleId)) : undefined;
    if (!targetRule && rawRuleName) {
      const norm = normalizeTextValue(rawRuleName);
      targetRule =
        ruleByNormName.get(norm) ||
        dbRules.find((r) => normalizeTextValue(r.name).includes(norm) || norm.includes(normalizeTextValue(r.name)));
    }
    if (!targetRule && rawRuleId) {
      // Fallback: maybe rule_id column actually holds rule name
      const norm = normalizeTextValue(rawRuleId);
      targetRule = ruleByNormName.get(norm);
    }
    if (!targetRule) {
      issues.push({
        rowNumber: rec.rowNumber,
        message: `Không khớp được tiêu chí "${rawRuleId || rawRuleName || '(trống)'}" trong bảng thang điểm.`,
      });
      continue;
    }

    const rawDate = pickField(f, ['entry_date', 'entrydate', 'ngay', 'ngay_ghi_nhan', 'timestamp', 'dau_thoi_gian']);
    const entryDate = parseDateString(rawDate) || targetWeek.end_date;

    const rawSession = normalizeTextValue(pickField(f, ['session', 'buoi', 'ca']));
    const session: 'sang' | 'chieu' | 'ca_ngay' =
      rawSession.includes('chieu') || rawSession === 'chieu'
        ? 'chieu'
        : rawSession.includes('ca') || rawSession.includes('ngay') || rawSession === 'ca_ngay'
          ? 'ca_ngay'
          : 'sang';

    const quantity = Math.trunc(parseFlexibleNumber(pickField(f, ['quantity', 'so_luong', 'sl']), 1) || 1);
    if (quantity < 1 || quantity > 100) {
      issues.push({ rowNumber: rec.rowNumber, message: `Số lượng (${quantity}) phải từ 1 đến 100.` });
      continue;
    }

    const note = pickField(f, ['note', 'ghi_chu', 'noi_dung', 'mo_ta']).slice(0, 400);

    items.push({
      weekId: targetWeek.id,
      weekNumber: targetWeek.week_number,
      classId: targetClass.id,
      className: targetClass.name,
      ruleId: targetRule.id,
      ruleName: targetRule.name,
      entryDate,
      session,
      quantity,
      note,
    });
  }

  return {
    resolvedUrl: raw.resolvedUrl,
    headers: raw.headers,
    totalRows: raw.records.length,
    issues,
    prepared: { datasetType: 'entries', items },
    previewRows: items.slice(0, 15).map((item) => ({
      Tuần: `Tuần ${item.weekNumber}`,
      Lớp: item.className,
      Ngày: item.entryDate,
      Buổi: item.session === 'chieu' ? 'Chiều' : item.session === 'ca_ngay' ? 'Cả ngày' : 'Sáng',
      'Tiêu chí': item.ruleName,
      SL: item.quantity,
      'Ghi chú': item.note,
    })),
  };
}

export function commitGoogleSheetImport(params: {
  db: SqliteDatabase;
  analysis: PreparedSheetAnalysis;
  syncMode: GoogleSheetSyncMode;
  actorUserId: number;
  actorName: string;
}): GoogleSheetSyncResult {
  const { db, analysis, syncMode, actorUserId, actorName } = params;
  const { prepared, issues } = analysis;

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let replacedCount = 0;

  const tx = db.transaction(() => {
    if (prepared.datasetType === 'classes') {
      const findStmt = db.prepare('SELECT id FROM classes WHERE upper(name) = upper(?)');
      const insertStmt = db.prepare(
        `INSERT INTO classes (name, grade, unit_type, unit_title, homeroom_teacher, student_count)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      const updateStmt = db.prepare(
        `UPDATE classes
         SET grade = ?, unit_type = ?, unit_title = ?, homeroom_teacher = ?, student_count = ?
         WHERE id = ?`,
      );

      for (const item of prepared.items) {
        const existing = findStmt.get(item.name) as { id: number } | undefined;
        if (existing) {
          updateStmt.run(item.grade, item.unitType, item.unitTitle, item.homeroomTeacher, item.studentCount, existing.id);
          updated += 1;
        } else {
          insertStmt.run(item.name, item.grade, item.unitType, item.unitTitle, item.homeroomTeacher, item.studentCount);
          inserted += 1;
        }
      }
      return;
    }

    if (prepared.datasetType === 'rules') {
      const findStmt = db.prepare('SELECT id FROM scoring_rules WHERE id = ?');
      const insertStmt = db.prepare(
        `INSERT INTO scoring_rules
          (id, section, category, category_label, name, points, extra_class_points, unit, note, applies_to_monthly_only, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const updateStmt = db.prepare(
        `UPDATE scoring_rules
         SET section = ?, category = ?, category_label = ?, name = ?, points = ?, extra_class_points = ?,
             unit = ?, note = ?, applies_to_monthly_only = ?, is_active = ?
         WHERE id = ?`,
      );

      const importedIds: string[] = [];
      for (const item of prepared.items) {
        importedIds.push(item.id);
        const existing = findStmt.get(item.id) as { id: string } | undefined;
        if (existing) {
          updateStmt.run(
            item.section,
            item.category,
            item.categoryLabel,
            item.name,
            item.points,
            item.extraClassPoints,
            item.unit,
            item.note,
            item.appliesToMonthlyOnly ? 1 : 0,
            item.isActive ? 1 : 0,
            item.id,
          );
          updated += 1;
        } else {
          insertStmt.run(
            item.id,
            item.section,
            item.category,
            item.categoryLabel,
            item.name,
            item.points,
            item.extraClassPoints,
            item.unit,
            item.note,
            item.appliesToMonthlyOnly ? 1 : 0,
            item.isActive ? 1 : 0,
          );
          inserted += 1;
        }
      }

      if (syncMode === 'replace' && importedIds.length > 0) {
        const placeholders = importedIds.map(() => '?').join(', ');
        const deactivated = db
          .prepare(`UPDATE scoring_rules SET is_active = 0 WHERE id NOT IN (${placeholders})`)
          .run(...importedIds);
        replacedCount = deactivated.changes;
      }
      return;
    }

    if (prepared.datasetType === 'weeks') {
      const findStmt = db.prepare('SELECT id FROM emulation_weeks WHERE week_number = ?');
      const insertStmt = db.prepare(
        `INSERT INTO emulation_weeks (week_number, month_number, semester, school_year, start_date, end_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      const updateStmt = db.prepare(
        `UPDATE emulation_weeks
         SET month_number = ?, semester = ?, school_year = ?, start_date = ?, end_date = ?, status = ?
         WHERE id = ?`,
      );

      for (const item of prepared.items) {
        const existing = findStmt.get(item.weekNumber) as { id: number } | undefined;
        if (existing) {
          updateStmt.run(item.monthNumber, item.semester, item.schoolYear, item.startDate, item.endDate, item.status, existing.id);
          updated += 1;
        } else {
          insertStmt.run(
            item.weekNumber,
            item.monthNumber,
            item.semester,
            item.schoolYear,
            item.startDate,
            item.endDate,
            item.status,
          );
          inserted += 1;
        }
      }
      return;
    }

    // prepared.datasetType === 'entries'
    if (syncMode === 'replace' && prepared.items.length > 0) {
      const affectedWeekIds = Array.from(new Set(prepared.items.map((i) => i.weekId)));
      const delStmt = db.prepare('DELETE FROM score_entries WHERE week_id = ?');
      for (const wId of affectedWeekIds) {
        replacedCount += delStmt.run(wId).changes;
      }
    }

    const dupCheckStmt = db.prepare(
      `SELECT id FROM score_entries
       WHERE week_id = ? AND class_id = ? AND rule_id = ? AND entry_date = ? AND session = ? AND quantity = ? AND note = ?
       LIMIT 1`,
    );
    const insertStmt = db.prepare(
      `INSERT INTO score_entries
        (week_id, class_id, rule_id, entry_date, session, quantity, note, created_by_user_id, created_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    const createdLabel = `${actorName} (Google Sheet)`;
    for (const item of prepared.items) {
      if (syncMode === 'upsert') {
        const dup = dupCheckStmt.get(
          item.weekId,
          item.classId,
          item.ruleId,
          item.entryDate,
          item.session,
          item.quantity,
          item.note,
        );
        if (dup) {
          skipped += 1;
          continue;
        }
      }
      insertStmt.run(
        item.weekId,
        item.classId,
        item.ruleId,
        item.entryDate,
        item.session,
        item.quantity,
        item.note,
        actorUserId,
        createdLabel,
      );
      inserted += 1;
    }
  });

  tx();

  const parts: string[] = [];
  if (inserted > 0) parts.push(`Thêm mới ${inserted}`);
  if (updated > 0) parts.push(`Cập nhật ${updated}`);
  if (skipped > 0) parts.push(`Bỏ qua trùng ${skipped}`);
  if (replacedCount > 0) {
    parts.push(
      prepared.datasetType === 'rules'
        ? `Tạm ngưng ${replacedCount} tiêu chí cũ`
        : `Ghi đè ${replacedCount} bản ghi cũ`,
    );
  }
  if (parts.length === 0) parts.push('Không có thay đổi mới');

  return {
    datasetType: prepared.datasetType,
    inserted,
    updated,
    skipped,
    replacedCount,
    issues,
    summary: parts.join(' · '),
  };
}
