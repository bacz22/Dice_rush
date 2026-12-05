import { describe, expect, it, vi } from 'vitest';
import { RequestError } from '../api';
import { createShopCheckout } from './checkout';

describe('shop checkout request identity', () => {
  it('retains the confirmed payload through an ambiguous transport failure', async () => {
    const submit = vi.fn().mockRejectedValueOnce(new Error('response lost')).mockResolvedValueOnce({ itemId: 'pawn', price: 50, gold: 1 });
    const makeId = vi.fn(() => 'request-a');
    const checkout = createShopCheckout(makeId, submit);
    await expect(checkout('pawn', 50)).rejects.toThrow('response lost');
    await expect(checkout('pawn', 50)).resolves.toEqual({ itemId: 'pawn', price: 50, gold: 1 });
    expect(submit.mock.calls.map(([body]) => body)).toEqual([
      { itemId: 'pawn', expectedPrice: 50, requestId: 'request-a' },
      { itemId: 'pawn', expectedPrice: 50, requestId: 'request-a' },
    ]);
    expect(makeId).toHaveBeenCalledOnce();
  });

  it('requires a new operation after a price change and confirmation', async () => {
    const submit = vi.fn().mockRejectedValueOnce(new RequestError('new price', 409, 'PRICE_CHANGED')).mockResolvedValueOnce({ itemId: 'pawn', price: 65, gold: 9 });
    const makeId = vi.fn().mockReturnValueOnce('request-a').mockReturnValueOnce('request-b');
    const checkout = createShopCheckout(makeId, submit);
    await expect(checkout('pawn', 50)).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
    await checkout('pawn', 65);
    expect(submit).toHaveBeenLastCalledWith({ itemId: 'pawn', expectedPrice: 65, requestId: 'request-b' });
  });
});
