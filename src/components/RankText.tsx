import { AlertTriangle, Award, Ban, CheckCircle2, MinusCircle } from 'lucide-react';
import { RANK_SHORT_LABELS } from '../shared/scoring.ts';
import type { RankCode } from '../shared/types.ts';

export function RankText({ rank, isDemoted }: { rank: RankCode; isDemoted?: boolean }) {
  const styles: Record<RankCode, { text: string; Icon: typeof Award }> = {
    XUAT_SAC: { text: 'text-emerald-700', Icon: Award },
    TOT: { text: 'text-sky-700', Icon: CheckCircle2 },
    KHA: { text: 'text-amber-700', Icon: MinusCircle },
    TRUNG_BINH: { text: 'text-orange-700', Icon: AlertTriangle },
    YEU: { text: 'text-red-700', Icon: AlertTriangle },
    HUY_KET_QUA: { text: 'text-red-800', Icon: Ban },
  };

  const { text, Icon } = styles[rank];
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${text}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{RANK_SHORT_LABELS[rank]}</span>
      {isDemoted && <span className="text-xs font-normal text-amber-700">(Hạ bậc)</span>}
    </span>
  );
}
