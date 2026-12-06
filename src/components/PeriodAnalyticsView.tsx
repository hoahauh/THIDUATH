import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api, type PeriodAggregatedClass } from '../lib/api.ts';
import { classifyScore, formatScore, RANK_SHORT_LABELS } from '../shared/scoring.ts';
import type { EmulationWeek } from '../shared/types.ts';
import { RankText } from './RankText.tsx';

export function PeriodAnalyticsView() {
  const [scope, setScope] = useState<'month' | 'semester'>('semester');
  const [monthNumber, setMonthNumber] = useState<number>(11);
  const [semester, setSemester] = useState<number>(1);
  const [weeks, setWeeks] = useState<EmulationWeek[]>([]);
  const [rows, setRows] = useState<PeriodAggregatedClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .getPeriodAnalytics({ scope, monthNumber, semester })
      .then((res) => {
        if (!active) return;
        setWeeks(res.weeks);
        setRows(res.aggregated);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu thống kê.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope, monthNumber, semester]);

  const handleExportCsv = () => {
    const header = [
      'Hang',
      'Lop',
      'Don vi',
      'GVCN',
      'So tuan',
      'TB Ne nep (/60)',
      'Hoc tap',
      'TB Phong trao (/40)',
      'Tru nhiem vu thang',
      'Diem tong hop',
      'Xep loai',
    ];
    const csvRows = [
      header.join(','),
      ...rows.map((r, idx) => {
        const rank = classifyScore(r.periodScore);
        return [
          idx + 1,
          `"Lớp ${r.classInfo.name}"`,
          `"${r.classInfo.unitTitle}"`,
          `"${r.classInfo.homeroomTeacher}"`,
          r.weeksCount,
          formatScore(r.avgDiscipline),
          0,
          formatScore(r.avgMovement),
          r.monthlyTaskDeduction > 0 ? `-${formatScore(r.monthlyTaskDeduction)}` : '0',
          formatScore(r.periodScore),
          `"${RANK_SHORT_LABELS[rank]}"`,
        ].join(',');
      }),
    ];

    const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      scope === 'month'
        ? `thi-dua-thang-${monthNumber}-phuoc-hiep.csv`
        : `thi-dua-hoc-ky-${semester}-phuoc-hiep.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs text-slate-500">
            Tổng hợp tự động điểm nề nếp, phong trào và trừ nhiệm vụ trọng tâm tháng (-10đ)
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
            Thống kê Thi đua theo Tháng &amp; Học kỳ
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setScope('month')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                scope === 'month' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Theo Tháng
            </button>
            <button
              type="button"
              onClick={() => setScope('semester')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                scope === 'semester' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Theo Học kỳ
            </button>
          </div>

          {scope === 'month' ? (
            <select
              value={monthNumber}
              onChange={(e) => setMonthNumber(Number(e.target.value))}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value={9}>Tháng 9</option>
              <option value={10}>Tháng 10</option>
              <option value={11}>Tháng 11</option>
              <option value={12}>Tháng 12</option>
              <option value={1}>Tháng 1</option>
              <option value={2}>Tháng 2</option>
              <option value={3}>Tháng 3</option>
              <option value={4}>Tháng 4</option>
              <option value={5}>Tháng 5</option>
            </select>
          ) : (
            <select
              value={semester}
              onChange={(e) => setSemester(Number(e.target.value))}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value={1}>Học kỳ I (2026–2027)</option>
              <option value={2}>Học kỳ II (2026–2027)</option>
            </select>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Xuất CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Giai đoạn tổng hợp:{' '}
            <strong className="text-slate-900">
              {scope === 'month' ? `Tháng ${monthNumber}` : `Học kỳ ${semester}`}
            </strong>{' '}
            · Gồm {weeks.length} tuần dữ liệu (
            {weeks.map((w) => `Tuần ${w.weekNumber}`).join(', ') || 'chưa có tuần nào'})
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-6 pr-2 w-14">Hạng</th>
                <th className="py-3 px-3">Lớp / Đơn vị</th>
                {weeks.map((w) => (
                  <th key={w.id} className="py-3 px-2.5 text-right whitespace-nowrap font-mono">
                    T.{w.weekNumber}
                  </th>
                ))}
                <th className="py-3 px-3 text-right whitespace-nowrap">TB Nề nếp</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">TB Phong trào</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Điểm kỳ (/100)</th>
                <th className="py-3 pl-3 pr-6">Xếp loại kỳ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={7 + weeks.length} className="py-4 px-6">
                      <div className="h-4 bg-slate-100 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : weeks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-6 text-center text-sm text-slate-500">
                    Chưa có tuần thi đua nào được khởi tạo cho giai đoạn này.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => {
                  const rank = classifyScore(r.periodScore);
                  return (
                    <tr key={r.classInfo.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 pl-6 pr-2 font-mono font-semibold text-slate-500 tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-semibold text-slate-900">Lớp {r.classInfo.name}</div>
                        <div className="text-xs text-slate-500">
                          {r.classInfo.unitTitle} · {r.classInfo.homeroomTeacher}
                        </div>
                      </td>
                      {weeks.map((w) => {
                        const found = r.weeklyScores.find((ws) => ws.weekNumber === w.weekNumber);
                        return (
                          <td
                            key={w.id}
                            className="py-3.5 px-2.5 text-right font-mono text-xs text-slate-700 tabular-nums"
                          >
                            {found ? formatScore(found.score) : '—'}
                          </td>
                        );
                      })}
                      <td className="py-3.5 px-3 text-right font-mono text-slate-800 tabular-nums">
                        {formatScore(r.avgDiscipline)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-slate-800 tabular-nums">
                        {formatScore(r.avgMovement)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {formatScore(r.periodScore)}
                        {r.monthlyTaskDeduction > 0 && (
                          <span className="block text-xs font-normal text-red-700">
                            -{formatScore(r.monthlyTaskDeduction)}đ NV tháng
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 pr-6">
                        <RankText rank={rank} isDemoted={r.demotionCount > 0} />
                        {r.demotionCount > 0 && (
                          <span className="block text-xs text-amber-700">
                            {r.demotionCount} tuần bị hạ bậc
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
