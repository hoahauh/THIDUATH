import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Copy,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import type {
  EmulationWeek,
  GoogleSheetDatasetType,
  GoogleSheetPreviewResult,
  GoogleSheetSource,
  GoogleSheetSyncMode,
  GoogleSheetSyncResult,
} from '../shared/types.ts';

interface GoogleSheetSyncPanelProps {
  weeks: EmulationWeek[];
  onDataChanged: () => Promise<void>;
}

const DATASET_META: Record<
  GoogleSheetDatasetType,
  {
    label: string;
    shortLabel: string;
    description: string;
    columns: Array<{ header: string; aliases: string; required?: boolean; sample: string }>;
    sampleRows: string[][];
    filename: string;
  }
> = {
  entries: {
    label: 'Sổ trực & Ghi nhận điểm (score_entries)',
    shortLabel: 'Sổ trực / Điểm',
    description:
      'Nhận hàng loạt phiếu chấm nề nếp, phong trào từ Google Sheet hoặc bảng tổng hợp Google Form của Đội Cờ đỏ.',
    columns: [
      { header: 'Tuần', aliases: 'week_number / tuan', sample: '14' },
      { header: 'Lớp', aliases: 'class_name / lop', required: true, sample: '3A' },
      { header: 'Mã tiêu chí', aliases: 'rule_id / tieu_chi', required: true, sample: 'nn_trang_phuc_dong_phuc' },
      { header: 'Ngày', aliases: 'entry_date / ngay', sample: '2026-12-03' },
      { header: 'Buổi', aliases: 'session / buoi (sang/chieu/ca_ngay)', sample: 'sang' },
      { header: 'Số lượng', aliases: 'quantity / so_luong', sample: '2' },
      { header: 'Ghi chú', aliases: 'note / ghi_chu', sample: 'Cờ đỏ ghi nhận đầu giờ' },
    ],
    sampleRows: [
      ['14', '1A', 'nn_chuyen_can_di_muon', '2026-12-03', 'sang', '1', 'Đi muộn 5 phút'],
      ['14', '4A', 'pt_cong_truong_nhat', '2026-12-04', 'ca_ngay', '1', 'Giải Nhất kể chuyện cấp Trường'],
    ],
    filename: 'mau_google_sheet_so_truc.csv',
  },
  classes: {
    label: 'Danh sách Lớp / Chi đội (classes)',
    shortLabel: 'Lớp / Chi đội',
    description: 'Cập nhật danh sách lớp, tên Sao Nhi đồng / Chi đội, giáo viên chủ nhiệm và sĩ số.',
    columns: [
      { header: 'Tên lớp', aliases: 'name / lop', required: true, sample: '1A' },
      { header: 'Khối', aliases: 'grade / khoi (1-5)', sample: '1' },
      { header: 'Loại đơn vị', aliases: 'unit_type (sao_nhi_dong / chi_doi)', sample: 'sao_nhi_dong' },
      { header: 'Tên Sao / Chi đội', aliases: 'unit_title', sample: 'Sao Chăm Ngoan' },
      { header: 'GVCN', aliases: 'homeroom_teacher', sample: 'Cô Nguyễn Thị Lan' },
      { header: 'Sĩ số', aliases: 'student_count / si_so', sample: '31' },
    ],
    sampleRows: [
      ['1A', '1', 'sao_nhi_dong', 'Sao Chăm Ngoan', 'Cô Nguyễn Thị Lan', '31'],
      ['4A', '4', 'chi_doi', 'Chi đội Kim Đồng', 'Cô Huỳnh Thị Mỹ Duyên', '34'],
    ],
    filename: 'mau_google_sheet_lop_hoc.csv',
  },
  rules: {
    label: 'Thang điểm Tiêu chí (scoring_rules)',
    shortLabel: 'Thang điểm',
    description: 'Đồng bộ danh mục tiêu chí trừ điểm Nề nếp (60đ) và cộng/trừ Phong trào (40đ).',
    columns: [
      { header: 'Mã tiêu chí', aliases: 'id / rule_id', required: true, sample: 'nn_trang_phuc_dong_phuc' },
      { header: 'Phần', aliases: 'section (discipline / movement)', sample: 'discipline' },
      { header: 'Nhóm', aliases: 'category_label / nhom', sample: 'Trang phục' },
      { header: 'Tên tiêu chí', aliases: 'name', required: true, sample: 'Sai đồng phục / thiếu khăn quàng đỏ' },
      { header: 'Điểm', aliases: 'points', required: true, sample: '-1.25' },
      { header: 'Phụ trừ lớp', aliases: 'extra_class_points', sample: '0' },
      { header: 'Đơn vị', aliases: 'unit', sample: 'HS/buổi' },
      { header: 'Ghi chú', aliases: 'note', sample: 'Không trừ nếu mặc áo khoác trong lớp' },
      { header: 'Bật', aliases: 'is_active (1/0)', sample: '1' },
    ],
    sampleRows: [
      [
        'nn_trang_phuc_dong_phuc',
        'discipline',
        'Trang phục',
        'Sai đồng phục / thiếu khăn quàng đỏ',
        '-1.25',
        '0',
        'HS/buổi',
        'Không trừ điểm nếu học sinh mặc áo khoác trong lớp mùa hè.',
        '1',
      ],
      [
        'pt_cong_truong_nhat',
        'movement',
        'Thành tích trường',
        'Giải Nhất hội thi cấp Trường',
        '5',
        '0',
        'lần',
        'Cộng trực tiếp điểm phong trào',
        '1',
      ],
    ],
    filename: 'mau_google_sheet_tieu_chi.csv',
  },
  weeks: {
    label: 'Danh sách Tuần thi đua (emulation_weeks)',
    shortLabel: 'Tuần thi đua',
    description: 'Tạo hoặc cập nhật khung thời gian các tuần thi đua theo tháng và học kỳ.',
    columns: [
      { header: 'Tuần', aliases: 'week_number', required: true, sample: '15' },
      { header: 'Tháng', aliases: 'month_number', sample: '12' },
      { header: 'Học kỳ', aliases: 'semester (1/2)', sample: '1' },
      { header: 'Năm học', aliases: 'school_year', sample: '2026–2027' },
      { header: 'Từ ngày', aliases: 'start_date (YYYY-MM-DD hoặc DD/MM/YYYY)', required: true, sample: '2026-12-07' },
      { header: 'Đến ngày', aliases: 'end_date', required: true, sample: '2026-12-11' },
      { header: 'Trạng thái', aliases: 'status (open / approved)', sample: 'open' },
    ],
    sampleRows: [
      ['15', '12', '1', '2026–2027', '2026-12-07', '2026-12-11', 'open'],
      ['16', '12', '1', '2026–2027', '2026-12-14', '2026-12-18', 'open'],
    ],
    filename: 'mau_google_sheet_tuan_thi_dua.csv',
  },
};

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function GoogleSheetSyncPanel({ weeks, onDataChanged }: GoogleSheetSyncPanelProps) {
  const [sources, setSources] = useState<GoogleSheetSource[]>([]);
  const [loadingSources, setLoadingSources] = useState(true);

  const [datasetType, setDatasetType] = useState<GoogleSheetDatasetType>('entries');
  const [sheetUrl, setSheetUrl] = useState('');
  const [sheetTabName, setSheetTabName] = useState('');
  const [syncMode, setSyncMode] = useState<GoogleSheetSyncMode>('upsert');
  const [defaultWeekId, setDefaultWeekId] = useState<number>(weeks[0]?.id || 0);
  const [sourceName, setSourceName] = useState('');
  const [activeSourceId, setActiveSourceId] = useState<number | null>(null);

  const [previewing, setPreviewing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savingSource, setSavingSource] = useState(false);
  const [copiedHeaders, setCopiedHeaders] = useState(false);

  const [preview, setPreview] = useState<GoogleSheetPreviewResult | null>(null);
  const [syncResult, setSyncResult] = useState<GoogleSheetSyncResult | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!defaultWeekId && weeks.length > 0) {
      setDefaultWeekId(weeks[0].id);
    }
  }, [weeks, defaultWeekId]);

  const loadSources = async () => {
    setLoadingSources(true);
    try {
      const res = await api.getGoogleSheetSources();
      setSources(res.sources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách nguồn Google Sheet.');
    } finally {
      setLoadingSources(false);
    }
  };

  useEffect(() => {
    void loadSources();
  }, []);

  const meta = useMemo(() => DATASET_META[datasetType], [datasetType]);

  const handleSelectDataset = (nextType: GoogleSheetDatasetType) => {
    setDatasetType(nextType);
    setPreview(null);
    setSyncResult(null);
    setError('');
    setNotice('');
  };

  const handleLoadSource = (src: GoogleSheetSource) => {
    setActiveSourceId(src.id);
    setSourceName(src.name);
    setDatasetType(src.datasetType);
    setSheetUrl(src.sheetUrl);
    setSheetTabName(src.sheetTabName);
    setSyncMode(src.syncMode);
    setPreview(null);
    setSyncResult(null);
    setError('');
    setNotice(`Đã nạp cấu hình "${src.name}". Bấm "Kiểm tra & Xem trước" hoặc "Nhận vào Database".`);
  };

  const handlePreview = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setNotice('');
    setSyncResult(null);
    setPreviewing(true);
    try {
      const res = await api.previewGoogleSheet({
        sheetUrl,
        datasetType,
        sheetTabName,
        defaultWeekId: datasetType === 'entries' && defaultWeekId ? defaultWeekId : null,
      });
      setPreview(res);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Không thể đọc dữ liệu từ Google Sheet.');
    } finally {
      setPreviewing(false);
    }
  };

  const handleSync = async (overrideSource?: GoogleSheetSource) => {
    const targetUrl = overrideSource ? overrideSource.sheetUrl : sheetUrl;
    const targetType = overrideSource ? overrideSource.datasetType : datasetType;
    const targetTab = overrideSource ? overrideSource.sheetTabName : sheetTabName;
    const targetMode = overrideSource ? overrideSource.syncMode : syncMode;
    const targetSourceId = overrideSource ? overrideSource.id : activeSourceId;

    if (!targetUrl.trim()) {
      setError('Vui lòng nhập đường dẫn Google Sheet trước khi đồng bộ.');
      return;
    }

    setError('');
    setNotice('');
    setSyncResult(null);
    setSyncing(true);
    try {
      const res = await api.syncGoogleSheet({
        sheetUrl: targetUrl,
        datasetType: targetType,
        sheetTabName: targetTab,
        syncMode: targetMode,
        defaultWeekId: targetType === 'entries' && defaultWeekId ? defaultWeekId : null,
        sourceId: targetSourceId,
      });
      setSyncResult(res);
      setNotice(`Đồng bộ thành công: ${res.summary}`);
      await Promise.all([onDataChanged(), loadSources()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đồng bộ Google Sheet thất bại.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveSource = async () => {
    const name = sourceName.trim() || `Google Sheet · ${meta.shortLabel}`;
    if (!sheetUrl.trim()) {
      setError('Vui lòng nhập đường dẫn Google Sheet để lưu cấu hình.');
      return;
    }
    setError('');
    setNotice('');
    setSavingSource(true);
    try {
      const res = await api.createGoogleSheetSource({
        name,
        sheetUrl: sheetUrl.trim(),
        datasetType,
        sheetTabName: sheetTabName.trim(),
        syncMode,
      });
      setActiveSourceId(res.source.id);
      setSourceName(res.source.name);
      setNotice(`Đã lưu cấu hình nguồn "${res.source.name}" vào hệ thống.`);
      await loadSources();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cấu hình Google Sheet.');
    } finally {
      setSavingSource(false);
    }
  };

  const handleDeleteSource = async (id: number) => {
    setError('');
    setNotice('');
    try {
      await api.deleteGoogleSheetSource(id);
      if (activeSourceId === id) setActiveSourceId(null);
      await loadSources();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa cấu hình nguồn.');
    }
  };

  const handleCopyHeaders = async () => {
    const tsv = meta.columns.map((c) => c.header).join('\t');
    try {
      await navigator.clipboard.writeText(tsv);
      setCopiedHeaders(true);
      setTimeout(() => setCopiedHeaders(false), 2000);
    } catch {
      setError('Trình duyệt không cho phép sao chép tự động. Vui lòng tải file CSV mẫu.');
    }
  };

  const handleDownloadTemplate = () => {
    const headerLine = meta.columns.map((c) => escapeCsvCell(c.header)).join(',');
    const bodyLines = meta.sampleRows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
    const csvContent = '\uFEFF' + [headerLine, ...bodyLines].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = meta.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const previewColumns = useMemo(() => {
    if (!preview || preview.previewRows.length === 0) return [];
    return Object.keys(preview.previewRows[0]);
  }, [preview]);

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm rounded-lg px-4 py-3 flex items-start gap-2.5">
          <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Saved Google Sheet Sources */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-red-700" />
              <h2 className="font-display text-sm font-bold text-slate-900">
                Nguồn Google Sheet đã lưu ({sources.length})
              </h2>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {loadingSources ? (
              <div className="p-5 text-xs text-slate-500">Đang tải danh sách nguồn dữ liệu...</div>
            ) : sources.length === 0 ? (
              <div className="p-5 text-xs text-slate-500 leading-relaxed">
                Chưa có nguồn Google Sheet nào được lưu. Bạn có thể dán link Google Sheet ở khung bên phải rồi bấm{' '}
                <strong>Lưu nguồn định kỳ</strong> để các tuần sau chỉ cần bấm 1 nút là đồng bộ.
              </div>
            ) : (
              sources.map((src) => (
                <div
                  key={src.id}
                  className={`p-4 space-y-2.5 transition-colors ${
                    activeSourceId === src.id ? 'bg-red-50/40' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{src.name}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {DATASET_META[src.datasetType]?.shortLabel || src.datasetType}
                        {src.sheetTabName ? ` · Tab: ${src.sheetTabName}` : ''} ·{' '}
                        {src.syncMode === 'replace' ? 'Ghi đè' : 'Bổ sung/Cập nhật'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSource(src.id)}
                      title="Xóa nguồn đã lưu"
                      className="p-1.5 text-slate-400 hover:text-red-700 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {src.lastSyncedAt && (
                    <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-100 rounded px-2 py-1">
                      Lần cuối: {src.lastSyncedAt} · {src.lastSyncSummary}
                    </p>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadSource(src)}
                      className="flex-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      Nạp cấu hình
                    </button>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => void handleSync(src)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                      <span>Đồng bộ</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Configuration, Preview & Sync */}
        <div className="lg:col-span-8 space-y-6">
          <form onSubmit={handlePreview} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Kết nối &amp; Nhận Database Online từ Google Sheet
                  </h2>
                  <p className="text-xs text-slate-500">
                    Hỗ trợ link Google Sheet công khai (Xem), link Xuất bản CSV hoặc Google Apps Script JSON.
                  </p>
                </div>
              </div>
            </div>

            {/* Dataset Type Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                1. Chọn bảng dữ liệu muốn nhận vào hệ thống
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(DATASET_META) as GoogleSheetDatasetType[]).map((key) => {
                  const active = datasetType === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleSelectDataset(key)}
                      className={`px-3 py-2.5 text-left rounded-lg border transition-colors ${
                        active
                          ? 'bg-red-50 border-red-700 text-red-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-xs font-bold">{DATASET_META[key].shortLabel}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 font-mono">{key}</p>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500 mt-2">{meta.description}</p>
            </div>

            {/* Sheet URL & Tab Name */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-8">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  2. Link Google Sheet (hoặc Spreadsheet ID / Apps Script URL)
                </label>
                <input
                  type="text"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  required
                  placeholder="https://docs.google.com/spreadsheets/d/1AbC.../edit#gid=0"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên Tab (tùy chọn)
                </label>
                <input
                  type="text"
                  value={sheetTabName}
                  onChange={(e) => setSheetTabName(e.target.value)}
                  placeholder="VD: SoTruc hoặc Lop"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Sync Mode & Default Week */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className={datasetType === 'entries' ? 'sm:col-span-6' : 'sm:col-span-6'}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  3. Chế độ nhận dữ liệu
                </label>
                <select
                  value={syncMode}
                  onChange={(e) => setSyncMode(e.target.value as GoogleSheetSyncMode)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="upsert">
                    {datasetType === 'entries'
                      ? 'Thêm bổ sung (tự bỏ qua dòng trùng)'
                      : 'Cập nhật & Thêm mới (giữ nguyên dữ liệu lịch sử)'}
                  </option>
                  <option value="replace">
                    {datasetType === 'entries'
                      ? 'Ghi đè toàn bộ sổ trực của các tuần có trong Sheet'
                      : datasetType === 'rules'
                        ? 'Đồng bộ đầy đủ (tạm ngưng tiêu chí cũ không có trong Sheet)'
                        : 'Cập nhật & Ghi đè bản ghi trùng khóa'}
                  </option>
                </select>
              </div>

              {datasetType === 'entries' ? (
                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tuần mặc định (nếu Sheet không có cột Tuần)
                  </label>
                  <select
                    value={defaultWeekId}
                    onChange={(e) => setDefaultWeekId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value={0}>-- Tự đọc theo cột Tuần trong Sheet --</option>
                    {weeks.map((w) => (
                      <option key={w.id} value={w.id}>
                        Tuần {w.weekNumber} (Tháng {w.monthNumber} · {w.startDate} → {w.endDate})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên cấu hình để lưu dùng lại (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={sourceName}
                    onChange={(e) => setSourceName(e.target.value)}
                    placeholder={`VD: Bảng ${meta.shortLabel} năm học 2026-2027`}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </div>

            {datasetType === 'entries' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên cấu hình để lưu dùng lại (tùy chọn)
                </label>
                <input
                  type="text"
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  placeholder="VD: Sổ trực Cờ đỏ Google Form 2026-2027"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={previewing || syncing}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
              >
                <Eye className="w-4 h-4 text-slate-600" />
                <span>{previewing ? 'Đang tải dữ liệu...' : 'Kiểm tra & Xem trước'}</span>
              </button>

              <button
                type="button"
                disabled={syncing || previewing}
                onClick={() => void handleSync()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'Đang ghi vào Database...' : 'Nhận vào Database'}</span>
              </button>

              <button
                type="button"
                disabled={savingSource}
                onClick={() => void handleSaveSource()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 ml-auto"
              >
                <BookmarkPlus className="w-4 h-4" />
                <span>{savingSource ? 'Đang lưu...' : 'Lưu nguồn định kỳ'}</span>
              </button>
            </div>
          </form>

          {/* Sync Result Summary */}
          {syncResult && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-2">
              <p className="text-sm font-bold text-emerald-900">Kết quả đồng bộ Database</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="bg-white rounded-lg border border-emerald-200 p-3">
                  <p className="text-[11px] text-slate-500">Thêm mới</p>
                  <p className="text-lg font-bold text-emerald-700 tabular-nums">{syncResult.inserted}</p>
                </div>
                <div className="bg-white rounded-lg border border-emerald-200 p-3">
                  <p className="text-[11px] text-slate-500">Cập nhật</p>
                  <p className="text-lg font-bold text-slate-800 tabular-nums">{syncResult.updated}</p>
                </div>
                <div className="bg-white rounded-lg border border-emerald-200 p-3">
                  <p className="text-[11px] text-slate-500">Bỏ qua trùng</p>
                  <p className="text-lg font-bold text-slate-600 tabular-nums">{syncResult.skipped}</p>
                </div>
                <div className="bg-white rounded-lg border border-emerald-200 p-3">
                  <p className="text-[11px] text-slate-500">Cảnh báo dòng</p>
                  <p className="text-lg font-bold text-amber-700 tabular-nums">{syncResult.issues.length}</p>
                </div>
              </div>
            </div>
          )}

          {/* Live Preview Panel */}
          {preview && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Xem trước dữ liệu từ Google Sheet
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tổng số dòng: <strong>{preview.totalRows}</strong> · Hợp lệ:{' '}
                    <strong className="text-emerald-700">{preview.validCount}</strong> · Lỗi/Cảnh báo:{' '}
                    <strong className={preview.issues.length ? 'text-amber-700' : 'text-slate-600'}>
                      {preview.issues.length}
                    </strong>
                  </p>
                </div>
                {preview.validCount > 0 && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleSync()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Xác nhận nhập {preview.validCount} dòng hợp lệ</span>
                  </button>
                )}
              </div>

              {preview.issues.length > 0 && (
                <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 space-y-1">
                  <p className="text-xs font-semibold text-amber-900">
                    Các dòng chưa khớp được bỏ qua ({preview.issues.length}):
                  </p>
                  <ul className="text-xs text-amber-800 list-disc pl-5 space-y-0.5 max-h-32 overflow-y-auto">
                    {preview.issues.slice(0, 20).map((issue, idx) => (
                      <li key={`${issue.rowNumber}-${idx}`}>
                        Dòng {issue.rowNumber}: {issue.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {preview.previewRows.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        {previewColumns.map((col) => (
                          <th key={col} className="py-2.5 px-3 whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.previewRows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/60">
                          {previewColumns.map((col) => (
                            <td key={col} className="py-2 px-3 text-slate-800 whitespace-nowrap max-w-[240px] truncate">
                              {String(row[col] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5 text-xs text-slate-500">Không có bản ghi hợp lệ để hiển thị xem trước.</div>
              )}
            </div>
          )}

          {/* Column Schema & Template Download Helper */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Cấu trúc cột chuẩn cho Google Sheet ({meta.shortLabel})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hỗ trợ cả tên cột tiếng Việt hoặc tiếng Anh. Nhớ bật Chia sẻ Google Sheet ở chế độ{' '}
                  <strong>Bất kỳ ai có đường liên kết đều có thể xem</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyHeaders()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  {copiedHeaders ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedHeaders ? 'Đã chép tiêu đề' : 'Chép tiêu đề (dán ô A1)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải file CSV mẫu</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2 px-3">Tên cột (Dòng 1)</th>
                    <th className="py-2 px-3">Tên thay thế chấp nhận</th>
                    <th className="py-2 px-3">Ví dụ dữ liệu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {meta.columns.map((col) => (
                    <tr key={col.header}>
                      <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {col.header}{' '}
                        {col.required && <span className="text-red-600 font-normal">*</span>}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600">{col.aliases}</td>
                      <td className="py-2 px-3 text-slate-700">{col.sample}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
