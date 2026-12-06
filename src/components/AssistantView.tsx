import React, { useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { EmulationWeek } from '../shared/types.ts';

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTED_PROMPTS = [
  'Học sinh mặc áo khoác trong lớp mùa hè có bị trừ điểm đồng phục không?',
  'Lớp đạt 96 điểm tuần nhưng có 6 đội viên không tham gia quỹ tiết kiệm Đội thì xếp loại gì?',
  'Tóm tắt tình hình thi đua tuần hiện tại và đề xuất tuyên dương trước cờ đầu tuần.',
  'Giải thích quy định xử lý khi lớp trực tuần Đội Cờ đỏ nộp sổ chấm điểm chậm.',
];

export function AssistantView({ week }: { week: EmulationWeek | null }) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 1,
      role: 'assistant',
      content:
        'Xin chào! Tôi là Trợ lý Giám sát và Quản trị Thi đua Liên đội (Khối Tiểu học) Trường TH&THCS Phước Hiệp. Bạn có thể hỏi về quy định thang 100 điểm, các trường hợp ngoại lệ, chế tài hạ bậc thi đua, hoặc yêu cầu tôi phân tích số liệu và soạn nhận xét tuyên dương cho lễ Chào cờ đầu tuần.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const sendQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError('');
    const userMsg: ChatMessage = { id: Date.now(), role: 'user', content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    try {
      const res = await api.askAssistant({ question: trimmed, weekId: week?.id });
      setMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, role: 'assistant', content: res.answer },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối tới Trợ lý Liên đội.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-xs text-slate-500">
          Thư ký số chuyên trách Khối Tiểu học · Dữ liệu trực tiếp Tuần {week?.weekNumber ?? '—'}
        </p>
        <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
          Trợ lý Liên đội TH&amp;THCS Phước Hiệp
        </h1>
      </div>

      {/* Quick Prompt Controls */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void sendQuestion(q)}
            disabled={loading}
            className="text-left px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-400 hover:text-slate-900 rounded-lg transition-colors disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Conversation Surface */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        <div className="p-6 space-y-5 max-h-[520px] overflow-y-auto">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <span className="text-xs font-medium text-slate-500 mb-1">
                {m.role === 'user' ? 'Bạn' : 'Trợ lý Liên đội Phước Hiệp'}
              </span>
              <div
                className={`max-w-[90%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Sparkles className="w-3.5 h-3.5 text-red-700 animate-pulse" />
              <span>Trợ lý đang đối chiếu quy định và số liệu Tuần {week?.weekNumber}...</span>
            </div>
          )}
        </div>

        {error && (
          <div className="mx-6 mb-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-4 border-t border-slate-200 bg-slate-50/60 flex gap-3">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Đặt câu hỏi về quy chế điểm, xếp loại hoặc yêu cầu soạn báo cáo..."
            className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>Gửi yêu cầu</span>
          </button>
        </form>
      </div>
    </div>
  );
}
