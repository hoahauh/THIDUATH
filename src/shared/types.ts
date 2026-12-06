export type UserRole = 'admin' | 'red_flag' | 'homeroom_teacher';

export type ClassUnitType = 'sao_nhi_dong' | 'chi_doi';

export type RuleSection = 'discipline' | 'movement';

export type RuleCategory =
  | 'trang_phuc'
  | 've_sinh'
  | 'tap_the'
  | 'chuyen_can'
  | 'dao_duc'
  | 'trang_tri'
  | 'phong_trao_tru'
  | 'thanh_tich_truong'
  | 'thanh_tich_xa';

export type RankCode = 'XUAT_SAC' | 'TOT' | 'KHA' | 'TRUNG_BINH' | 'YEU' | 'HUY_KET_QUA';

export interface UserPublic {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  assignedClassIds: number[];
  mustChangePassword: boolean;
  isActive: boolean;
  passwordConfigured: boolean;
  createdAt: string;
}

export interface SchoolClass {
  id: number;
  name: string;
  grade: number;
  unitType: ClassUnitType;
  unitTitle: string;
  homeroomTeacher: string;
  studentCount: number;
}

export interface ScoringRule {
  id: string;
  section: RuleSection;
  category: RuleCategory;
  categoryLabel: string;
  name: string;
  points: number; // negative for deductions, positive for bonuses
  extraClassPoints: number; // e.g., vô lễ: -2/HS and -2/lớp
  unit: string;
  note: string;
  appliesToMonthlyOnly: boolean;
  isActive: boolean;
}

export interface EmulationWeek {
  id: number;
  weekNumber: number;
  monthNumber: number;
  semester: number;
  schoolYear: string;
  startDate: string;
  endDate: string;
  status: 'open' | 'approved';
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface ScoreEntry {
  id: number;
  weekId: number;
  classId: number;
  ruleId: string;
  entryDate: string;
  session: 'sang' | 'chieu' | 'ca_ngay';
  quantity: number;
  note: string;
  createdByUserId: number;
  createdByName: string;
  createdAt: string;
  // joined fields
  ruleName?: string;
  ruleSection?: RuleSection;
  ruleCategory?: RuleCategory;
  ruleCategoryLabel?: string;
  rulePoints?: number;
  ruleExtraClassPoints?: number;
  ruleUnit?: string;
  appliesToMonthlyOnly?: boolean;
  className?: string;
}

export interface WeeklySanction {
  id: number;
  weekId: number;
  classId: number;
  fraudPenalty: boolean;
  fraudNote: string;
  redFlagCancelled: boolean;
  transferredToClassId: number | null;
  transferredFromClassId: number | null;
  transferNote: string;
  schoolViolence: boolean;
  noPeriodicMeeting: boolean;
  unpaidFundOver5: boolean;
  demotionNote: string;
  pedagogicalAdvice: string;
  updatedBy: string;
  updatedAt: string;
}

export interface TeacherFeedback {
  id: number;
  weekId: number;
  classId: number;
  className?: string;
  authorUserId: number;
  authorName: string;
  subject: string;
  message: string;
  status: 'pending' | 'reviewed' | 'resolved';
  adminReply: string;
  repliedBy: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface RuleAggregation {
  ruleId: string;
  ruleName: string;
  categoryLabel: string;
  unit: string;
  quantity: number;
  unitPoints: number;
  extraClassPoints: number;
  totalPoints: number;
  notes: string[];
  appliesToMonthlyOnly: boolean;
}

export interface ClassWeeklySummary {
  classInfo: SchoolClass;
  weekInfo: EmulationWeek;
  disciplineBase: number;
  disciplineDeductions: number;
  disciplineScore: number;
  disciplineItems: RuleAggregation[];
  academicScore: number; // Strictly 0 for Primary level
  movementBase: number;
  movementDeductions: number;
  movementBonuses: number;
  movementScore: number;
  movementDeductionItems: RuleAggregation[];
  movementBonusItems: RuleAggregation[];
  monthlyOnlyDeduction: number;
  fraudPenaltyPoints: number;
  transferredBonusPoints: number;
  rawTotalScore: number;
  finalTotalScore: number;
  baseRank: RankCode;
  finalRank: RankCode;
  demotionReasons: string[];
  isDemoted: boolean;
  isCancelled: boolean;
  sanction: WeeklySanction | null;
  entryCount: number;
  pendingFeedbackCount: number;
  transferredToClassName?: string | null;
  transferredFromClassName?: string | null;
}

export type GoogleSheetDatasetType = 'entries' | 'classes' | 'rules' | 'weeks';
export type GoogleSheetSyncMode = 'upsert' | 'replace';

export interface GoogleSheetSource {
  id: number;
  name: string;
  sheetUrl: string;
  datasetType: GoogleSheetDatasetType;
  sheetTabName: string;
  syncMode: GoogleSheetSyncMode;
  lastSyncedAt: string | null;
  lastSyncSummary: string;
  createdAt: string;
}

export interface GoogleSheetRowIssue {
  rowNumber: number;
  message: string;
}

export interface GoogleSheetPreviewResult {
  datasetType: GoogleSheetDatasetType;
  resolvedUrl: string;
  headers: string[];
  totalRows: number;
  validCount: number;
  issues: GoogleSheetRowIssue[];
  previewRows: Array<Record<string, string | number | boolean>>;
}

export interface GoogleSheetSyncResult {
  datasetType: GoogleSheetDatasetType;
  inserted: number;
  updated: number;
  skipped: number;
  replacedCount: number;
  issues: GoogleSheetRowIssue[];
  summary: string;
}
