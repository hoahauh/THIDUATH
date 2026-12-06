import type {
  ClassWeeklySummary,
  EmulationWeek,
  RankCode,
  RuleAggregation,
  SchoolClass,
  ScoreEntry,
  ScoringRule,
  WeeklySanction,
} from './types.ts';

export const RANK_ORDER: RankCode[] = ['XUAT_SAC', 'TOT', 'KHA', 'TRUNG_BINH', 'YEU'];

export const RANK_LABELS: Record<RankCode, string> = {
  XUAT_SAC: 'XUẤT SẮC',
  TOT: 'TỐT',
  KHA: 'KHÁ',
  TRUNG_BINH: 'TRUNG BÌNH',
  YEU: 'YẾU',
  HUY_KET_QUA: 'HỦY KẾT QUẢ TUẦN',
};

export const RANK_SHORT_LABELS: Record<RankCode, string> = {
  XUAT_SAC: 'Xuất sắc',
  TOT: 'Tốt',
  KHA: 'Khá',
  TRUNG_BINH: 'Trung bình',
  YEU: 'Yếu',
  HUY_KET_QUA: 'Hủy kết quả',
};

export const ROLE_LABELS: Record<string, string> = {
  admin: 'Tổng phụ trách Đội (Admin)',
  red_flag: 'Đội Cờ đỏ (Nhập liệu)',
  homeroom_teacher: 'Giáo viên chủ nhiệm',
};

export const SESSION_LABELS: Record<string, string> = {
  sang: 'Buổi sáng',
  chieu: 'Buổi chiều',
  ca_ngay: 'Cả ngày',
};

export const DEFAULT_SCORING_RULES: ScoringRule[] = [
  // 1. NỀ NẾP (60 điểm mặc định)
  {
    id: 'nn_trang_phuc_dong_phuc',
    section: 'discipline',
    category: 'trang_phuc',
    categoryLabel: 'Trang phục',
    name: 'Sai đồng phục / thiếu khăn quàng đỏ',
    points: -1.25,
    extraClassPoints: 0,
    unit: 'HS/buổi',
    note: 'Không trừ điểm nếu học sinh mặc áo khoác trong lớp mùa hè.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_ve_sinh_vo_sua',
    section: 'discipline',
    category: 've_sinh',
    categoryLabel: 'Vệ sinh',
    name: 'Vứt vỏ sữa sai nơi quy định',
    points: -0.5,
    extraClassPoints: 0,
    unit: 'lần',
    note: 'Áp dụng theo tiêu chí trường học Xanh – Sạch – Đẹp.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_ve_sinh_san_truong',
    section: 'discipline',
    category: 've_sinh',
    categoryLabel: 'Vệ sinh',
    name: 'Không vệ sinh khu vực sân trường được phân công',
    points: -2,
    extraClassPoints: 0,
    unit: 'buổi',
    note: 'Trực nhật sân trường đầu giờ hoặc cuối buổi.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_ve_sinh_lop_dien',
    section: 'discipline',
    category: 've_sinh',
    categoryLabel: 'Vệ sinh',
    name: 'Lớp học bẩn / không tắt điện, quạt khi ra về',
    points: -1,
    extraClassPoints: 0,
    unit: 'buổi',
    note: 'Kiểm tra cuối buổi học hoặc giờ ra chơi.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_ve_sinh_cau_thang',
    section: 'discipline',
    category: 've_sinh',
    categoryLabel: 'Vệ sinh',
    name: 'Vệ sinh khu vực cầu thang bẩn',
    points: -2,
    extraClassPoints: 0,
    unit: 'buổi',
    note: 'Khu vực cầu thang phân công theo lịch trực.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_tap_the_the_duc',
    section: 'discipline',
    category: 'tap_the',
    categoryLabel: 'Tập thể',
    name: 'Thể dục giữa giờ không nghiêm túc (từ 2 HS vi phạm)',
    points: -2,
    extraClassPoints: 0,
    unit: 'buổi',
    note: 'Chỉ trừ khi có từ 02 học sinh trở lên tập không nghiêm túc.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_tap_the_chao_co_ghe',
    section: 'discipline',
    category: 'tap_the',
    categoryLabel: 'Tập thể',
    name: 'Chào cờ: thiếu ghế ngồi',
    points: -0.25,
    extraClassPoints: 0,
    unit: 'HS',
    note: 'Kiểm tra tại lễ Chào cờ đầu tuần.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_tap_the_chao_co_xep_hang',
    section: 'discipline',
    category: 'tap_the',
    categoryLabel: 'Tập thể',
    name: 'Chào cờ: xếp hàng chậm / mất trật tự',
    points: -2,
    extraClassPoints: 0,
    unit: 'lớp',
    note: 'Tính theo tập thể lớp trong giờ Chào cờ.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_chuyen_can_di_muon',
    section: 'discipline',
    category: 'chuyen_can',
    categoryLabel: 'Chuyên cần',
    name: 'Đi học muộn',
    points: -0.25,
    extraClassPoints: 0,
    unit: 'HS',
    note: 'Ghi nhận sau hiệu lệnh trống vào lớp.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_chuyen_can_nghi_cp',
    section: 'discipline',
    category: 'chuyen_can',
    categoryLabel: 'Chuyên cần',
    name: 'Nghỉ học có phép',
    points: -0.25,
    extraClassPoints: 0,
    unit: 'HS',
    note: 'Có giấy xin phép của phụ huynh gửi GVCN.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_chuyen_can_nghi_kp',
    section: 'discipline',
    category: 'chuyen_can',
    categoryLabel: 'Chuyên cần',
    name: 'Nghỉ học không phép',
    points: -0.5,
    extraClassPoints: 0,
    unit: 'HS',
    note: 'Nghỉ học không có xác nhận từ gia đình.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_chuyen_can_bo_tiet',
    section: 'discipline',
    category: 'chuyen_can',
    categoryLabel: 'Chuyên cần',
    name: 'Bỏ tiết / trốn trường',
    points: -1,
    extraClassPoints: 0,
    unit: 'HS',
    note: 'Cần thông báo ngay cho GVCN và gia đình để đảm bảo an toàn.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_dao_duc_danh_nhau_qua_vat',
    section: 'discipline',
    category: 'dao_duc',
    categoryLabel: 'Đạo đức',
    name: 'Đánh nhau / mua quà vặt không đúng quy định',
    points: -5,
    extraClassPoints: 0,
    unit: 'vụ',
    note: 'Nếu có biên bản bạo lực học đường sẽ áp dụng thêm chế tài hạ 01 bậc thi đua.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_dao_duc_noi_tuc_ve_bay',
    section: 'discipline',
    category: 'dao_duc',
    categoryLabel: 'Đạo đức',
    name: 'Nói tục / vẽ bậy lên bàn, tường',
    points: -1,
    extraClassPoints: 0,
    unit: 'lần',
    note: 'Nhắc nhở rèn luyện giao tiếp lịch sự, giữ gìn mỹ quan lớp học.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_dao_duc_pha_hoai_csvc',
    section: 'discipline',
    category: 'dao_duc',
    categoryLabel: 'Đạo đức',
    name: 'Phá hoại cơ sở vật chất (CSVC)',
    points: -5,
    extraClassPoints: 0,
    unit: 'vụ',
    note: 'Lập ghi nhận để phối hợp khắc phục cùng GVCN.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_dao_duc_vo_le',
    section: 'discipline',
    category: 'dao_duc',
    categoryLabel: 'Đạo đức',
    name: 'Vô lễ với giáo viên / nhân viên nhà trường',
    points: -2,
    extraClassPoints: -2,
    unit: 'HS (+ -2đ/lớp)',
    note: 'Trừ -2đ/HS vi phạm và trừ thêm -2đ vào tập thể lớp.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_dao_duc_can_tro_co_do',
    section: 'discipline',
    category: 'dao_duc',
    categoryLabel: 'Đạo đức',
    name: 'Cản trở Đội Cờ đỏ làm nhiệm vụ',
    points: -1,
    extraClassPoints: 0,
    unit: 'lần',
    note: 'Tôn trọng sự công tâm và điều hành của Ban chỉ huy Liên đội.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'nn_trang_tri_anh_bac',
    section: 'discipline',
    category: 'trang_tri',
    categoryLabel: 'Trang trí lớp',
    name: 'Thiếu ảnh Bác Hồ / bảng 5 điều Bác Hồ dạy',
    points: -5,
    extraClassPoints: 0,
    unit: 'lần',
    note: 'Kiểm tra trang trí phòng học chuẩn Liên đội Tiểu học.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },

  // 2. PHONG TRÀO & HOẠT ĐỘNG (40 điểm mặc định)
  {
    id: 'pt_tru_khong_huong_ung',
    section: 'movement',
    category: 'phong_trao_tru',
    categoryLabel: 'Vi phạm phong trào',
    name: 'Không hưởng ứng phong trào Liên đội phát động',
    points: -3,
    extraClassPoints: 0,
    unit: 'phong trào',
    note: 'Kế hoạch nhỏ, hội thu, tuần lễ thi đua...',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'pt_tru_khong_du_hoi_thi',
    section: 'movement',
    category: 'phong_trao_tru',
    categoryLabel: 'Vi phạm phong trào',
    name: 'Không tham dự hội thi theo kế hoạch',
    points: -5,
    extraClassPoints: 0,
    unit: 'hội thi',
    note: 'Vắng không lý do chính đáng tại các hội thi Liên đội.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'pt_tru_hop_muon_bao_cao_cham',
    section: 'movement',
    category: 'phong_trao_tru',
    categoryLabel: 'Vi phạm phong trào',
    name: 'Ban thi đua họp muộn / nộp báo cáo chậm',
    points: -2,
    extraClassPoints: 0,
    unit: 'lần',
    note: 'Chậm so với lịch sinh hoạt Ban chỉ huy Liên đội.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'pt_tru_nhiem_vu_thang',
    section: 'movement',
    category: 'phong_trao_tru',
    categoryLabel: 'Vi phạm phong trào',
    name: 'Không hoàn thành nhiệm vụ trọng tâm tháng',
    points: -10,
    extraClassPoints: 0,
    unit: 'tháng',
    note: 'Trừ 10 điểm vào tổng điểm thi đua tháng của lớp.',
    appliesToMonthlyOnly: true,
    isActive: true,
  },

  // Điểm cộng thành tích Cấp Trường
  {
    id: 'pt_cong_truong_nhat',
    section: 'movement',
    category: 'thanh_tich_truong',
    categoryLabel: 'Thành tích Cấp Trường',
    name: 'Giải Nhất hội thi / phong trào Cấp Trường',
    points: 5,
    extraClassPoints: 0,
    unit: 'giải',
    note: 'Cộng điểm khuyến khích thành tích xuất sắc cấp Trường.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'pt_cong_truong_nhi',
    section: 'movement',
    category: 'thanh_tich_truong',
    categoryLabel: 'Thành tích Cấp Trường',
    name: 'Giải Nhì hội thi / phong trào Cấp Trường',
    points: 3,
    extraClassPoints: 0,
    unit: 'giải',
    note: 'Cộng điểm thành tích cấp Trường.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'pt_cong_truong_ba',
    section: 'movement',
    category: 'thanh_tich_truong',
    categoryLabel: 'Thành tích Cấp Trường',
    name: 'Giải Ba hội thi / phong trào Cấp Trường',
    points: 2,
    extraClassPoints: 0,
    unit: 'giải',
    note: 'Cộng điểm thành tích cấp Trường.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'pt_cong_truong_kk',
    section: 'movement',
    category: 'thanh_tich_truong',
    categoryLabel: 'Thành tích Cấp Trường',
    name: 'Giải Khuyến khích hội thi / phong trào Cấp Trường',
    points: 1,
    extraClassPoints: 0,
    unit: 'giải',
    note: 'Cộng điểm động viên cấp Trường.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },

  // Điểm cộng thành tích Cấp Xã trở lên
  {
    id: 'pt_cong_xa_nhat',
    section: 'movement',
    category: 'thanh_tich_xa',
    categoryLabel: 'Thành tích Cấp Xã trở lên',
    name: 'Giải Nhất hội thi / phong trào Cấp Xã trở lên',
    points: 7,
    extraClassPoints: 0,
    unit: 'giải',
    note: 'Thành tích tiêu biểu cấp Xã / Huyện / Tỉnh.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
  {
    id: 'pt_cong_xa_khac',
    section: 'movement',
    category: 'thanh_tich_xa',
    categoryLabel: 'Thành tích Cấp Xã trở lên',
    name: 'Giải Nhì / Ba / Khuyến khích Cấp Xã trở lên',
    points: 5,
    extraClassPoints: 0,
    unit: 'giải',
    note: 'Các giải thưởng cấp Xã trở lên ngoài giải Nhất.',
    appliesToMonthlyOnly: false,
    isActive: true,
  },
];

export function roundScore(val: number): number {
  return Math.round(val * 100) / 100;
}

export function formatScore(val: number): string {
  const rounded = roundScore(val);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/0$/, '');
}

export function classifyScore(score: number): RankCode {
  if (score >= 95) return 'XUAT_SAC';
  if (score >= 80) return 'TOT';
  if (score >= 65) return 'KHA';
  if (score >= 50) return 'TRUNG_BINH';
  return 'YEU';
}

export function demoteRankByOne(rank: RankCode): RankCode {
  if (rank === 'HUY_KET_QUA') return 'HUY_KET_QUA';
  const idx = RANK_ORDER.indexOf(rank);
  if (idx === -1 || idx >= RANK_ORDER.length - 1) return 'YEU';
  return RANK_ORDER[idx + 1];
}

export function calculateEntryPoints(entry: {
  quantity: number;
  rulePoints?: number;
  ruleExtraClassPoints?: number;
}): number {
  const unitPts = entry.rulePoints ?? 0;
  const extraPts = entry.ruleExtraClassPoints ?? 0;
  const qty = Math.max(1, entry.quantity || 1);
  // e.g., vô lễ: -2/HS + -2/lớp per incident
  return roundScore(unitPts * qty + extraPts);
}

export function computeClassWeeklySummary(params: {
  classInfo: SchoolClass;
  weekInfo: EmulationWeek;
  entries: ScoreEntry[];
  rulesMap: Map<string, ScoringRule>;
  sanction: WeeklySanction | null;
  pendingFeedbackCount: number;
  transferredBonusPoints?: number;
  transferredToClassName?: string | null;
  transferredFromClassName?: string | null;
}): ClassWeeklySummary {
  const {
    classInfo,
    weekInfo,
    entries,
    rulesMap,
    sanction,
    pendingFeedbackCount,
    transferredBonusPoints = 0,
    transferredToClassName = null,
    transferredFromClassName = null,
  } = params;

  const disciplineAgg = new Map<string, RuleAggregation>();
  const movementDedAgg = new Map<string, RuleAggregation>();
  const movementBonAgg = new Map<string, RuleAggregation>();

  let monthlyOnlyDeduction = 0;

  for (const entry of entries) {
    const rule = rulesMap.get(entry.ruleId);
    const section = entry.ruleSection ?? rule?.section ?? 'discipline';
    const unitPoints = entry.rulePoints ?? rule?.points ?? 0;
    const extraClassPoints = entry.ruleExtraClassPoints ?? rule?.extraClassPoints ?? 0;
    const appliesMonthly = Boolean(entry.appliesToMonthlyOnly ?? rule?.appliesToMonthlyOnly);
    const totalPts = calculateEntryPoints({
      quantity: entry.quantity,
      rulePoints: unitPoints,
      ruleExtraClassPoints: extraClassPoints,
    });

    if (appliesMonthly) {
      monthlyOnlyDeduction = roundScore(monthlyOnlyDeduction + Math.abs(totalPts));
    }

    const targetMap =
      section === 'discipline'
        ? disciplineAgg
        : totalPts >= 0
          ? movementBonAgg
          : movementDedAgg;

    const existing = targetMap.get(entry.ruleId);
    if (existing) {
      existing.quantity += entry.quantity;
      existing.totalPoints = roundScore(existing.totalPoints + totalPts);
      if (entry.note && entry.note.trim()) {
        existing.notes.push(entry.note.trim());
      }
    } else {
      targetMap.set(entry.ruleId, {
        ruleId: entry.ruleId,
        ruleName: entry.ruleName ?? rule?.name ?? entry.ruleId,
        categoryLabel: entry.ruleCategoryLabel ?? rule?.categoryLabel ?? '',
        unit: entry.ruleUnit ?? rule?.unit ?? 'lần',
        quantity: entry.quantity,
        unitPoints,
        extraClassPoints,
        totalPoints: totalPts,
        notes: entry.note && entry.note.trim() ? [entry.note.trim()] : [],
        appliesToMonthlyOnly: appliesMonthly,
      });
    }
  }

  const disciplineItems = Array.from(disciplineAgg.values());
  const movementDeductionItems = Array.from(movementDedAgg.values());
  const movementBonusItems = Array.from(movementBonAgg.values());

  const disciplineDeductions = roundScore(
    disciplineItems.reduce((sum, item) => sum + Math.abs(item.totalPoints), 0),
  );
  const disciplineScore = roundScore(Math.max(0, 60 - disciplineDeductions));

  // Weekly movement deductions exclude monthly-only (-10 monthly task penalty) from weekly score,
  // while still displaying it transparently in monthly summaries.
  const movementDeductions = roundScore(
    movementDeductionItems
      .filter((item) => !item.appliesToMonthlyOnly)
      .reduce((sum, item) => sum + Math.abs(item.totalPoints), 0),
  );
  const movementBonuses = roundScore(
    movementBonusItems.reduce((sum, item) => sum + item.totalPoints, 0),
  );

  // Movement score starts at 40, minus weekly deductions + bonuses (capped reasonably at 0 minimum; max 40 or display bonus)
  // Per prompt formula: Tổng điểm phong trào = [40 - Điểm trừ + Điểm cộng] / 40 điểm; Tổng điểm tuần = Nề nếp + Phong trào (/ 100 điểm)
  const movementScore = roundScore(Math.max(0, 40 - movementDeductions + movementBonuses));

  const fraudPenaltyPoints = sanction?.fraudPenalty ? 20 : 0;
  const isCancelled = Boolean(sanction?.redFlagCancelled);

  const rawTotalScore = roundScore(
    Math.max(0, disciplineScore + movementScore - fraudPenaltyPoints + transferredBonusPoints),
  );
  // Clamp official 100-point scale total at 100 for standard weekly grading (unless cancelled -> 0)
  const finalTotalScore = isCancelled ? 0 : roundScore(Math.min(100, rawTotalScore));

  const demotionReasons: string[] = [];
  if (sanction?.schoolViolence) {
    demotionReasons.push('Xảy ra bạo lực học đường (có biên bản)');
  }
  if (sanction?.noPeriodicMeeting) {
    demotionReasons.push('Không sinh hoạt Sao Nhi đồng / Chi đội định kỳ');
  }
  if (sanction?.unpaidFundOver5) {
    demotionReasons.push('Có trên 05 đội viên không tham gia quỹ tiết kiệm Đội (trừ diện miễn giảm)');
  }

  const baseRank: RankCode = isCancelled ? 'HUY_KET_QUA' : classifyScore(finalTotalScore);
  const isDemoted = !isCancelled && demotionReasons.length > 0;
  const finalRank: RankCode = isCancelled
    ? 'HUY_KET_QUA'
    : isDemoted
      ? demoteRankByOne(baseRank)
      : baseRank;

  return {
    classInfo,
    weekInfo,
    disciplineBase: 60,
    disciplineDeductions,
    disciplineScore,
    disciplineItems,
    academicScore: 0,
    movementBase: 40,
    movementDeductions,
    movementBonuses,
    movementScore,
    movementDeductionItems,
    movementBonusItems,
    monthlyOnlyDeduction,
    fraudPenaltyPoints,
    transferredBonusPoints,
    rawTotalScore,
    finalTotalScore,
    baseRank,
    finalRank,
    demotionReasons,
    isDemoted,
    isCancelled,
    sanction,
    entryCount: entries.length,
    pendingFeedbackCount,
    transferredToClassName,
    transferredFromClassName,
  };
}

export function buildDefaultPedagogicalAdvice(summary: ClassWeeklySummary): string {
  if (summary.sanction?.pedagogicalAdvice && summary.sanction.pedagogicalAdvice.trim()) {
    return summary.sanction.pedagogicalAdvice.trim();
  }

  const suggestions: string[] = [];
  if (summary.isCancelled) {
    suggestions.push(
      'Tập thể lớp trực tuần cần rút kinh nghiệm nghiêm túc về tiến độ tổng kết và nộp sổ trực Cờ đỏ đúng thời hạn để đảm bảo tính minh bạch chung của Liên đội.',
    );
  }
  if (summary.fraudPenaltyPoints > 0) {
    suggestions.push(
      'Ban cán sự lớp và đội ngũ phụ trách cần nêu cao tinh thần trung thực, tự giác trong ghi nhận điểm thi đua theo đúng 5 điều Bác Hồ dạy.',
    );
  }
  if (summary.isDemoted) {
    suggestions.push(
      `Chi đội/Sao Nhi đồng cần phối hợp chặt chẽ cùng Giáo viên chủ nhiệm khắc phục dứt điểm nội dung: ${summary.demotionReasons.join('; ').toLowerCase()} trong tuần tới.`,
    );
  }

  const hasUniform = summary.disciplineItems.some((i) => i.ruleId.includes('trang_phuc'));
  const hasHygiene = summary.disciplineItems.some((i) => i.ruleId.includes('ve_sinh'));
  const hasAttendance = summary.disciplineItems.some((i) => i.ruleId.includes('chuyen_can'));
  const hasCollective = summary.disciplineItems.some((i) => i.ruleId.includes('tap_the'));
  const hasEthics = summary.disciplineItems.some((i) => i.ruleId.includes('dao_duc'));

  if (hasUniform) {
    suggestions.push(
      'Nhắc nhở các em chuẩn bị đầy đủ đồng phục và khăn quàng đỏ từ tối hôm trước trước khi đến trường.',
    );
  }
  if (hasHygiene) {
    suggestions.push(
      'Duy trì tốt thói quen bỏ rác, vỏ sữa đúng nơi quy định và tắt điện, quạt sau mỗi buổi học để xây dựng lớp học Xanh – Sạch – Đẹp.',
    );
  }
  if (hasAttendance) {
    suggestions.push(
      'Động viên các em đi học đúng giờ, chuyên cần và thông báo kịp thời với GVCN khi có lý do vắng mặt.',
    );
  }
  if (hasCollective) {
    suggestions.push(
      'Tổ trưởng các tổ hỗ trợ bạn xếp hàng nhanh gọn, chuẩn bị đủ ghế Chào cờ và tập thể dục giữa giờ đều, đẹp.',
    );
  }
  if (hasEthics) {
    suggestions.push(
      'Tăng cường tuyên truyền xây dựng tình bạn đẹp, giao tiếp lễ phép với thầy cô và giữ gìn cơ sở vật chất lớp học.',
    );
  }

  if (suggestions.length === 0) {
    return 'Biểu dương tinh thần rèn luyện tự giác và nề nếp rất tốt của tập thể lớp trong tuần qua! Mong các em tiếp tục phát huy phong độ Xanh – Sạch – Đẹp – An toàn – Thân thiện ở tuần tiếp theo.';
  }
  return suggestions.join(' ');
}

export function formatOfficialWeeklyReportText(summary: ClassWeeklySummary): string {
  const unitLabel = summary.classInfo.unitType === 'sao_nhi_dong' ? 'Sao Nhi đồng' : 'Chi đội';
  const lines: string[] = [];

  lines.push('---');
  lines.push(`**BÁO CÁO THI ĐUA NỀ NẾP TUẦN ${summary.weekInfo.weekNumber} - CẤP TIỂU HỌC**`);
  lines.push(`*   **Lớp / Sao Nhi đồng:** Lớp ${summary.classInfo.name} (${unitLabel} — ${summary.classInfo.unitTitle})`);
  lines.push(`*   **Giáo viên chủ nhiệm:** ${summary.classInfo.homeroomTeacher}`);
  lines.push('');
  lines.push('**I. BẢNG TÍNH ĐIỂM CHI TIẾT (THANG 100 ĐIỂM)**');
  lines.push('1. **Điểm Nề nếp Cờ đỏ (Mặc định: 60đ):**');

  if (summary.disciplineItems.length === 0) {
    lines.push('   *   Không có lỗi vi phạm nề nếp trong tuần.');
  } else {
    for (const item of summary.disciplineItems) {
      const extraSuffix =
        item.extraClassPoints !== 0 ? ` + (${formatScore(item.extraClassPoints)}đ/lớp)` : '';
      lines.push(
        `   *   ${item.ruleName}: ${item.quantity} x ${formatScore(Math.abs(item.unitPoints))}đ${extraSuffix} = -${formatScore(Math.abs(item.totalPoints))}đ`,
      );
    }
  }
  lines.push(`   *   **=> Tổng điểm nề nếp còn lại:** ${formatScore(summary.disciplineScore)} / 60 điểm.`);
  lines.push('');

  lines.push('2. **Điểm Học tập (Sổ đầu bài):**');
  lines.push('   *   Mặc định: 0 điểm (Cấp Tiểu học).');
  lines.push('');

  lines.push('3. **Điểm Phong trào & Hội thi (Mặc định: 40đ):**');
  const weeklyMovDed = summary.movementDeductionItems.filter((i) => !i.appliesToMonthlyOnly);
  if (weeklyMovDed.length === 0) {
    lines.push('   *   Điểm trừ vi phạm: Không có (0đ).');
  } else {
    const desc = weeklyMovDed
      .map((i) => `${i.ruleName} (${i.quantity} x ${formatScore(Math.abs(i.unitPoints))}đ = -${formatScore(Math.abs(i.totalPoints))}đ)`)
      .join('; ');
    lines.push(`   *   Điểm trừ vi phạm: ${desc}.`);
  }

  if (summary.movementBonusItems.length === 0) {
    lines.push('   *   Điểm cộng thành tích: Chưa có trong tuần (0đ).');
  } else {
    const desc = summary.movementBonusItems
      .map((i) => `${i.ruleName} (${i.quantity} x +${formatScore(i.unitPoints)}đ = +${formatScore(i.totalPoints)}đ)`)
      .join('; ');
    lines.push(`   *   Điểm cộng thành tích: ${desc}.`);
  }
  lines.push(`   *   **=> Tổng điểm phong trào:** ${formatScore(summary.movementScore)} / 40 điểm.`);
  lines.push('');

  lines.push('**II. TỔNG KẾT & XẾP LOẠI**');
  const penaltyClause =
    summary.fraudPenaltyPoints > 0 ? ` - ${summary.fraudPenaltyPoints}đ (chế tài gian lận)` : '';
  const transferClause =
    summary.transferredBonusPoints > 0
      ? ` + ${formatScore(summary.transferredBonusPoints)}đ (nhận chuyển điểm trực tuần)`
      : '';
  lines.push(
    `*   **Tổng điểm tuần:** ${formatScore(summary.disciplineScore)} + ${formatScore(summary.movementScore)}${penaltyClause}${transferClause} = **${formatScore(summary.finalTotalScore)} / 100 điểm.**`,
  );

  const sanctionNotes: string[] = [];
  if (summary.fraudPenaltyPoints > 0) {
    sanctionNotes.push(
      `Trừ 20 điểm do báo cáo không trung thực/tự ý sửa sổ trực${summary.sanction?.fraudNote ? ` (${summary.sanction.fraudNote})` : ''}`,
    );
  }
  if (summary.isCancelled) {
    sanctionNotes.push(
      `Hủy kết quả tuần do lớp trực tuần Cờ đỏ nộp sổ chậm/không tổng kết${summary.transferredToClassName ? `, chuyển điểm cho lớp ${summary.transferredToClassName}` : ''}`,
    );
  }
  if (summary.isDemoted) {
    sanctionNotes.push(
      `Hạ 01 bậc thi đua (từ ${RANK_LABELS[summary.baseRank]} xuống ${RANK_LABELS[summary.finalRank]}) do: ${summary.demotionReasons.join('; ')}`,
    );
  }
  if (summary.monthlyOnlyDeduction > 0) {
    sanctionNotes.push(
      `Ghi nhận trừ -${formatScore(summary.monthlyOnlyDeduction)}đ vào tổng điểm tháng do chưa hoàn thành nhiệm vụ trọng tâm tháng`,
    );
  }

  lines.push(
    `*   **Xử lý chế tài đặc biệt:** ${sanctionNotes.length > 0 ? sanctionNotes.join('. ') + '.' : 'Không có.'}`,
  );
  lines.push(`*   **Xếp loại thi đua tuần:** **${RANK_LABELS[summary.finalRank]}**`);
  lines.push(`*   **Kiến nghị / Ghi chú:** ${buildDefaultPedagogicalAdvice(summary)}`);
  lines.push('---');

  return lines.join('\n');
}
