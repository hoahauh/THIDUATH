import type {
  ClassWeeklySummary,
  EmulationWeek,
  GoogleSheetDatasetType,
  GoogleSheetPreviewResult,
  GoogleSheetSource,
  GoogleSheetSyncMode,
  GoogleSheetSyncResult,
  SchoolClass,
  ScoreEntry,
  ScoringRule,
  TeacherFeedback,
  UserPublic,
  WeeklySanction,
} from '../shared/types.ts';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { error: text || 'Phản hồi không hợp lệ từ máy chủ.' };
  }

  if (!res.ok) {
    const err = new Error(String(data.error || `Lỗi máy chủ (${res.status})`)) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    if (typeof data.code === 'string') err.code = data.code;
    throw err;
  }

  return data as T;
}

export interface AuthStatusResponse {
  bootstrapped: boolean;
  envAdminConfigured: boolean;
  roster: Array<{
    username: string;
    fullName: string;
    role: UserPublic['role'];
    activated: boolean;
    mustChangePassword: boolean;
  }>;
}

export interface PeriodAggregatedClass {
  classInfo: SchoolClass;
  weeksCount: number;
  avgDiscipline: number;
  avgMovement: number;
  monthlyTaskDeduction: number;
  periodScore: number;
  demotionCount: number;
  cancelledCount: number;
  totalDeductions: number;
  totalBonuses: number;
  weeklyScores: Array<{ weekNumber: number; score: number; rank: string }>;
}

export interface ParsedDutyNoteResult {
  items: Array<{
    ruleId: string;
    quantity: number;
    session: 'sang' | 'chieu' | 'ca_ngay';
    note: string;
    reason: string;
  }>;
  skippedExceptions: string[];
  summaryNote: string;
}

export const api = {
  getAuthStatus: () => apiFetch<AuthStatusResponse>('/api/auth/status'),
  bootstrapAdmin: (body: { adminPassword: string; staffTempPassword?: string }) =>
    apiFetch<{ token: string; user: UserPublic }>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (body: { username: string; password: string }) =>
    apiFetch<{ token: string; user: UserPublic }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    apiFetch<{ token: string; user: UserPublic }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getBootstrapData: () =>
    apiFetch<{ classes: SchoolClass[]; rules: ScoringRule[]; weeks: EmulationWeek[] }>('/api/bootstrap-data'),
  getWeekSummary: (weekId: number) =>
    apiFetch<{ summaries: ClassWeeklySummary[] }>(`/api/weeks/${weekId}/summary`),
  getPeriodAnalytics: (params: { scope: 'month' | 'semester'; monthNumber?: number; semester?: number }) => {
    const q = new URLSearchParams({ scope: params.scope });
    if (params.monthNumber) q.set('monthNumber', String(params.monthNumber));
    if (params.semester) q.set('semester', String(params.semester));
    return apiFetch<{ weeks: EmulationWeek[]; aggregated: PeriodAggregatedClass[] }>(
      `/api/analytics/period?${q.toString()}`,
    );
  },
  createWeek: (body: {
    weekNumber: number;
    monthNumber: number;
    semester: number;
    startDate: string;
    endDate: string;
  }) =>
    apiFetch<{ week: EmulationWeek }>('/api/weeks', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateWeekStatus: (weekId: number, status: 'open' | 'approved') =>
    apiFetch<{ week: EmulationWeek }>(`/api/weeks/${weekId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getEntries: (weekId: number, classId?: number) => {
    const q = new URLSearchParams({ weekId: String(weekId) });
    if (classId) q.set('classId', String(classId));
    return apiFetch<{ entries: ScoreEntry[] }>(`/api/entries?${q.toString()}`);
  },
  createEntry: (body: {
    weekId: number;
    classId: number;
    ruleId: string;
    entryDate: string;
    session: 'sang' | 'chieu' | 'ca_ngay';
    quantity: number;
    note: string;
  }) =>
    apiFetch<{ entry: ScoreEntry }>('/api/entries', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteEntry: (entryId: number) =>
    apiFetch<{ deleted: boolean }>(`/api/entries/${entryId}`, {
      method: 'DELETE',
    }),
  saveSanction: (
    weekId: number,
    classId: number,
    body: {
      fraudPenalty: boolean;
      fraudNote: string;
      redFlagCancelled: boolean;
      transferredToClassId: number | null;
      transferNote: string;
      schoolViolence: boolean;
      noPeriodicMeeting: boolean;
      unpaidFundOver5: boolean;
      demotionNote: string;
      pedagogicalAdvice: string;
    },
  ) =>
    apiFetch<{ sanction: WeeklySanction }>(`/api/sanctions/${weekId}/${classId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  getFeedback: (weekId?: number) =>
    apiFetch<{ feedback: TeacherFeedback[] }>(weekId ? `/api/feedback?weekId=${weekId}` : '/api/feedback'),
  createFeedback: (body: { weekId: number; classId: number; subject: string; message: string }) =>
    apiFetch<{ feedback: TeacherFeedback }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  replyFeedback: (id: number, body: { adminReply: string; status: 'reviewed' | 'resolved' }) =>
    apiFetch<{ feedback: TeacherFeedback }>(`/api/feedback/${id}/reply`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  updateRule: (
    ruleId: string,
    body: { name: string; points: number; extraClassPoints: number; note: string; isActive: boolean },
  ) =>
    apiFetch<{ rule: ScoringRule }>(`/api/rules/${encodeURIComponent(ruleId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getAdminUsers: () => apiFetch<{ users: UserPublic[] }>('/api/admin/users'),
  createAdminUser: (body: {
    username: string;
    fullName: string;
    role: UserPublic['role'];
    tempPassword: string;
    assignedClassIds: number[];
  }) =>
    apiFetch<{ user: UserPublic }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAdminUser: (
    userId: number,
    body: {
      fullName?: string;
      assignedClassIds?: number[];
      isActive?: boolean;
      resetPassword?: string;
    },
  ) =>
    apiFetch<{ user: UserPublic }>(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  generatePedagogicalAdvice: (body: { weekId: number; classId: number }) =>
    apiFetch<{ advice: string }>('/api/gemini/pedagogical-advice', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  parseDutyNote: (body: { rawText: string }) =>
    apiFetch<ParsedDutyNoteResult>('/api/gemini/parse-duty-note', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  askAssistant: (body: { question: string; weekId?: number }) =>
    apiFetch<{ answer: string }>('/api/gemini/assistant', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getGoogleSheetSources: () =>
    apiFetch<{ sources: GoogleSheetSource[] }>('/api/admin/google-sheets/sources'),
  createGoogleSheetSource: (body: {
    name: string;
    sheetUrl: string;
    datasetType: GoogleSheetDatasetType;
    sheetTabName: string;
    syncMode: GoogleSheetSyncMode;
  }) =>
    apiFetch<{ source: GoogleSheetSource }>('/api/admin/google-sheets/sources', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteGoogleSheetSource: (id: number) =>
    apiFetch<{ deleted: boolean }>(`/api/admin/google-sheets/sources/${id}`, {
      method: 'DELETE',
    }),
  previewGoogleSheet: (body: {
    sheetUrl: string;
    datasetType: GoogleSheetDatasetType;
    sheetTabName?: string;
    defaultWeekId?: number | null;
  }) =>
    apiFetch<GoogleSheetPreviewResult>('/api/admin/google-sheets/preview', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  syncGoogleSheet: (body: {
    sheetUrl: string;
    datasetType: GoogleSheetDatasetType;
    sheetTabName?: string;
    syncMode: GoogleSheetSyncMode;
    defaultWeekId?: number | null;
    sourceId?: number | null;
  }) =>
    apiFetch<GoogleSheetSyncResult>('/api/admin/google-sheets/sync', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
