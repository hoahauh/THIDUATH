import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, Sparkles, Trash2 } from 'lucide-react';
import { api, type ParsedDutyNoteResult } from '../lib/api.ts';
import { calculateEntryPoints, formatScore, SESSION_LABELS } from '../shared/scoring.ts';
import type { EmulationWeek, SchoolClass, ScoreEntry, ScoringRule, UserPublic } from '../shared/types.ts';

interface DailyLedgerViewProps {
  user: UserPublic;
  week: EmulationWeek | null;
  classes: SchoolClass[];
  rules: ScoringRule[];
  entries: ScoreEntry[];
  initialClassId: number | null;
  onDataChanged: () => Promise<void>;
}

export function DailyLedgerView({
  user,
  week,
  classes,
  rules,
  entries,
  initialClassId,
  onDataChanged,
}: DailyLedgerViewProps) {
  const allowedClasses = useMemo(() => {
    if (user.role === 'admin') return classes;
    if (user.role === 'red_flag') {
      return classes.filter((c) => user.assignedClassIds.includes(c.id));
    }
    return classes.filter((c) => user.assignedClassIds.includes(c.id));
  }, [classes, user]);

  const canWrite =
    (user.role === 'admin' || user.role === 'red_flag') &&
    (week?.status === 'open' || user.role === 'admin') &&
    allowedClasses.length > 0;

  const [sectionTab, setSectionTab] = useState<'discipline' | 'movement'>('discipline');
  const [selectedClassId, setSelectedClassId] = useState<number>(
    initialClassId && allowedClasses.some((c) => c.id === initialClassId)
      ? initialClassId
      : allowedClasses[0]?.id || classes[0]?.id || 0,
  );
  const [entryDate, setEntryDate] = useState<string>(week?.endDate || '2026-12-04');
  const [session, setSession] = useState<'sang' | 'chieu' | 'ca_ngay'>('sang');
  const [quantity, setQuantity] = useState<number>(1);
  const [note, setNote] = useState<string>('');
  const [filterClassId, setFilterClassId] = useState<number>(0);

  const activeRules = useMemo(
    () => rules.filter((r) => r.isActive && r.section === sectionTab),
    [rules, sectionTab],
  );
  const [ruleId, setRuleId] = useState<string>(activeRules[0]?.id || '');

  const currentRule = useMemo(
    () => activeRules.find((r) => r.id === ruleId) || activeRules[0] || null,
    [activeRules, ruleId],
  );

  const [submitting, setSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Quick AI Duty Note Parser inside ledger
  const [showAiParser, setShowAiParser] = useState(false);
  const [rawDutyText, setRawDutyText] = useState('');
  const [parsingAi, setParsingAi] = useState(false);
  const [parsedResult, setParsedResult] = useState<ParsedDutyNoteResult | null>(null);
  const [savingParsed, setSavingParsed] = useState(false);

  const previewDelta = currentRule
    ? calculateEntryPoints({
        quantity,
        rulePoints: currentRule.points,
        ruleExtraClassPoints: currentRule.extraClassPoints,
      })
    : 0;

  const visibleEntries = useMemo(() => {
    return entries.filter((e) => {
      if (filterClassId && e.classId !== filterClassId) return false;
      return true;
    });
  }, [entries, filterClassId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!week || !currentRule || !selectedClassId) return;
    setErrorMsg('');
    setFeedbackMsg('');
    setSubmitting(true);
    try {
      await api.createEntry({
        weekId: week.id,
        classId: selectedClassId,
        ruleId: currentRule.id,
        entryDate,
        session,
        quantity,
        note,
      });
      setNote('');
      setQuantity(1);
      setFeedbackMsg('Đã ghi nhận thành công vào sổ thi đua và cập nhật bảng điểm.');
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu bản ghi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (entryId: number) => {
    setErrorMsg('');
    try {
      await api.deleteEntry(entryId);
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể xóa bản ghi.');
    }
  };

  const handleParseWithAi = async () => {
    if (!rawDutyText.trim()) return;
    setErrorMsg('');
    setParsingAi(true);
    setParsedResult(null);
    try {
      const res = await api.parseDutyNote({ rawText: rawDutyText });
      setParsedResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể phân tích ghi chép sổ trực.');
    } finally {
      setParsingAi(false);
    }
  };

  const handleCommitParsed = async () => {
    if (!week || !parsedResult || !selectedClassId) return;
    setSavingParsed(true);
    setErrorMsg('');
    try {
      for (const item of parsedResult.items) {
        await api.createEntry({
          weekId: week.id,
          classId: selectedClassId,
          ruleId: item.ruleId,
          entryDate,
          session: item.session,
          quantity: item.quantity,
          note: item.note || item.reason,
        });
      }
      setParsedResult(null);
      setRawDutyText('');
      setShowAiParser(false);
      setFeedbackMsg(`Đã nhập tự động ${parsedResult.items.length} mục từ ghi chép sổ trực.`);
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu các mục đã bóc tách.');
    } finally {
      setSavingParsed(false);
    }
  };

  const rulesById = useMemo(() => new Map(rules.map((r) => [r.id, r])), [rules]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs text-slate-500">
            {user.role === 'red_flag'
              ? `Phạm vi phân công Đội Cờ đỏ: ${allowedClasses.map((c) => `Lớp ${c.name}`).join(', ')}`
              : 'Ghi nhận vi phạm nề nếp hàng ngày (60đ) và phong trào hội thi (40đ)'}
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
            Sổ trực Cờ đỏ &amp; Nhật ký điểm — Tuần {week?.weekNumber}
          </h1>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => setShowAiParser((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4 text-red-700" />
            <span>{showAiParser ? 'Đóng bóc tách nhanh' : 'Bóc tách ghi chép bằng AI'}</span>
          </button>
        )}
      </div>

      {/* Optional AI Quick Duty Note Parser */}
      {showAiParser && canWrite && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Bóc tách ghi chép sổ trực Cờ đỏ (Tự động đối chiếu Quy định 3.2)
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Dán ghi chép nhanh bằng tiếng Việt cho lớp đang chọn (Lớp{' '}
              <strong>{classes.find((c) => c.id === selectedClassId)?.name}</strong>). Trợ lý AI sẽ tự động nhận diện mã lỗi, số lượng và loại trừ các trường hợp ngoại lệ (áo khoác mùa hè trong lớp, thể dục dưới 2 HS).
            </p>
          </div>
          <textarea
            rows={3}
            value={rawDutyText}
            onChange={(e) => setRawDutyText(e.target.value)}
            placeholder="Ví dụ: Sáng thứ 4 lớp 4A có 2 bạn thiếu khăn quàng đỏ, 1 bạn mặc áo khoác trong lớp, 1 bạn đi học muộn, chiều quên tắt quạt khi ra về và đạt giải Nhì văn nghệ cấp Trường."
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Áp dụng cho: <strong>Lớp {classes.find((c) => c.id === selectedClassId)?.name}</strong> · Ngày{' '}
              <span className="font-mono">{entryDate}</span>
            </span>
            <button
              type="button"
              onClick={handleParseWithAi}
              disabled={parsingAi || !rawDutyText.trim()}
              className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
            >
              {parsingAi ? 'Đang phân tích...' : 'Phân tích sổ trực'}
            </button>
          </div>

          {parsedResult && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              {parsedResult.skippedExceptions.length > 0 && (
                <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
                  <strong>Ngoại lệ không trừ điểm theo Quy định 3.2:</strong>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5">
                    {parsedResult.skippedExceptions.map((ex, i) => (
                      <li key={i}>{ex}</li>
                    ))}
                  </ul>
                </div>
              )}

              {parsedResult.items.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    Đề xuất ghi nhận ({parsedResult.items.length} mục):
                  </p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {parsedResult.items.map((item, idx) => {
                      const r = rulesById.get(item.ruleId);
                      const pts = r
                        ? calculateEntryPoints({
                            quantity: item.quantity,
                            rulePoints: r.points,
                            ruleExtraClassPoints: r.extraClassPoints,
                          })
                        : 0;
                      return (
                        <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {r?.name || item.ruleId} (×{item.quantity})
                            </p>
                            <p className="text-slate-500">
                              {SESSION_LABELS[item.session]} · {item.note || item.reason}
                            </p>
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                              pts < 0 ? 'text-red-700' : 'text-emerald-700'
                            }`}
                          >
                            {pts > 0 ? `+${formatScore(pts)}đ` : `${formatScore(pts)}đ`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleCommitParsed}
                      disabled={savingParsed}
                      className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60"
                    >
                      {savingParsed ? 'Đang lưu...' : 'Xác nhận lưu tất cả vào sổ'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-600">
                  Không phát hiện mục vi phạm hoặc điểm cộng nào cần ghi nhận từ đoạn ghi chép này.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {feedbackMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm rounded-lg px-4 py-3 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Entry Recording Form */}
        {canWrite && (
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Phiếu ghi nhận điểm thi đua
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hệ thống tự động quy đổi điểm theo thang 100 Tiểu học (Học tập = 0đ).
              </p>
            </div>

            {/* Section Segmented Toggle */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setSectionTab('discipline');
                  const first = rules.find((r) => r.isActive && r.section === 'discipline');
                  if (first) setRuleId(first.id);
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  sectionTab === 'discipline'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Nề nếp Cờ đỏ (60đ)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSectionTab('movement');
                  const first = rules.find((r) => r.isActive && r.section === 'movement');
                  if (first) setRuleId(first.id);
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  sectionTab === 'movement'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Phong trào &amp; Hội thi (40đ)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Lớp / Sao Nhi đồng</label>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                >
                  {allowedClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      Lớp {c.name} — {c.unitTitle}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Ngày ghi nhận</label>
                <input
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tiêu chí chấm điểm ({sectionTab === 'discipline' ? 'Trừ điểm nề nếp' : 'Điểm trừ / Thành tích phong trào'})
              </label>
              <select
                value={currentRule?.id || ''}
                onChange={(e) => setRuleId(e.target.value)}
                required
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
              >
                {activeRules.map((r) => (
                  <option key={r.id} value={r.id}>
                    [{r.categoryLabel}] {r.name} ({r.points > 0 ? `+${r.points}` : r.points}đ/{r.unit})
                  </option>
                ))}
              </select>
              {currentRule?.note && (
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  Quy định: {currentRule.note}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Số lượng ({currentRule?.unit || 'lần'})
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                  required
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Buổi trực</label>
                <select
                  value={session}
                  onChange={(e) => setSession(e.target.value as 'sang' | 'chieu' | 'ca_ngay')}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                >
                  <option value="sang">Buổi sáng</option>
                  <option value="chieu">Buổi chiều</option>
                  <option value="ca_ngay">Cả ngày / Hội thi</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Ghi chú cụ thể (họ tên HS, vị trí, tên hội thi...)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={350}
                placeholder="Ví dụ: Tổ 2 thiếu 01 khăn quàng đỏ đầu giờ sáng"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
              />
            </div>

            {/* Live Impact Calculation Preview */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-sm">
              <span className="text-slate-600">Tác động điểm dự kiến</span>
              <span
                className={`font-mono text-base font-bold tabular-nums ${
                  previewDelta < 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {previewDelta > 0 ? `+${formatScore(previewDelta)} điểm` : `${formatScore(previewDelta)} điểm`}
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Đang lưu vào sổ trực...' : 'Ghi nhận vào sổ thi đua'}
            </button>
          </form>
        )}

        {/* Right: Chronological Entries Table */}
        <div
          className={`${
            canWrite ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-xl overflow-hidden`}
        >
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Nhật ký ghi nhận trong tuần ({visibleEntries.length})
              </h2>
              {week?.status === 'approved' && user.role === 'red_flag' && (
                <p className="text-xs text-amber-700 mt-0.5">
                  Tuần {week.weekNumber} đã chốt duyệt — chỉ xem lịch sử ghi nhận.
                </p>
              )}
            </div>

            {user.role !== 'homeroom_teacher' && (
              <select
                value={filterClassId}
                onChange={(e) => setFilterClassId(Number(e.target.value))}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value={0}>Tất cả các lớp</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    Lớp {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-2">Ngày / Buổi</th>
                  <th className="py-3 px-2">Lớp</th>
                  <th className="py-3 px-2">Nội dung vi phạm / thành tích</th>
                  <th className="py-3 px-2 text-right">Điểm</th>
                  {canWrite && <th className="py-3 pl-2 pr-5 text-right w-12">Xóa</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleEntries.length === 0 ? (
                  <tr>
                    <td colSpan={canWrite ? 5 : 4} className="py-10 px-6 text-center text-sm text-slate-500">
                      Chưa có lượt ghi nhận nào trong tuần này cho bộ lọc đang chọn.
                    </td>
                  </tr>
                ) : (
                  visibleEntries.map((entry) => {
                    const delta = calculateEntryPoints(entry);
                    const canDeleteRow =
                      user.role === 'admin' ||
                      (user.role === 'red_flag' &&
                        week?.status === 'open' &&
                        user.assignedClassIds.includes(entry.classId));
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pl-5 pr-2 whitespace-nowrap">
                          <span className="font-mono text-xs text-slate-900 tabular-nums">
                            {entry.entryDate}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {SESSION_LABELS[entry.session]}
                          </span>
                        </td>
                        <td className="py-3 px-2 font-semibold text-slate-900 whitespace-nowrap">
                          {entry.className}
                        </td>
                        <td className="py-3 px-2">
                          <div className="text-slate-900 font-medium leading-snug">
                            {entry.ruleName}{' '}
                            <span className="font-mono text-xs text-slate-500">×{entry.quantity}</span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {entry.ruleCategoryLabel} · {entry.note || 'Không có ghi chú'} ·{' '}
                            <span>Bởi {entry.createdByName}</span>
                          </div>
                        </td>
                        <td
                          className={`py-3 px-2 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                            delta < 0 ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {delta > 0 ? `+${formatScore(delta)}đ` : `${formatScore(delta)}đ`}
                        </td>
                        {canWrite && (
                          <td className="py-3 pl-2 pr-5 text-right">
                            {canDeleteRow ? (
                              <button
                                type="button"
                                onClick={() => handleDelete(entry.id)}
                                aria-label="Xóa bản ghi"
                                className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ) : (
                              <span className="text-xs text-slate-300">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
