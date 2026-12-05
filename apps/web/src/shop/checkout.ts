import { RequestError } from '../api';

type PurchaseRequest = { itemId: string; expectedPrice: number; requestId: string };
export type PurchaseReceipt = { itemId: string; price: number; gold: number };

export function createShopCheckout(newId: () => string, submit: (request: PurchaseRequest) => Promise<PurchaseReceipt>) {
  const pending = new Map<string, PurchaseRequest>();
  const inFlight = new Map<string, Promise<PurchaseReceipt>>();

  return (itemId: string, expectedPrice: number) => {
    const key = JSON.stringify([itemId, expectedPrice]);
    const existing = inFlight.get(key);
    if (existing) return existing;
    const request = pending.get(key) ?? { itemId, expectedPrice, requestId: newId() };
    pending.set(key, request);
    const operation = Promise.resolve().then(() => submit(request)).then((receipt) => {
      pending.delete(key);
      return receipt;
    }, (error: unknown) => {
      if (error instanceof RequestError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        pending.delete(key);
      }
      throw error;
    }).finally(() => { inFlight.delete(key); });
    inFlight.set(key, operation);
    return operation;
  };
}
