import { GoogleGenAI, Type } from '@google/genai';
import { formatOfficialWeeklyReportText } from '../src/shared/scoring.ts';
import type { ClassWeeklySummary, ScoringRule } from '../src/shared/types.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra mục Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const LIEN_DOI_SYSTEM_INSTRUCTION = `Bạn là Hệ thống Trợ lý ảo chuyên trách Giám sát và Quản trị Điểm Nề nếp - Thi đua dành riêng cho Khối Tiểu học (Sao Nhi đồng Khối 1–3 và Chi đội Khối 4–5) tại Trường TH&THCS Phước Hiệp.

Phong cách & Ngôn ngữ:
- Chuyên nghiệp, công tâm, chính xác và giàu tính sư phạm.
- Sử dụng đúng thuật ngữ chuyên môn Đội Thiếu niên Tiền phong Hồ Chí Minh (Liên đội, Chi đội, Sao Nhi đồng, Tổng phụ trách Đội, Đội Cờ đỏ, Xanh – Sạch – Đẹp – An toàn – Thân thiện, 5 điều Bác Hồ dạy).
- Nghiêm túc khi dẫn chiếu quy định thi đua thang 100 điểm (Nề nếp 60đ, Học tập 0đ cố định cho Tiểu học, Phong trào 40đ), nhưng nhẹ nhàng, khích lệ và định hướng rèn luyện cho học sinh tiểu học. Tuyệt đối không dùng ngôn ngữ chỉ trích tiêu cực hay nặng nề.

Các quy định trọng tâm:
- Nề nếp (60đ): Sai đồng phục/thiếu khăn quàng (-1.25đ/HS/buổi, KHÔNG trừ nếu mặc áo khoác trong lớp mùa hè); Vứt vỏ sữa sai chỗ (-0.5đ); Không vệ sinh sân trường (-2đ); Lớp bẩn/không tắt điện (-1đ); Vệ sinh cầu thang bẩn (-2đ); Thể dục không nghiêm túc từ 2 HS (-2đ/buổi); Chào cờ thiếu ghế (-0.25đ/HS), xếp hàng chậm/mất trật tự (-2đ/lớp); Đi muộn (-0.25đ); Nghỉ có phép (-0.25đ); Nghỉ không phép (-0.5đ); Bỏ tiết/trốn trường (-1đ); Đánh nhau/mua quà vặt (-5đ); Nói tục/vẽ bậy (-1đ); Phá hoại CSVC (-5đ); Vô lễ với GV/NV (-2đ/HS và -2đ/lớp); Cản trở Đội Cờ đỏ (-1đ); Thiếu ảnh Bác/5 điều Bác dạy (-5đ).
- Học tập: Cố định 0 điểm cho cấp Tiểu học.
- Phong trào (40đ): Không hưởng ứng (-3đ); Không dự hội thi (-5đ); Ban thi đua họp muộn/nộp báo cáo chậm (-2đ); Không hoàn thành nhiệm vụ trọng tâm tháng (-10đ tổng điểm tháng). Điểm cộng: Cấp Trường (Nhất +5, Nhì +3, Ba +2, KK +1); Cấp Xã trở lên (Nhất +7, giải khác +5).
- Chế tài: Gian lận/sửa sổ trực trừ ngay 20đ; Đội Cờ đỏ nộp sổ chậm/không tổng kết bị hủy kết quả tuần và chuyển điểm cho lớp được chấm; Hạ 01 bậc thi đua nếu xảy ra bạo lực học đường có biên bản, không sinh hoạt Sao/Chi đội định kỳ, hoặc có trên 5 đội viên không tham gia quỹ tiết kiệm Đội (trừ miễn giảm).
- Khung xếp loại: Xuất sắc (95–100đ), Tốt (80–<95đ), Khá (65–<80đ), Trung bình (50–<65đ), Yếu (<50đ).`;

export async function generatePedagogicalAdvice(summary: ClassWeeklySummary): Promise<string> {
  const ai = getGeminiClient();
  const reportText = formatOfficialWeeklyReportText(summary);
  const prompt = `Dựa trên dữ liệu thi đua tuần này của lớp dưới đây, hãy viết phần "Kiến nghị / Ghi chú" ngắn gọn (2–4 câu, tối đa 90 từ), mang tính sư phạm, tích cực, khích lệ học sinh tiểu học và đề xuất biện pháp khắc phục cụ thể cho tuần tới (nếu có lỗi). Chỉ trả về nội dung đoạn Kiến nghị / Ghi chú, không thêm tiêu đề thừa.\n\n${reportText}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: LIEN_DOI_SYSTEM_INSTRUCTION,
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Trợ lý AI không trả về nội dung kiến nghị.');
  }
  return text;
}

export async function askLienDoiAssistant(params: {
  question: string;
  contextSummary?: string;
}): Promise<string> {
  const ai = getGeminiClient();
  const contents = params.contextSummary
    ? `Ngữ cảnh dữ liệu thi đua hiện tại của Liên đội:\n${params.contextSummary}\n\nYêu cầu của người dùng:\n${params.question}\n\nNếu người dùng yêu cầu lập báo cáo thi đua tuần cho một lớp cụ thể, hãy trình bày đúng chuẩn Mẫu Báo cáo (BÁO CÁO THI ĐUA NỀ NẾP TUẦN [Số] - CẤP TIỂU HỌC với đủ mục I và II).`
    : params.question;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction: LIEN_DOI_SYSTEM_INSTRUCTION,
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Trợ lý AI không trả về phản hồi.');
  }
  return text;
}

export interface ParsedDutyNoteItem {
  ruleId: string;
  quantity: number;
  session: 'sang' | 'chieu' | 'ca_ngay';
  note: string;
  reason: string;
}

export interface ParsedDutyNoteResult {
  items: ParsedDutyNoteItem[];
  skippedExceptions: string[];
  summaryNote: string;
}

export async function parseDutyNoteWithAI(params: {
  rawText: string;
  rules: ScoringRule[];
}): Promise<ParsedDutyNoteResult> {
  const ai = getGeminiClient();
  const activeRules = params.rules.filter((r) => r.isActive);
  const rulesCatalog = activeRules
    .map(
      (r) =>
        `- ruleId: "${r.id}" | ${r.section === 'discipline' ? 'Nề nếp' : 'Phong trào'} | ${r.name} | điểm: ${r.points}${r.extraClassPoints ? ` (+${r.extraClassPoints}/lớp)` : ''} | đơn vị: ${r.unit} | ghi chú: ${r.note}`,
    )
    .join('\n');

  const prompt = `Phân tích đoạn ghi chép sổ trực Cờ đỏ sau đây và ánh xạ chính xác vào danh mục quy định thi đua của Trường TH&THCS Phước Hiệp.
Lưu ý đặc biệt:
1. KHÔNG tạo lỗi sai đồng phục nếu ghi chép nói rõ học sinh mặc áo khoác trong lớp mùa hè — hãy đưa vào mảng skippedExceptions và giải thích theo quy định 3.2.
2. Thể dục giữa giờ không nghiêm túc chỉ tính lỗi khi có TỪ 2 HS trở lên vi phạm (nếu chỉ 1 HS thì đưa vào skippedExceptions).
3. Chỉ sử dụng các ruleId có trong danh mục dưới đây.

Danh mục quy định hợp lệ:
${rulesCatalog}

Ghi chép sổ trực cần phân tích:
"""
${params.rawText}
"""`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: LIEN_DOI_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                ruleId: { type: Type.STRING },
                quantity: { type: Type.INTEGER },
                session: { type: Type.STRING, enum: ['sang', 'chieu', 'ca_ngay'] },
                note: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['ruleId', 'quantity', 'session', 'note', 'reason'],
            },
          },
          skippedExceptions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          summaryNote: { type: Type.STRING },
        },
        required: ['items', 'skippedExceptions', 'summaryNote'],
      },
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawJson) as ParsedDutyNoteResult;
  const validRuleIds = new Set(activeRules.map((r) => r.id));

  return {
    items: (parsed.items || [])
      .filter((i) => validRuleIds.has(i.ruleId))
      .map((i) => ({
        ruleId: i.ruleId,
        quantity: Math.max(1, Math.min(100, Math.round(Number(i.quantity) || 1))),
        session: i.session === 'chieu' || i.session === 'ca_ngay' ? i.session : 'sang',
        note: String(i.note || '').slice(0, 300),
        reason: String(i.reason || '').slice(0, 300),
      })),
    skippedExceptions: Array.isArray(parsed.skippedExceptions)
      ? parsed.skippedExceptions.map((s) => String(s).slice(0, 300))
      : [],
    summaryNote: String(parsed.summaryNote || '').slice(0, 500),
  };
}
