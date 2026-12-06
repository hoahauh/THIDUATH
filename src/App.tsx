import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { AdminConfigView } from './components/AdminConfigView.tsx';
import { AssistantView } from './components/AssistantView.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { ChangePasswordModal } from './components/ChangePasswordModal.tsx';
import { DailyLedgerView } from './components/DailyLedgerView.tsx';
import { FeedbackView } from './components/FeedbackView.tsx';
import { OfficialReportView } from './components/OfficialReportView.tsx';
import { PeriodAnalyticsView } from './components/PeriodAnalyticsView.tsx';
import { WeeklyOverviewView } from './components/WeeklyOverviewView.tsx';
import { api, setAuthToken, type AuthStatusResponse } from './lib/api.ts';
import { ROLE_LABELS } from './shared/scoring.ts';
import type {
  ClassWeeklySummary,
  EmulationWeek,
  SchoolClass,
  ScoreEntry,
  ScoringRule,
  TeacherFeedback,
  UserPublic,
} from './shared/types.ts';

const EMBLEM_IMG = '/src/assets/images/pioneer_emblem_crest_1796547628100.jpg';

type NavTab =
  | 'overview'
  | 'ledger'
  | 'report'
  | 'analytics'
  | 'feedback'
  | 'assistant'
  | 'admin';

const TAB_LABELS: Record<NavTab, string> = {
  overview: 'Bảng thi đua tuần',
  ledger: 'Sổ trực Cờ đỏ',
  report: 'Báo cáo chuẩn Mẫu',
  analytics: 'Thống kê Tháng / HK',
  feedback: 'Kiến nghị GVCN',
  assistant: 'Trợ lý Liên đội',
  admin: 'Cấu hình & Tài khoản',
};

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [statusError, setStatusError] = useState('');
  const [user, setUser] = useState<UserPublic | null>(null);
  const [emblemErr, setEmblemErr] = useState(false);

  // Navigation & Workspace State
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);

  // Domain Data State
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [rules, setRules] = useState<ScoringRule[]>([]);
  const [weeks, setWeeks] = useState<EmulationWeek[]>([]);
  const [selectedWeekId, setSelectedWeekId] = useState<number>(0);
  const [selectedClassId, setSelectedClassId] = useState<number>(0);
  const [summaries, setSummaries] = useState<ClassWeeklySummary[]>([]);
  const [entries, setEntries] = useState<ScoreEntry[]>([]);
  const [feedbackList, setFeedbackList] = useState<TeacherFeedback[]>([]);
  const [loadingWeekData, setLoadingWeekData] = useState(false);

  const loadAuthStatus = useCallback(async () => {
    try {
      setStatusError('');
      const st = await api.getAuthStatus();
      setAuthStatus(st);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Không thể kết nối máy chủ.');
    }
  }, []);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  const loadBootstrapData = useCallback(async () => {
    const data = await api.getBootstrapData();
    setClasses(data.classes);
    setRules(data.rules);
    setWeeks(data.weeks);
    setSelectedWeekId((prev) => (prev && data.weeks.some((w) => w.id === prev) ? prev : data.weeks[0]?.id || 0));
    setSelectedClassId((prev) => (prev && data.classes.some((c) => c.id === prev) ? prev : data.classes[0]?.id || 0));
  }, []);

  const loadWeekDetails = useCallback(async (weekId: number) => {
    if (!weekId) return;
    setLoadingWeekData(true);
    try {
      const [sumRes, entRes, fbRes] = await Promise.all([
        api.getWeekSummary(weekId),
        api.getEntries(weekId),
        api.getFeedback(weekId),
      ]);
      setSummaries(sumRes.summaries);
      setEntries(entRes.entries);
      setFeedbackList(fbRes.feedback);
    } finally {
      setLoadingWeekData(false);
    }
  }, []);

  useEffect(() => {
    if (user && !user.mustChangePassword) {
      void loadBootstrapData();
    }
  }, [user, loadBootstrapData]);

  useEffect(() => {
    if (user && !user.mustChangePassword && selectedWeekId) {
      void loadWeekDetails(selectedWeekId);
    }
  }, [user, selectedWeekId, loadWeekDetails]);

  const handleAuthSuccess = (token: string, authedUser: UserPublic) => {
    setAuthToken(token);
    setUser(authedUser);
    if (authedUser.role === 'homeroom_teacher' && authedUser.assignedClassIds[0]) {
      setSelectedClassId(authedUser.assignedClassIds[0]);
    }
    setActiveTab('overview');
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setSummaries([]);
    setEntries([]);
    setFeedbackList([]);
    setActiveTab('overview');
    void loadAuthStatus();
  };

  const refreshAll = async () => {
    await loadBootstrapData();
    if (selectedWeekId) {
      await loadWeekDetails(selectedWeekId);
    }
  };

  const currentWeek = useMemo(
    () => weeks.find((w) => w.id === selectedWeekId) || null,
    [weeks, selectedWeekId],
  );

  // Loading / Auth Gate
  if (!authStatus) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-sm font-medium text-slate-700">
            {statusError || 'Đang khởi động Hệ thống Quản trị Thi đua Liên đội...'}
          </p>
          {statusError && (
            <button
              type="button"
              onClick={() => void loadAuthStatus()}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg"
            >
              Thử lại
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!user || user.mustChangePassword) {
    return (
      <AuthGate
        authStatus={authStatus}
        pendingPasswordChangeUser={user && user.mustChangePassword ? user : null}
        onAuthSuccess={handleAuthSuccess}
        onRefreshStatus={loadAuthStatus}
        onLogout={handleLogout}
      />
    );
  }

  const navItems: Array<{ id: NavTab; label: string; Icon: typeof LayoutDashboard; visible: boolean }> = [
    { id: 'overview', label: 'Bảng thi đua tuần', Icon: LayoutDashboard, visible: true },
    {
      id: 'ledger',
      label: user.role === 'homeroom_teacher' ? 'Nhật ký lớp phụ trách' : 'Sổ trực Cờ đỏ',
      Icon: ClipboardList,
      visible: true,
    },
    { id: 'report', label: 'Báo cáo chuẩn Mẫu', Icon: FileText, visible: true },
    { id: 'analytics', label: 'Thống kê Tháng / HK', Icon: BarChart3, visible: true },
    { id: 'feedback', label: 'Kiến nghị GVCN', Icon: MessageSquare, visible: true },
    { id: 'assistant', label: 'Trợ lý Liên đội', Icon: Sparkles, visible: true },
    { id: 'admin', label: 'Cấu hình & Tài khoản', Icon: Settings, visible: user.role === 'admin' },
  ];

  const handleToggleWeekStatus = async (status: 'open' | 'approved') => {
    if (!currentWeek) return;
    await api.updateWeekStatus(currentWeek.id, status);
    await refreshAll();
  };

  const handleCreateNewWeek = async (payload: {
    weekNumber: number;
    monthNumber: number;
    semester: number;
    startDate: string;
    endDate: string;
  }) => {
    const res = await api.createWeek(payload);
    await loadBootstrapData();
    setSelectedWeekId(res.week.id);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-slate-200 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
          {!emblemErr ? (
            <img
              src={EMBLEM_IMG}
              alt="Biểu trưng Liên đội Phước Hiệp"
              referrerPolicy="no-referrer"
              onError={() => setEmblemErr(true)}
              className="w-full h-full object-contain"
            />
          ) : (
            <ShieldCheck className="w-5 h-5 text-red-700" />
          )}
        </div>
        <div className="min-w-0">
          <p className="font-display text-sm font-bold text-slate-900 truncate">
            Liên đội Phước Hiệp
          </p>
          <p className="text-[11px] text-slate-500 truncate">Khối Tiểu học · Thang 100đ</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems
          .filter((item) => item.visible)
          .map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-red-50 text-red-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-red-700' : 'text-slate-400'}`} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 truncate">{user.fullName}</p>
          <p className="text-[11px] text-slate-500 truncate">{ROLE_LABELS[user.role]}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowChangePassword(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Đổi MK</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex">
      {/* Desktop Fixed Sidebar (260px) */}
      <aside className="no-print hidden lg:block w-[260px] shrink-0 fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div className="w-[268px] max-w-[82vw] h-full shadow-xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Đóng menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-950/40"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-[260px] flex flex-col min-w-0">
        {/* Contextual Top Bar (Single Row: Breadcrumb left, Week Selector + Primary Action right) */}
        <header className="no-print sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Mở menu điều hướng"
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                TH&amp;THCS Phước Hiệp
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{TAB_LABELS[activeTab]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {weeks.length > 0 && activeTab !== 'analytics' && activeTab !== 'admin' && (
              <select
                aria-label="Chọn tuần thi đua"
                value={selectedWeekId}
                onChange={(e) => setSelectedWeekId(Number(e.target.value))}
                className="px-3 py-1.5 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
              >
                {weeks.map((w) => (
                  <option key={w.id} value={w.id}>
                    Tuần {w.weekNumber} (Tháng {w.monthNumber}){w.status === 'approved' ? ' · Đã duyệt' : ''}
                  </option>
                ))}
              </select>
            )}

            {(user.role === 'admin' || user.role === 'red_flag') && activeTab !== 'ledger' && (
              <button
                type="button"
                onClick={() => setActiveTab('ledger')}
                className="hidden sm:inline-flex items-center px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Ghi nhận điểm
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-8 py-7 max-w-[1280px] w-full mx-auto">
          {activeTab === 'overview' && (
            <WeeklyOverviewView
              user={user}
              week={currentWeek}
              summaries={summaries}
              loading={loadingWeekData}
              onOpenReport={(classId) => {
                setSelectedClassId(classId);
                setActiveTab('report');
              }}
              onOpenLedgerForClass={(classId) => {
                setSelectedClassId(classId);
                setActiveTab('ledger');
              }}
              onToggleWeekStatus={handleToggleWeekStatus}
              onCreateNewWeek={handleCreateNewWeek}
            />
          )}

          {activeTab === 'ledger' && (
            <DailyLedgerView
              user={user}
              week={currentWeek}
              classes={classes}
              rules={rules}
              entries={entries}
              initialClassId={selectedClassId}
              onDataChanged={refreshAll}
            />
          )}

          {activeTab === 'report' && (
            <OfficialReportView
              user={user}
              classes={classes}
              summaries={summaries}
              selectedClassId={selectedClassId}
              onSelectClassId={setSelectedClassId}
              onDataChanged={refreshAll}
            />
          )}

          {activeTab === 'analytics' && <PeriodAnalyticsView />}

          {activeTab === 'feedback' && (
            <FeedbackView
              user={user}
              week={currentWeek}
              classes={classes}
              feedbackList={feedbackList}
              onDataChanged={refreshAll}
            />
          )}

          {activeTab === 'assistant' && <AssistantView week={currentWeek} />}

          {activeTab === 'admin' && user.role === 'admin' && (
            <AdminConfigView classes={classes} rules={rules} weeks={weeks} onDataChanged={refreshAll} />
          )}
        </main>
      </div>

      {showChangePassword && (
        <ChangePasswordModal
          onClose={() => setShowChangePassword(false)}
          onSuccess={handleAuthSuccess}
        />
      )}
    </div>
  );
}
