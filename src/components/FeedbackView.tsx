import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, MessageSquare, Send } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { EmulationWeek, SchoolClass, TeacherFeedback, UserPublic } from '../shared/types.ts';

interface FeedbackViewProps {
  user: UserPublic;
  week: EmulationWeek | null;
  classes: SchoolClass[];
  feedbackList: TeacherFeedback[];
  onDataChanged: () => Promise<void>;
}

export function FeedbackView({
  user,
  week,
  classes,
  feedbackList,
  onDataChanged,
}: FeedbackViewProps) {
  const defaultClassId =
    user.role === 'homeroom_teacher'
      ? user.assignedClassIds[0] || classes[0]?.id || 0
      : classes[0]?.id || 0;

  const [classId, setClassId] = useState<number>(defaultClassId);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'resolved'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [replyingId, setReplyingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const filtered = useMemo(() => {
    return feedbackList.filter((f) => {
      if (statusFilter === 'pending') return f.status === 'pending';
      if (statusFilter === 'resolved') return f.status !== 'pending';
      return true;
    });
  }, [feedbackList, statusFilter]);

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!week) return;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await api.createFeedback({
        weekId: week.id,
        classId,
        subject,
        message,
      });
      setSubject('');
      setMessage('');
      setNotice('Đã gửi kiến nghị thành công tới Tổng phụ trách Đội.');
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi kiến nghị.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (id: number) => {
    const reply = (replyDrafts[id] || '').trim();
    if (!reply) return;
    setReplyingId(id);
    setError('');
    try {
      await api.replyFeedback(id, { adminReply: reply, status: 'resolved' });
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi phản hồi.');
    } finally {
      setReplyingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs text-slate-500">
            Kênh trao đổi chính thức giữa Giáo viên chủ nhiệm và Tổng phụ trách Đội · Tuần {week?.weekNumber}
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
            Kiến nghị &amp; Phản hồi Thi đua
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Tất cả ({feedbackList.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('pending')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === 'pending' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Chờ xử lý ({feedbackList.filter((f) => f.status === 'pending').length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('resolved')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === 'resolved' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Đã giải quyết
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm rounded-lg px-4 py-3">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Submit Form (GVCN or Admin/Red Flag can submit observation) */}
        <form
          onSubmit={handleSubmitFeedback}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Gửi kiến nghị / đề nghị đối soát điểm
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Trường hợp cần đối chiếu lỗi nề nếp (ví dụ ngoại lệ áo khoác trong lớp mùa hè, giấy phép vắng mặt...), vui lòng nêu rõ ngày và buổi trực.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Lớp kiến nghị</label>
            <select
              value={classId}
              onChange={(e) => setClassId(Number(e.target.value))}
              disabled={user.role === 'homeroom_teacher'}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-50"
            >
              {(user.role === 'homeroom_teacher'
                ? classes.filter((c) => user.assignedClassIds.includes(c.id))
                : classes
              ).map((c) => (
                <option key={c.id} value={c.id}>
                  Lớp {c.name} — {c.homeroomTeacher}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Tiêu đề kiến nghị</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              maxLength={150}
              placeholder="Ví dụ: Đề nghị đối soát lỗi trang phục sáng thứ Tư"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Nội dung chi tiết</label>
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              maxLength={1500}
              placeholder="Nêu rõ sự việc, căn cứ quy định và đề xuất điều chỉnh..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'Đang gửi...' : 'Gửi kiến nghị tới Tổng phụ trách'}</span>
          </button>
        </form>

        {/* Feedback Thread List */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              <MessageSquare className="w-6 h-6 text-slate-300 mx-auto mb-2" />
              Chưa có kiến nghị nào trong mục này.
            </div>
          ) : (
            filtered.map((item) => (
              <div key={item.id} className="p-6 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">
                      Lớp <strong className="text-slate-800">{item.className}</strong> · {item.authorName} ·{' '}
                      <span className="font-mono">{item.createdAt}</span>
                    </p>
                    <h3 className="font-display text-base font-bold text-slate-900 mt-1">
                      {item.subject}
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
                      item.status === 'pending' ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {item.status === 'pending' ? (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        <span>Chờ Tổng phụ trách xử lý</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Đã phản hồi</span>
                      </>
                    )}
                  </span>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {item.message}
                </p>

                {item.adminReply ? (
                  <div className="pt-3 border-t border-slate-100 text-sm">
                    <p className="text-xs font-semibold text-slate-900">
                      Phản hồi chính thức từ {item.repliedBy} ·{' '}
                      <span className="font-mono font-normal text-slate-500">{item.repliedAt}</span>
                    </p>
                    <p className="text-slate-700 mt-1 leading-relaxed">{item.adminReply}</p>
                  </div>
                ) : user.role === 'admin' ? (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <textarea
                      rows={2}
                      value={replyDrafts[item.id] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Nhập kết quả đối soát và phản hồi chính thức của Tổng phụ trách Đội..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleReply(item.id)}
                        disabled={replyingId === item.id || !(replyDrafts[item.id] || '').trim()}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                      >
                        {replyingId === item.id ? 'Đang gửi...' : 'Gửi phản hồi & Đánh dấu đã xử lý'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
