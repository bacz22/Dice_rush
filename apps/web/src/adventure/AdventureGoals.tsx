import { useId, useState } from 'react';
import type { Stage } from './types';

export type AdventureGoalRules = Pick<Stage, 'title' | 'maxTurns' | 'twoStarTurnLimit' | 'threeStarMinRunCoins'>;

export function AdventureGoals({ stage, turn, coins }: { stage: AdventureGoalRules; turn: number; coins: number }) {
  const id = useId();
  const [open, setOpen] = useState(true);
  return <section className="race-goals glass-panel" aria-label="Mục tiêu chặng Adventure" data-testid="adventure-goals">
    <button type="button" className="race-goals-toggle" aria-expanded={open} aria-controls={id}
      data-testid="adventure-goals-toggle" onClick={() => setOpen((value) => !value)}>
      <span className="race-goals-heading"><span aria-hidden="true">⚑</span> Mục tiêu chặng</span>
      <span className="race-goals-chevron" aria-hidden="true">{open ? '⌃' : '⌄'}</span>
    </button>
    <div id={id} className="race-goals-body" hidden={!open}>
      <p className="race-goals-progress"><span data-testid="adventure-goal-turn">Lượt {turn}/{stage.maxTurns}</span>
        <span data-testid="adventure-goal-coins">Xu {coins}/{stage.threeStarMinRunCoins}</span></p>
      <ol>
        <li><strong>★ <span>Qua màn</span></strong><span>Về đúng ô đích trong {stage.maxTurns} lượt.</span></li>
        <li><strong>★★ <span>2 sao</span></strong><span>Về đích trong tối đa {stage.twoStarTurnLimit} lượt.</span></li>
        <li><strong>★★★ <span>3 sao</span></strong><span>Đạt 2 sao và thu ít nhất {stage.threeStarMinRunCoins} xu.</span></li>
      </ol>
    </div>
  </section>;
}
