import { RequestError } from '../api';
import type { Appearance, Cosmetic, Equipped, Slot } from './types';

export function createStageStarter<T>(id: () => string, send: (stageId: string, requestId: string) => Promise<T>) {
  const attempts = new Map<string, string>();
  return async (stageId: string) => {
    const requestId = attempts.get(stageId) ?? id();
    attempts.set(stageId, requestId);
    try {
      const result = await send(stageId, requestId);
      attempts.delete(stageId);
      return result;
    } catch (error) {
      if (error instanceof RequestError && error.status >= 400 && error.status < 500) attempts.delete(stageId);
      throw error;
    }
  };
}

export const slots: Slot[] = ['pawn', 'dice', 'board'];

export function toGameAppearance(equipped: Equipped, items: Pick<Cosmetic, 'id' | 'slot' | 'owned' | 'colors'>[]): Appearance {
  const appearance: Appearance = {};
  const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value);
  for (const slot of slots) {
    const item = items.find((item) => item.id === equipped[slot] && item.owned && item.slot === slot);
    if (item && isHex(item.colors.primary) && isHex(item.colors.accent)) appearance[slot] = { id: item.id, ...item.colors };
  }
  return appearance;
}
