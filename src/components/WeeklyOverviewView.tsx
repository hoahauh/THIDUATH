import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, FileText, Lock, Plus, Search, ShieldAlert, Unlock } from 'lucide-react';
import { formatScore } from '../shared/scoring.ts';
import type { ClassWeeklySummary, EmulationWeek, UserPublic } from '../shared/types.ts';
import { RankText } from './RankText.tsx';

interface WeeklyOverviewViewProps {
  user: UserPublic;
  week: EmulationWeek | null;
  summaries: ClassWeeklySummary[];
  loading: boolean;
  onOpenReport: (classId: number) => void;
  onOpenLedgerForClass: (classId: number) => void;
  onToggleWeekStatus: (status: 'open' | 'approved') => Promise<void>;
  onCreateNewWeek: (payload: {
    weekNumber: number;
    monthNumber: number;
    semester: number;
    startDate: string;
    endDate: string;
  }) => Promise<void>;
}

export function WeeklyOverviewView({
  user,
  week,
  summaries,
  loading,
  onOpenReport,
  onOpenLedgerForClass,
  onToggleWeekStatus,
  onCreateNewWeek,
}: WeeklyOverviewViewProps) {
  const [unitFilter, setUnitFilter] = useState<'all' | 'sao_nhi_dong' | 'chi_doi'>('all');
  const [search, setSearch] = useState('');
  const [showNewWeekForm, setShowNewWeekForm] = useState(false);
  const [weekNumber, setWeekNumber] = useState(15);
  const [monthNumber, setMonthNumber] = useState(12);
  const [semester, setSemester] = useState(1);
  const [startDate, setStartDate] = useState('2026-12-07');
  const [endDate, setEndDate] = useState('2026-12-11');
  const [savingWeek, setSavingWeek] = useState(false);
  const [weekError, setWeekError] = useState('');

  const rankedSummaries = useMemo(() => {
    const sorted = [...summaries].sort((a, b) => {
      if (a.isCancelled !== b.isCancelled) return a.isCancelled ? 1 : -1;
      if (b.finalTotalScore !== a.finalTotalScore) return b.finalTotalScore - a.finalTotalScore;
      return b.disciplineScore - a.disciplineScore;
    });
    return sorted.map((s, idx) => ({ ...s, position: idx + 1 }));
  }, [summaries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rankedSummaries.filter((s) => {
      if (unitFilter !== 'all' && s.classInfo.unitType !== unitFilter) return false;
      if (!q) return true;
      return (
        s.classInfo.name.toLowerCase().includes(q) ||
        s.classInfo.homeroomTeacher.toLowerCase().includes(q) ||
        s.classInfo.unitTitle.toLowerCase().includes(q)
      );
    });
  }, [rankedSummaries, unitFilter, search]);

  const metrics = useMemo(() => {
    const active = summaries.filter((s) => !s.isCancelled);
    const avg = active.length
      ? active.reduce((acc, s) => acc + s.finalTotalScore, 0) / active.length
      : 0;
    const highRank = summaries.filter((s) => s.finalRank === 'XUAT_SAC' || s.finalRank === 'TOT').length;
    const totalViolations = summaries.reduce(
      (acc, s) => acc + s.disciplineItems.reduce((x, i) => x + i.quantity, 0),
      0,
    );
    const pendingFeedback = summaries.reduce((acc, s) => acc + s.pendingFeedbackCount, 0);
    const sanctionedCount = summaries.filter(
      (s) => s.isDemoted || s.fraudPenaltyPoints > 0 || s.isCancelled,
    ).length;
    return { avg, highRank, totalViolations, pendingFeedback, sanctionedCount };
  }, [summaries]);

  const handleCreateWeekSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWeekError('');
    setSavingWeek(true);
    try {
      await onCreateNewWeek({ weekNumber, monthNumber, semester, startDate, endDate });
      setShowNewWeekForm(false);
    } catch (err) {
      setWeekError(err instanceof Error ? err.message : 'Không thể tạo tuần thi đua mới.');
    } finally {
      setSavingWeek(false);
    }
  };

  const canLogClass = (classId: number) => {
    if (user.role === 'admin') return true;
    if (user.role === 'red_flag') {
      return user.assignedClassIds.includes(classId) && week?.status === 'open';
    }
    return false;
  };

  return (
    <div className="space-y-8">
      {/* Week Metadata & Admin Status Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs text-slate-500">
            {week
              ? `Học kỳ ${week.semester} · Năm học ${week.schoolYear} · Tháng ${week.monthNumber} (${week.startDate} đến ${week.endDate})`
              : 'Khối Tiểu học · Trường TH&THCS Phước Hiệp'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            {week ? `Bảng tổng hợp Thi đua Tuần ${week.weekNumber}` : 'Bảng tổng hợp Thi đua'}
          </h1>
        </div>

        {user.role === 'admin' && week && (
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowNewWeekForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Mở tuần mới</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleWeekStatus(week.status === 'approved' ? 'open' : 'approved')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                week.status === 'approved'
                  ? 'text-slate-800 bg-white border border-slate-300 hover:bg-slate-50'
                  : 'text-white bg-red-700 hover:bg-red-800'
              }`}
            >
              {week.status === 'approved' ? (
                <>
                  <Unlock className="w-4 h-4" />
                  <span>Mở lại sổ tuần</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Duyệt chốt tuần {week.weekNumber}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Inline New Week Creator (Admin) */}
      {showNewWeekForm && user.role === 'admin' && (
        <form
          onSubmit={handleCreateWeekSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">
              Khởi tạo Tuần thi đua mới (Khối Tiểu học)
            </h2>
            <button
              type="button"
              onClick={() => setShowNewWeekForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Đóng
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Tuần số</label>
              <input
                type="number"
                min={1}
                max={40}
                value={weekNumber}
                onChange={(e) => setWeekNumber(Number(e.target.value))}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Tháng</label>
              <input
                type="number"
                min={1}
                max={12}
                value={monthNumber}
                onChange={(e) => setMonthNumber(Number(e.target.value))}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Học kỳ</label>
              <select
                value={semester}
                onChange={(e) => setSemester(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value={1}>Học kỳ I</option>
                <option value={2}>Học kỳ II</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Từ ngày</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Đến ngày</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          {weekError && <p className="text-sm text-red-700">{weekError}</p>}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingWeek}
              className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60"
            >
              {savingWeek ? 'Đang tạo...' : 'Lưu tuần thi đua mới'}
            </button>
          </div>
        </form>
      )}

      {/* 4-Column KPI Strip (Single Flat Container with Hairline Dividers) */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Điểm trung bình toàn khối</p>
          <p className="font-mono text-3xl font-semibold text-slate-900 mt-1.5 tabular-nums">
            {formatScore(metrics.avg)}
            <span className="text-sm font-normal text-slate-400"> / 100</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Thang điểm Tiểu học · Học tập cố định 0đ
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Lớp đạt Xuất sắc / Tốt</p>
          <p className="font-mono text-3xl font-semibold text-emerald-700 mt-1.5 tabular-nums">
            {metrics.highRank}
            <span className="text-sm font-normal text-slate-400"> / {summaries.length} lớp</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {week?.status === 'approved' ? 'Đã duyệt kết quả chính thức' : 'Đang mở ghi nhận Cờ đỏ'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Lượt lỗi nề nếp ghi nhận</p>
          <p className="font-mono text-3xl font-semibold text-slate-900 mt-1.5 tabular-nums">
            {metrics.totalViolations}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {metrics.sanctionedCount > 0
              ? `${metrics.sanctionedCount} lớp có chế tài / hạ bậc`
              : 'Không có chế tài đặc biệt'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Kiến nghị GVCN chờ xử lý</p>
          <p className="font-mono text-3xl font-semibold text-amber-700 mt-1.5 tabular-nums">
            {metrics.pendingFeedback}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Phản hồi cần Tổng phụ trách đối soát
          </p>
        </div>
      </div>

      {/* Main Leaderboard Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setUnitFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                unitFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả ({summaries.length})
            </button>
            <button
              type="button"
              onClick={() => setUnitFilter('sao_nhi_dong')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                unitFilter === 'sao_nhi_dong'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sao Nhi đồng (Khối 1–3)
            </button>
            <button
              type="button"
              onClick={() => setUnitFilter('chi_doi')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                unitFilter === 'chi_doi'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chi đội (Khối 4–5)
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm lớp, Sao/Chi đội hoặc GVCN..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-6 pr-3 w-14">Hạng</th>
                <th className="py-3 px-3">Lớp / Đơn vị</th>
                <th className="py-3 px-3">Giáo viên chủ nhiệm</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Nề nếp (/60)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Học tập</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Phong trào (/40)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Tổng (/100)</th>
                <th className="py-3 px-3">Xếp loại tuần</th>
                <th className="py-3 pl-3 pr-6 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={9} className="py-4 px-6">
                      <div className="h-4 bg-slate-100 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-6 text-center text-sm text-slate-500">
                    Không tìm thấy lớp phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const isOwnClass =
                    user.role === 'homeroom_teacher' && user.assignedClassIds.includes(s.classInfo.id);
                  const canInspectDetail = user.role !== 'homeroom_teacher' || isOwnClass;

                  return (
                    <tr
                      key={s.classInfo.id}
                      className={`hover:bg-slate-50/80 transition-colors ${isOwnClass ? 'bg-red-50/30' : ''}`}
                    >
                      <td className="py-3.5 pl-6 pr-3 font-mono text-sm font-semibold text-slate-500 tabular-nums">
                        {s.isCancelled ? '—' : `#${s.position}`}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-semibold text-slate-900">
                          Lớp {s.classInfo.name}
                          {isOwnClass && (
                            <span className="ml-2 text-xs font-medium text-red-700">· Lớp phụ trách</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {s.classInfo.unitType === 'sao_nhi_dong' ? 'Sao Nhi đồng' : 'Chi đội'} ·{' '}
                          {s.classInfo.unitTitle}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-slate-700 whitespace-nowrap">
                        {s.classInfo.homeroomTeacher}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">{formatScore(s.disciplineScore)}</span>
                        {s.disciplineDeductions > 0 && (
                          <span className="block text-xs text-red-700">
                            -{formatScore(s.disciplineDeductions)}đ
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-slate-400 tabular-nums">0</td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">{formatScore(s.movementScore)}</span>
                        {(s.movementBonuses > 0 || s.movementDeductions > 0) && (
                          <span className="block text-xs text-slate-500">
                            {s.movementBonuses > 0 ? `+${formatScore(s.movementBonuses)}` : ''}
                            {s.movementBonuses > 0 && s.movementDeductions > 0 ? ' / ' : ''}
                            {s.movementDeductions > 0 ? `-${formatScore(s.movementDeductions)}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                        <span className="text-base font-bold text-slate-900">
                          {formatScore(s.finalTotalScore)}
                        </span>
                        {s.fraudPenaltyPoints > 0 && (
                          <span className="block text-xs text-red-700">-20đ gian lận</span>
                        )}
                        {s.transferredBonusPoints > 0 && (
                          <span className="block text-xs text-emerald-700">
                            +{formatScore(s.transferredBonusPoints)}đ chuyển trực
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <RankText rank={s.finalRank} isDemoted={s.isDemoted} />
                        {s.isDemoted && (
                          <p className="text-xs text-amber-700 mt-0.5 max-w-[200px] truncate" title={s.demotionReasons.join('; ')}>
                            {s.demotionReasons[0]}
                          </p>
                        )}
                        {s.pendingFeedbackCount > 0 && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            {s.pendingFeedbackCount} kiến nghị chờ duyệt
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          {canLogClass(s.classInfo.id) && (
                            <button
                              type="button"
                              onClick={() => onOpenLedgerForClass(s.classInfo.id)}
                              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline-offset-4 hover:underline"
                            >
                              Nhập điểm
                            </button>
                          )}
                          {canInspectDetail ? (
                            <button
                              type="button"
                              onClick={() => onOpenReport(s.classInfo.id)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Báo cáo</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Chỉ xem lớp mình</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Visual Score Comparison Bar Grid */}
      {rankedSummaries.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Biểu đồ tương quan điểm Nề nếp &amp; Phong trào toàn khối
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mốc Xuất sắc ≥ 95đ · Mốc Tốt ≥ 80đ · Mốc Khá ≥ 65đ · Điểm Học tập Tiểu học cố định 0đ
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2.5 bg-slate-800 rounded-xs inline-block" />
                Nề nếp (tối đa 60đ)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2.5 bg-red-700 rounded-xs inline-block" />
                Phong trào (tối đa 40đ)
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {rankedSummaries.map((s) => {
              const discPct = Math.min(60, s.disciplineScore);
              const movPct = Math.min(100 - discPct, s.movementScore);
              return (
                <div key={s.classInfo.id} className="grid grid-cols-12 items-center gap-3 text-xs">
                  <div className="col-span-3 sm:col-span-2 flex items-center justify-between">
                    <span className="font-semibold text-slate-900">Lớp {s.classInfo.name}</span>
                    <span className="text-slate-400 hidden sm:inline">
                      {s.classInfo.unitType === 'sao_nhi_dong' ? 'Sao' : 'Chi đội'}
                    </span>
                  </div>
                  <div className="col-span-7 sm:col-span-8">
                    <div className="w-full h-3 bg-slate-100 rounded-xs overflow-hidden flex">
                      {!s.isCancelled ? (
                        <>
                          <div
                            style={{ width: `${discPct}%` }}
                            className="h-full bg-slate-800 transition-all duration-200"
                            title={`Nề nếp: ${formatScore(s.disciplineScore)}đ`}
                          />
                          <div
                            style={{ width: `${Math.max(0, movPct)}%` }}
                            className="h-full bg-red-700 transition-all duration-200"
                            title={`Phong trào: ${formatScore(s.movementScore)}đ`}
                          />
                        </>
                      ) : (
                        <div className="h-full w-full bg-red-100" />
                      )}
                    </div>
                  </div>
                  <div className="col-span-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                    {s.isCancelled ? 'Hủy' : `${formatScore(s.finalTotalScore)}đ`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Special Notice Banner if Week Approved */}
      {week?.status === 'approved' && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex items-center justify-between gap-4 text-sm">
          <div className="flex items-center gap-3 text-slate-700">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Kết quả Tuần {week.weekNumber} đã được duyệt chốt bởi{' '}
              <strong className="text-slate-900">{week.approvedBy}</strong>. Đội Cờ đỏ không thể thay đổi số liệu đã duyệt.
            </span>
          </div>
          {week.approvedAt && (
            <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0">
              {week.approvedAt}
            </span>
          )}
        </div>
      )}

      {metrics.sanctionedCount > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-5 py-4 flex items-start gap-3 text-sm text-amber-950">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Lưu ý chế tài tuần {week?.weekNumber}:</span> Hiện có{' '}
            <span className="font-mono font-semibold">{metrics.sanctionedCount}</span> lớp đang áp dụng chế tài đặc biệt hoặc hạ 01 bậc thi đua theo Quy định Mục 3.3. Nhấn <strong>Báo cáo</strong> tại từng lớp để xem chi tiết căn cứ xử lý.
          </div>
        </div>
      )}
    </div>
  );
}
