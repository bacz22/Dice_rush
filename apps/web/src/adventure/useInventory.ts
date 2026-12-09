import { useEffect, useRef, useState } from 'react';
import { errorMessage, type Requester } from '../api';
import type { Cosmetic, Inventory } from './types';
import { useResource } from './useResource';

const inventoryUrl = '/api/v1/inventory';

export function useInventory(request: Requester, playerId?: string) {
  const inventory = useResource<Inventory>(playerId ? inventoryUrl : null, request, playerId);
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; failed: boolean }>();

  useEffect(() => {
    setBusy(false);
    setFeedback(undefined);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [playerId]);

  async function equip(item: Cosmetic) {
    if (!playerId || pending.current) return;
    const operation = new AbortController();
    pending.current = operation;
    setBusy(true);
    setFeedback(undefined);
    try {
      const next = await request<Inventory>(`${inventoryUrl}/equip`, {
        method: 'PATCH', body: JSON.stringify({ itemId: item.id, slot: item.slot }), signal: operation.signal,
      });
      if (operation.signal.aborted) return;
      inventory.setData(next);
      setFeedback({ message: `Đã trang bị ${item.name}.`, failed: false });
    } catch (error) {
      if (!operation.signal.aborted) setFeedback({ message: errorMessage(error), failed: true });
    } finally {
      if (pending.current === operation) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return { ...inventory, equip, busy, feedback };
}
