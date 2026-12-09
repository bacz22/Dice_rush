import { useEffect, useRef, useState } from 'react';
import { errorMessage, RequestError, type Requester } from '../api';
import { QuestScreen } from './Screens';
import type { QuestCycle, QuestList } from './types';
import { useResource } from './useResource';
import './quest-book.css';

const questsUrl = '/api/v1/quests';

export function useQuestList(request: Requester, playerId: string | undefined, enabled: boolean, cycle: QuestCycle) {
  const url = cycle === 'daily' ? questsUrl : `${questsUrl}?period=weekly`;
  const resource = useResource<QuestList>(enabled ? url : null, request, playerId);
  const resetAt = resource.data?.resetAt;
  const reload = resource.reload;

  useEffect(() => {
    if (!enabled || resetAt === undefined) return;
    const delay = new Date(resetAt).getTime() - Date.now();
    if (!Number.isFinite(delay)) return;
    let retryAfter = 8000;
    function refresh() {
      reload();
      timer = window.setTimeout(refresh, retryAfter);
      retryAfter = Math.min(retryAfter * 2, 30000);
    }
    let timer = window.setTimeout(refresh, Math.max(1000, delay + 250));
    return () => window.clearTimeout(timer);
  }, [enabled, resetAt, reload]);

  return resource;
}

type QuestResource = ReturnType<typeof useQuestList>;

function uncertainClaim(error: unknown) {
  return !(error instanceof RequestError) || error.status >= 500 || error.status === 408 || error.status === 429;
}

export function QuestBook({ daily, weekly, request, onReward, embedded = false }: {
  daily: QuestResource; weekly: QuestResource; request: Requester; onReward: () => void; embedded?: boolean;
}) {
  const activeClaim = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; failed: boolean; cycle: QuestCycle }>();
  const lists = { daily, weekly };

  async function claim(cycle: QuestCycle, id: string, periodId: string) {
    if (activeClaim.current) return;
    activeClaim.current = true;
    setBusy(true);
    setFeedback(undefined);
    let refreshWallet = false;
    const submit = () => request<{ rewardGold: number }>(`${questsUrl}/${encodeURIComponent(id)}/claim`, {
      method: 'POST', body: JSON.stringify({ periodId }),
    });
    try {
      const { rewardGold } = await submit().catch((error: unknown) => {
        if (!uncertainClaim(error)) throw error;
        refreshWallet = true;
        return submit();
      });
      refreshWallet = true;
      setFeedback({ cycle, failed: false, message: `Đã nhận ${rewardGold} vàng.` });
    } catch (error) {
      setFeedback(refreshWallet
        ? { cycle, failed: false, message: 'Chưa xác nhận được phản hồi nhận thưởng.' }
        : { cycle, failed: true, message: errorMessage(error) });
    } finally {
      lists[cycle].reload();
      if (refreshWallet) onReward();
      activeClaim.current = false;
      setBusy(false);
    }
  }

  return <div className={`quest-book${embedded ? ' quest-book-embedded' : ''}`}>
    {(['daily', 'weekly'] as const).map((cycle) => {
      const { data, failure, reload } = lists[cycle];
      const title = cycle === 'daily' ? 'Nhiệm vụ hằng ngày' : 'Nhiệm vụ hằng tuần';
      return <div className="quest-book-period" key={cycle} data-testid={`quest-book-${cycle}`}>
        {feedback?.cycle === cycle && <p className="quest-book-feedback" data-failed={feedback.failed}
          role={feedback.failed ? 'alert' : 'status'}>{feedback.message}</p>}
        {data && failure && <div className="quest-book-feedback quest-book-refresh" role="status">
          <span>Chưa cập nhật được tiến trình.</span><button type="button" className="quiet" onClick={reload}>Tải lại</button>
        </div>}
        {data ? <QuestScreen data={data} cycle={cycle} embedded={embedded} busy={busy} claim={(id, periodId) => void claim(cycle, id, periodId)} />
          : <section className="quest-book-loading" aria-label={title}>
            <h2>{title}</h2>
            <p role={failure ? 'alert' : 'status'}>{failure ? 'Chưa tải được nhiệm vụ.' : 'Đang tải nhiệm vụ…'}</p>
            {failure && <button type="button" className="quiet" onClick={reload}>Tải lại</button>}
          </section>}
      </div>;
    })}
  </div>;
}
