import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Printer, Save, ShieldAlert, Sparkles } from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  buildDefaultPedagogicalAdvice,
  formatOfficialWeeklyReportText,
  formatScore,
  RANK_LABELS,
} from '../shared/scoring.ts';
import type { ClassWeeklySummary, SchoolClass, UserPublic } from '../shared/types.ts';
import { RankText } from './RankText.tsx';

interface OfficialReportViewProps {
  user: UserPublic;
  classes: SchoolClass[];
  summaries: ClassWeeklySummary[];
  selectedClassId: number;
  onSelectClassId: (classId: number) => void;
  onDataChanged: () => Promise<void>;
}

export function OfficialReportView({
  user,
  classes,
  summaries,
  selectedClassId,
  onSelectClassId,
  onDataChanged,
}: OfficialReportViewProps) {
  const viewableClasses = useMemo(() => {
    if (user.role === 'homeroom_teacher') {
      return classes.filter((c) => user.assignedClassIds.includes(c.id));
    }
    return classes;
  }, [classes, user]);

  const activeClassId = viewableClasses.some((c) => c.id === selectedClassId)
    ? selectedClassId
    : viewableClasses[0]?.id || 0;

  const summary = useMemo(
    () => summaries.find((s) => s.classInfo.id === activeClassId) || null,
    [summaries, activeClassId],
  );

  // Admin Sanction State
  const [fraudPenalty, setFraudPenalty] = useState(false);
  const [fraudNote, setFraudNote] = useState('');
  const [redFlagCancelled, setRedFlagCancelled] = useState(false);
  const [transferredToClassId, setTransferredToClassId] = useState<number | ''>('');
  const [transferNote, setTransferNote] = useState('');
  const [schoolViolence, setSchoolViolence] = useState(false);
  const [noPeriodicMeeting, setNoPeriodicMeeting] = useState(false);
  const [unpaidFundOver5, setUnpaidFundOver5] = useState(false);
  const [demotionNote, setDemotionNote] = useState('');
  const [pedagogicalAdvice, setPedagogicalAdvice] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!summary) return;
    const sc = summary.sanction;
    setFraudPenalty(Boolean(sc?.fraudPenalty));
    setFraudNote(sc?.fraudNote || '');
    setRedFlagCancelled(Boolean(sc?.redFlagCancelled));
    setTransferredToClassId(sc?.transferredToClassId || '');
    setTransferNote(sc?.transferNote || '');
    setSchoolViolence(Boolean(sc?.schoolViolence));
    setNoPeriodicMeeting(Boolean(sc?.noPeriodicMeeting));
    setUnpaidFundOver5(Boolean(sc?.unpaidFundOver5));
    setDemotionNote(sc?.demotionNote || '');
    setPedagogicalAdvice(sc?.pedagogicalAdvice || '');
    setSavedNotice('');
    setErrorMsg('');
  }, [summary]);

  const handleSaveSanction = async () => {
    if (!summary) return;
    setSaving(true);
    setErrorMsg('');
    setSavedNotice('');
    try {
      await api.saveSanction(summary.weekInfo.id, summary.classInfo.id, {
        fraudPenalty,
        fraudNote,
        redFlagCancelled,
        transferredToClassId: redFlagCancelled && transferredToClassId ? Number(transferredToClassId) : null,
        transferNote,
        schoolViolence,
        noPeriodicMeeting,
        unpaidFundOver5,
        demotionNote,
        pedagogicalAdvice,
      });
      await onDataChanged();
      setSavedNotice('Đã lưu cập nhật chế tài & kiến nghị sư phạm.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu thay đổi.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateAdvice = async () => {
    if (!summary) return;
    setGeneratingAi(true);
    setErrorMsg('');
    try {
      const res = await api.generatePedagogicalAdvice({
        weekId: summary.weekInfo.id,
        classId: summary.classInfo.id,
      });
      setPedagogicalAdvice(res.advice);
      if (user.role === 'admin') {
        await onDataChanged();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tạo kiến nghị sư phạm bằng AI.');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!summary) return;
    const text = formatOfficialWeeklyReportText(summary);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg('Trình duyệt không hỗ trợ sao chép tự động.');
    }
  };

  if (!summary) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Chưa có dữ liệu báo cáo cho tuần thi đua đang chọn.
      </div>
    );
  }

  const displayedAdvice = pedagogicalAdvice.trim() || buildDefaultPedagogicalAdvice(summary);
  const weeklyMovDed = summary.movementDeductionItems.filter((i) => !i.appliesToMonthlyOnly);

  return (
    <div className="space-y-6">
      {/* Header & Class Selector */}
      <div className="no-print flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs text-slate-500">
            Xuất chuẩn biểu mẫu Liên đội TH&amp;THCS Phước Hiệp · Thang 100 điểm Tiểu học
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
            Báo cáo Thi đua Nề nếp Tuần {summary.weekInfo.weekNumber}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {viewableClasses.length > 1 && (
            <select
              value={activeClassId}
              onChange={(e) => onSelectClassId(Number(e.target.value))}
              className="px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg"
            >
              {viewableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  Lớp {c.name} ({c.unitTitle})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleGenerateAdvice}
            disabled={generatingAi}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-red-700" />
            <span>{generatingAi ? 'Đang soạn kiến nghị...' : 'Soạn kiến nghị AI'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Đã sao chép' : 'Sao chép báo cáo'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>In biên bản</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="no-print bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Official Section 5 Report Sheet */}
        <article
          className={`${
            user.role === 'admin' ? 'lg:col-span-7' : 'lg:col-span-12 max-w-4xl'
          } bg-white border border-slate-200 rounded-xl p-7 sm:p-9 space-y-6`}
        >
          {/* Formal School Header */}
          <div className="pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-red-700 tracking-wide">
                LIÊN ĐỘI TRƯỜNG TH&amp;THCS PHƯỚC HIỆP
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                BÁO CÁO THI ĐUA NỀ NẾP TUẦN {summary.weekInfo.weekNumber} - CẤP TIỂU HỌC
              </h2>
              <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                Thời gian: {summary.weekInfo.startDate} → {summary.weekInfo.endDate} · Học kỳ {summary.weekInfo.semester} ({summary.weekInfo.schoolYear})
              </p>
            </div>
            <div className="sm:text-right shrink-0">
              <p className="text-xs text-slate-500">Xếp loại chính thức</p>
              <div className="mt-1">
                <RankText rank={summary.finalRank} isDemoted={summary.isDemoted} />
              </div>
            </div>
          </div>

          {/* Class Identification */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm pb-4 border-b border-slate-100">
            <div>
              <span className="text-slate-500">Lớp / Sao Nhi đồng: </span>
              <strong className="text-slate-900">
                Lớp {summary.classInfo.name} ({summary.classInfo.unitType === 'sao_nhi_dong' ? 'Sao Nhi đồng' : 'Chi đội'} — {summary.classInfo.unitTitle})
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Giáo viên chủ nhiệm: </span>
              <strong className="text-slate-900">{summary.classInfo.homeroomTeacher}</strong>
            </div>
          </div>

          {/* Section I: Detailed Score Breakdown */}
          <div className="space-y-5">
            <h3 className="font-display text-sm font-bold text-slate-900 tracking-wide">
              I. BẢNG TÍNH ĐIỂM CHI TIẾT (THANG 100 ĐIỂM)
            </h3>

            {/* 1. Discipline */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <h4 className="font-semibold text-slate-900">
                  1. Điểm Nề nếp Cờ đỏ (Mặc định: 60đ)
                </h4>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatScore(summary.disciplineScore)} / 60 điểm
                </span>
              </div>

              {summary.disciplineItems.length === 0 ? (
                <p className="text-sm text-emerald-700 pl-4">
                  Không ghi nhận lỗi vi phạm nề nếp trong tuần.
                </p>
              ) : (
                <ul className="space-y-1.5 pl-4 text-sm text-slate-700">
                  {summary.disciplineItems.map((item) => (
                    <li key={item.ruleId} className="flex items-baseline justify-between gap-4">
                      <span>
                        • {item.ruleName}:{' '}
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          {item.quantity} × {formatScore(Math.abs(item.unitPoints))}đ
                          {item.extraClassPoints !== 0
                            ? ` + ${formatScore(Math.abs(item.extraClassPoints))}đ/lớp`
                            : ''}
                        </span>
                      </span>
                      <span className="font-mono font-semibold text-red-700 tabular-nums whitespace-nowrap">
                        -{formatScore(Math.abs(item.totalPoints))}đ
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-slate-500 pl-4 font-mono tabular-nums">
                =&gt; Tổng điểm nề nếp còn lại: 60 - {formatScore(summary.disciplineDeductions)} ={' '}
                <strong className="text-slate-900">{formatScore(summary.disciplineScore)} / 60 điểm.</strong>
              </p>
            </div>

            {/* 2. Academic */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-sm">
              <div>
                <h4 className="font-semibold text-slate-900">2. Điểm Học tập (Sổ đầu bài)</h4>
                <p className="text-xs text-slate-500 pl-4 mt-0.5">
                  Mặc định: 0 điểm (Tuyệt đối không tính điểm học tập cho Cấp Tiểu học).
                </p>
              </div>
              <span className="font-mono font-semibold text-slate-500 tabular-nums">0 điểm</span>
            </div>

            {/* 3. Movement */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <h4 className="font-semibold text-slate-900">
                  3. Điểm Phong trào &amp; Hội thi (Mặc định: 40đ)
                </h4>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatScore(summary.movementScore)} / 40 điểm
                </span>
              </div>

              <div className="pl-4 space-y-1.5 text-sm text-slate-700">
                <div>
                  <span className="text-slate-500">• Điểm trừ vi phạm phong trào: </span>
                  {weeklyMovDed.length === 0 ? (
                    <span className="text-slate-600">Không có (0đ).</span>
                  ) : (
                    <ul className="mt-1 space-y-1 pl-3">
                      {weeklyMovDed.map((item) => (
                        <li key={item.ruleId} className="flex justify-between gap-3">
                          <span>
                            {item.ruleName} (×{item.quantity})
                          </span>
                          <span className="font-mono font-semibold text-red-700 tabular-nums">
                            -{formatScore(Math.abs(item.totalPoints))}đ
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <span className="text-slate-500">• Điểm cộng thành tích hội thi: </span>
                  {summary.movementBonusItems.length === 0 ? (
                    <span className="text-slate-600">Chưa có trong tuần (0đ).</span>
                  ) : (
                    <ul className="mt-1 space-y-1 pl-3">
                      {summary.movementBonusItems.map((item) => (
                        <li key={item.ruleId} className="flex justify-between gap-3">
                          <span>
                            {item.ruleName} (×{item.quantity})
                            {item.notes.length > 0 ? ` — ${item.notes[0]}` : ''}
                          </span>
                          <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                            +{formatScore(item.totalPoints)}đ
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-500 pl-4 font-mono tabular-nums">
                =&gt; Tổng điểm phong trào: 40 - {formatScore(summary.movementDeductions)} +{' '}
                {formatScore(summary.movementBonuses)} ={' '}
                <strong className="text-slate-900">{formatScore(summary.movementScore)} / 40 điểm.</strong>
              </p>
            </div>
          </div>

          {/* Section II: Summary & Classification */}
          <div className="pt-5 border-t border-slate-200 space-y-3.5 text-sm">
            <h3 className="font-display text-sm font-bold text-slate-900 tracking-wide">
              II. TỔNG KẾT &amp; XẾP LOẠI
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-3 px-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <p className="text-xs text-slate-500">Tổng điểm tuần</p>
                <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatScore(summary.finalTotalScore)}{' '}
                  <span className="text-sm font-normal text-slate-500">/ 100 điểm</span>
                </p>
                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                  {formatScore(summary.disciplineScore)} (Nề nếp) + {formatScore(summary.movementScore)} (Phong trào)
                  {summary.fraudPenaltyPoints > 0 ? ' - 20 (Gian lận)' : ''}
                </p>
              </div>
              <div className="sm:text-right flex flex-col sm:items-end justify-center">
                <p className="text-xs text-slate-500">Xếp loại thi đua tuần</p>
                <p className="font-display text-lg font-bold text-slate-900 mt-1">
                  {RANK_LABELS[summary.finalRank]}
                </p>
                {summary.isDemoted && (
                  <p className="text-xs text-amber-700 mt-0.5">
                    Điểm gốc đạt {RANK_LABELS[summary.baseRank]} → Hạ 01 bậc
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2 leading-relaxed">
              <p>
                <strong className="text-slate-900">Xử lý chế tài đặc biệt: </strong>
                {summary.fraudPenaltyPoints === 0 &&
                !summary.isCancelled &&
                !summary.isDemoted &&
                summary.monthlyOnlyDeduction === 0 ? (
                  <span className="text-slate-600">Không có.</span>
                ) : (
                  <span className="text-red-800">
                    {[
                      summary.fraudPenaltyPoints > 0
                        ? `Trừ ngay 20 điểm do gian lận/sửa sổ trực${summary.sanction?.fraudNote ? ` (${summary.sanction.fraudNote})` : ''}`
                        : null,
                      summary.isCancelled
                        ? `Hủy kết quả tuần do lớp trực tuần Cờ đỏ nộp sổ chậm/không tổng kết${summary.transferredToClassName ? `, chuyển điểm cho lớp ${summary.transferredToClassName}` : ''}`
                        : null,
                      summary.isDemoted
                        ? `Hạ 01 bậc thi đua do: ${summary.demotionReasons.join('; ')}`
                        : null,
                      summary.monthlyOnlyDeduction > 0
                        ? `Ghi nhận trừ -${formatScore(summary.monthlyOnlyDeduction)}đ tổng điểm tháng do chưa hoàn thành nhiệm vụ trọng tâm tháng`
                        : null,
                    ]
                      .filter(Boolean)
                      .join('. ') + '.'}
                  </span>
                )}
              </p>

              <p>
                <strong className="text-slate-900">Kiến nghị / Ghi chú: </strong>
                <span className="text-slate-700">{displayedAdvice}</span>
              </p>
            </div>
          </div>
        </article>

        {/* Right: Admin Sanctions & Pedagogical Advice Controls (Section 3.3) */}
        {user.role === 'admin' && (
          <div className="no-print lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Xử lý Chế tài &amp; Hạ bậc thi đua (Mục 3.3)
              </h3>
            </div>

            {/* 1. Fraud Penalty (-20) */}
            <div className="space-y-2 pb-4 border-b border-slate-100">
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={fraudPenalty}
                  onChange={(e) => setFraudPenalty(e.target.checked)}
                  className="mt-1 rounded border-slate-300 text-red-700 focus:ring-red-700"
                />
                <span>
                  <strong className="text-slate-900">Gian lận / tự ý sửa điểm sổ trực (-20đ)</strong>
                  <span className="block text-xs text-slate-500">
                    Trừ trực tiếp 20 điểm vào tổng điểm tuần của Lớp {summary.classInfo.name}.
                  </span>
                </span>
              </label>
              {fraudPenalty && (
                <input
                  type="text"
                  value={fraudNote}
                  onChange={(e) => setFraudNote(e.target.value)}
                  placeholder="Ghi rõ căn cứ phát hiện gian lận..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              )}
            </div>

            {/* 2. Red Flag Team Cancellation & Score Transfer */}
            <div className="space-y-2 pb-4 border-b border-slate-100">
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={redFlagCancelled}
                  onChange={(e) => setRedFlagCancelled(e.target.checked)}
                  className="mt-1 rounded border-slate-300 text-red-700 focus:ring-red-700"
                />
                <span>
                  <strong className="text-slate-900">Hủy kết quả tuần lớp trực Cờ đỏ</strong>
                  <span className="block text-xs text-slate-500">
                    Áp dụng khi lớp trực tuần nộp sổ chậm hoặc không tổng kết, chuyển điểm cho lớp được chấm.
                  </span>
                </span>
              </label>
              {redFlagCancelled && (
                <div className="space-y-2 pl-6">
                  <select
                    value={transferredToClassId}
                    onChange={(e) => setTransferredToClassId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">Chọn lớp được chuyển điểm (nếu có)</option>
                    {classes
                      .filter((c) => c.id !== summary.classInfo.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          Lớp {c.name} — {c.unitTitle}
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    value={transferNote}
                    onChange={(e) => setTransferNote(e.target.value)}
                    placeholder="Ghi chú biên bản chuyển điểm..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </div>

            {/* 3. Demote Rank by 1 Level */}
            <div className="space-y-2.5 pb-4 border-b border-slate-100">
              <p className="text-xs font-semibold text-slate-700">
                Điều kiện hạ 01 bậc thi đua (ví dụ: Tốt → Khá)
              </p>
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={schoolViolence}
                  onChange={(e) => setSchoolViolence(e.target.checked)}
                  className="mt-1 rounded border-slate-300 text-red-700 focus:ring-red-700"
                />
                <span className="text-slate-700">Xảy ra bạo lực học đường (có biên bản)</span>
              </label>
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={noPeriodicMeeting}
                  onChange={(e) => setNoPeriodicMeeting(e.target.checked)}
                  className="mt-1 rounded border-slate-300 text-red-700 focus:ring-red-700"
                />
                <span className="text-slate-700">Không sinh hoạt Sao / Chi đội định kỳ (≥ 1 lần/tháng)</span>
              </label>
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={unpaidFundOver5}
                  onChange={(e) => setUnpaidFundOver5(e.target.checked)}
                  className="mt-1 rounded border-slate-300 text-red-700 focus:ring-red-700"
                />
                <span className="text-slate-700">
                  Trên 05 đội viên không tham gia quỹ tiết kiệm Đội (trừ miễn giảm)
                </span>
              </label>
              {(schoolViolence || noPeriodicMeeting || unpaidFundOver5) && (
                <input
                  type="text"
                  value={demotionNote}
                  onChange={(e) => setDemotionNote(e.target.value)}
                  placeholder="Ghi chú chi tiết căn cứ hạ bậc..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              )}
            </div>

            {/* 4. Editable Pedagogical Advice */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Kiến nghị / Ghi chú sư phạm trong biên bản
              </label>
              <textarea
                rows={4}
                value={pedagogicalAdvice}
                onChange={(e) => setPedagogicalAdvice(e.target.value)}
                placeholder="Nhấn 'Soạn kiến nghị AI' ở trên hoặc tự nhập lời khuyên định hướng cho lớp..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700 leading-relaxed"
              />
            </div>

            {savedNotice && <p className="text-xs text-emerald-700 font-medium">{savedNotice}</p>}

            <button
              type="button"
              onClick={handleSaveSanction}
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Đang lưu...' : 'Lưu chế tài & kiến nghị'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
