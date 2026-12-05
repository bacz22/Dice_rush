import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { errorMessage, RequestError, type Requester } from '../api';
import type { Cosmetic } from '../adventure/types';
import type { PurchaseReceipt } from './checkout';
import { PawnPortrait } from '../board-media/PawnPortrait';
import { pawnShape } from '../board-media/style-catalog';
import { CosmeticPreview, MapCover } from '../board-media/CosmeticPreview';
import { HubMenuTitle } from '../adventure/HubMenu';
import './shop.css';

type Item = Cosmetic & { price: number };
type Catalog = { items: Item[]; currency: 'GOLD' };
type Props = {
  request: Requester;
  purchase: (itemId: string, price: number) => Promise<PurchaseReceipt>;
  onPurchase: () => void;
  gold?: number;
};

const slots = { pawn: 'Quân cờ', dice: 'Xúc xắc', board: 'Skin bản đồ' };
const groups = [
  { key: 'pawn', title: 'Skin quân cờ', hint: 'Chọn quân cờ để thử hiệu ứng khi đáp ô.' },
  { key: 'board', title: 'Skin bản đồ', hint: 'Chọn bản đồ để xem địa hình và hiệu ứng thời tiết.' },
  { key: 'dice', title: 'Xúc xắc', hint: 'Chọn xúc xắc rồi xoay mẫu 3D để xem các mặt.' },
] as const;
type SkinGroup = (typeof groups)[number]['key'];
const requestedItem = () => new URLSearchParams(location.search).get('item') ?? '';
const groupForItem = (id: string): SkinGroup => groups.find(({ key }) => id.startsWith(key + '-'))?.key ?? 'pawn';

function ShopGlyph({ group }: { group: SkinGroup }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    {group === 'pawn' ? <path d="M15.5 6.5a3.5 3.5 0 1 0-5.1 3.1L6 19h12l-4.4-9.4a3.5 3.5 0 0 0 1.9-3.1ZM5 21h14" />
      : group === 'board' ? <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" />
      : <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" strokeWidth="2.7" /></>}
  </svg>;
}

export function ShopScreen({ request, purchase, onPurchase, gold }: Props) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [revision, setRevision] = useState(0);
  const [catalogError, setCatalogError] = useState('');
  const [failure, setFailure] = useState('');
  const [selection, setSelection] = useState(requestedItem);
  const [group, setGroup] = useState<SkinGroup>(() => groupForItem(selection));
  const lastSkin = useRef<Partial<Record<SkinGroup, string>>>({ [groupForItem(selection)]: selection });
  const detailRef = useRef<HTMLElement>(null);
  const catalogRef = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<PurchaseReceipt>();
  const busyRef = useRef(false);
  const confirmationRef = useRef<HTMLDialogElement>(null);
  const purchaseTrigger = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const dialog = confirmationRef.current;
    if (!confirming || !dialog) return;
    dialog.showModal();
    dialog.focus();
    return () => dialog.close();
  }, [confirming]);

  function cancelConfirmation() {
    if (busyRef.current) return;
    setConfirming(null);
    setFailure('');
    window.requestAnimationFrame(() => purchaseTrigger.current?.focus());
  }

  useEffect(() => {
    const controller = new AbortController();
    request<Catalog>('/api/v1/shop', { signal: controller.signal }).then((next) => {
      if (!controller.signal.aborted) setCatalog(next);
    }, (error: unknown) => {
      if (!controller.signal.aborted) setCatalogError(errorMessage(error));
    });
    return () => controller.abort();
  }, [request, revision]);

  function reload() {
    setCatalog(null);
    setCatalogError('');
    setRevision((value) => value + 1);
  }

  async function confirm() {
    if (!confirming || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailure('');
    setReceipt(undefined);
    try {
      const bought = await purchase(confirming.id, confirming.price);
      setReceipt(bought);
      setCatalog((current) => current && ({ ...current, items: current.items.map((item) => item.id === bought.itemId ? { ...item, owned: true } : item) }));
      setConfirming(null);
      onPurchase();
    } catch (error) {
      const code = error instanceof RequestError ? error.code : undefined;
      switch (code) {
        case 'PRICE_CHANGED':
          setFailure('Giá đã thay đổi. Hãy xem giá mới và xác nhận lại.');
          setConfirming(null);
          reload();
          break;
        case 'INSUFFICIENT_GOLD':
          setFailure('Bạn chưa đủ vàng để mua vật phẩm này.');
          setConfirming(null);
          onPurchase();
          break;
        case 'COSMETIC_ALREADY_OWNED':
          setFailure('Vật phẩm đã có trong bộ sưu tập.');
          setConfirming(null);
          onPurchase();
          reload();
          break;
        case 'REQUEST_ID_CONFLICT':
          setFailure('Yêu cầu mua vừa thay đổi. Hãy xem lại lựa chọn.');
          setConfirming(null);
          reload();
          break;
        default:
          setFailure('Chưa xác nhận được giao dịch. Bạn có thể gửi lại yêu cầu mua này.');
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const skins = catalog?.items.filter((item) => item.slot === group) ?? [];
  const category = groups.find(({ key }) => key === group)!;
  const selected = skins.find((item) => item.id === selection) ?? skins[0];
  const purchased = catalog?.items.find((item) => item.id === receipt?.itemId);
  const goldGap = selected && gold !== undefined ? Math.max(0, selected.price - gold) : 0;

  function choose(item: Item) {
    setSelection(item.id);
    lastSkin.current[item.slot] = item.id;
    setFailure('');
    if (window.matchMedia('(max-width: 760px)').matches) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      detailRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
    }
  }

  function startPurchase(event: MouseEvent<HTMLButtonElement>, item: Item) {
    purchaseTrigger.current = event.currentTarget;
    setFailure('');
    setReceipt(undefined);
    setConfirming(item);
  }

  function card(item: Item) {
    return <button type="button" className="shop-preview" data-testid={`shop-item-${item.id}`}
      aria-pressed={selected?.id === item.id} onClick={() => choose(item)}>
      <span className="shop-thumb" aria-hidden="true" style={{ '--skin': item.colors.primary, '--skin-trim': item.colors.accent } as CSSProperties}>
        {item.slot === 'pawn' ? <PawnPortrait {...item.colors} shape={pawnShape(item.id)} />
          : item.slot === 'board' ? <MapCover id={item.id} /> : <span className="shop-die">⚄</span>}
      </span>
      <span className="shop-card-copy"><strong>{item.name}</strong><small>{item.description}</small></span>
      <span className="shop-card-price">{item.owned ? 'Đã sở hữu' : `${item.price} vàng`}</span>
    </button>;
  }

  return <section className="shop-screen" aria-label="Cửa hàng dùng vàng">
    <HubMenuTitle icon="shop" title="Cửa hàng" aside={<a href="/adventure?view=collection" className="quiet shop-collection">Bộ sưu tập ↗</a>}>
      Dùng vàng kiếm được sau mỗi ván để mở khóa ngoại hình. Skin không đổi luật đua.
    </HubMenuTitle>
    {receipt && <p className="success-note" data-testid="shop-result" data-item={receipt.itemId} data-price={receipt.price} role="status">
      Đã mua {purchased?.name ?? 'vật phẩm'}. <a href="/adventure?view=collection">Trang bị trong Bộ sưu tập</a>.
    </p>}
    {failure && !confirming && <p className="notice" data-testid="shop-error" role="alert">{failure}</p>}
    {!catalog ? catalogError ? <div className="shop-loading"><p className="notice" role="alert">{catalogError}</p><button className="quiet" onClick={reload}>Tải lại</button></div>
      : <p className="shop-loading" role="status">Đang tải cửa hàng…</p> : <div className="shop-layout">
      <div ref={catalogRef} className="shop-catalog">
        <div className="shop-groups" role="group" aria-label="Nhóm skin">
          {groups.map(({ key, title }) => <button type="button" key={key} data-testid={`shop-group-${key}`}
            aria-pressed={group === key} onClick={() => {
              if (key === group) return;
              setGroup(key);
              setSelection(lastSkin.current[key] ?? '');
              setFailure('');
            }}><ShopGlyph group={key} /><span>{title}</span></button>)}
        </div>
        <p className="shop-group-hint">{category.hint}</p>
        <ul className="shop-items" aria-label={category.title}>
          {skins.map((item) => <li key={item.id}>{card(item)}</li>)}
        </ul>
        {!skins.length && <p className="shop-empty">Chưa có skin trong nhóm này.</p>}
      </div>
      <aside ref={detailRef} className="shop-item-detail" aria-label="Xem trước vật phẩm" data-testid="shop-detail">
        {selected ? <>
          <header className="shop-detail-heading">
            <div><p>{slots[selected.slot]}</p><h2>{selected.name}</h2></div>
            <span className="shop-live-pill">Xem trước 3D</span>
            <button type="button" className="quiet shop-back-to-catalog" onClick={() => {
              catalogRef.current?.querySelector<HTMLButtonElement>('.shop-preview[aria-pressed="true"]')?.focus({ preventScroll: true });
              catalogRef.current?.scrollIntoView({ block: 'start' });
            }}>Đổi mẫu <span aria-hidden="true">↑</span></button>
          </header>
          <CosmeticPreview item={selected} showIdentity={false} />
          <div className="shop-detail-footer">
            <div><p>{selected.description}</p>{goldGap > 0 && !selected.owned && <small>Còn thiếu {goldGap} vàng</small>}</div>
            <button type="button" className="primary" data-testid={`shop-buy-${selected.id}`}
              disabled={selected.owned || busy || confirming !== null} onClick={(event) => startPurchase(event, selected)}>
              {selected.owned ? 'Đã sở hữu' : `Mua · ${selected.price} vàng`}
            </button>
          </div>
        </> : <p className="shop-empty">Chọn vật phẩm để xem trước.</p>}
      </aside>
    </div>}
    {confirming && <dialog ref={confirmationRef} className="shop-confirm" aria-labelledby="shop-confirm-title" tabIndex={-1} onCancel={(event) => {
      event.preventDefault();
      cancelConfirmation();
    }}>
      <h2 id="shop-confirm-title">Mua {confirming.name}?</h2>
      <p>Giá xác nhận <strong>{confirming.price} vàng</strong>{gold !== undefined && <> · Bạn có {gold} vàng</>}.</p>
      {failure && <p className="notice" data-testid="shop-error" role="alert">{failure}</p>}
      <div><button type="button" className="quiet" disabled={busy} onClick={cancelConfirmation}>Quay lại</button>
        <button type="button" className="primary" data-testid="shop-confirm" data-price={confirming.price} disabled={busy} onClick={() => void confirm()}>{busy ? 'Đang xử lý…' : failure ? 'Gửi lại yêu cầu' : 'Xác nhận mua'}</button></div>
    </dialog>}
  </section>;
}
