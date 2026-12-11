import { useEffect, useState } from 'react';
import { errorMessage } from '../api';

export type RaceGold = { gold: number };
export type RaceRewardLoader = (matchId: string) => Promise<RaceGold>;

export function RaceReward({ matchId, load }: { matchId: string; load: RaceRewardLoader }) {
  const [receipt, setReceipt] = useState<RaceGold>();
  const [failure, setFailure] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let stale = false;
    load(matchId).then((result) => { if (!stale) setReceipt(result); },
      (error: unknown) => { if (!stale) setFailure(errorMessage(error)); });
    return () => { stale = true; };
  }, [matchId, load, attempt]);

  return <div className="race-gold-reward" aria-live="polite">
    {receipt ? <><strong data-testid="race-gold-reward" data-gold={receipt.gold}>+{receipt.gold} vàng</strong>
      <a href="/?view=modes&panel=shop">Cửa hàng ↗</a></> :
      failure ? <><span>Chưa tải được tiền thưởng.</span><button className="quiet" type="button" onClick={() => { setFailure(''); retry((value) => value + 1); }}>Thử lại</button></> :
      <span>Đang xác nhận vàng thưởng…</span>}
  </div>;
}
