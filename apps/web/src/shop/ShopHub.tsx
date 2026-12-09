import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import type { ShopAction, ShopActionReceipt, ShopBannerId, ShopBannerItem, ShopHubCatalog, ShopHubOffer, ShopProductId, ShopReward } from '@dice-rush/shared-types';
import { newRequestId, RequestError, type Requester } from '../api';
import { useResource } from '../adventure/useResource';
import { DiceCube } from '../board-media/DiceCube';
import { PawnPortrait } from '../board-media/PawnPortrait';
import { pawnShape } from '../board-media/style-catalog';
import './shop-hub.css';

type ActionSection = 'gacha' | 'resources' | 'pass';

function actionSection(action: ShopAction): ActionSection {
  if (action.kind === 'draw') return 'gacha';
  return action.productId === 'adventure-pass' ? 'pass' : 'resources';
}

const bannerNames = { pawn: 'Nhân vật', dice: 'Xúc xắc' } satisfies Record<ShopBannerId, string>;
const offerCopy = {
  'ad-dice': { name: 'Quảng cáo thưởng', description: 'Nhận xúc xắc để tiếp tục hành trình Adventure.', action: 'Xem quảng cáo' },
  'gold-demo': { name: 'Gói vàng', description: 'Vàng dùng để quay gacha hoặc mua skin trực tiếp.', action: 'Nạp thử' },
  'vip-demo': { name: 'VIP', description: 'Mở tùy chọn tự tung xúc xắc và trình diễn tốc độ ×2 trong Adventure.', action: 'Mở khóa VIP' },
  'adventure-pass': { name: 'Adventure Pass', description: 'Mở quyền sở hữu Pass của mùa thử nghiệm.', action: 'Mua Pass' },
} satisfies Record<ShopProductId, { name: string; description: string; action: string }>;

const actionErrors: Record<string, string> = {
  INVALID_SHOP_ACTION: 'Lựa chọn này không còn khả dụng.',
  REQUEST_ID_CONFLICT: 'Yêu cầu đã thay đổi. Hãy kiểm tra lại lựa chọn.',
  PRICE_CHANGED: 'Giá đã thay đổi. Hãy chọn lại sau khi kiểm tra giá mới.',
  INSUFFICIENT_GOLD: 'Bạn chưa đủ vàng cho lượt quay này.',
  DICE_FULL: 'Ví xúc xắc đã đầy.',
  OFFER_LIMIT_REACHED: 'Bạn đã dùng hết lượt của ưu đãi này.',
  OFFER_ALREADY_CLAIMED: 'Ưu đãi này đã được mở cho tài khoản của bạn.',
};

const format = new Intl.NumberFormat('vi-VN');
const probability = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 2 });
const catalogUrl = '/api/v1/shop/hub';
type PendingAction = { action: ShopAction; requestId: string };

function storageKey(playerId: string) {
  return `dice-rush:shop-pending:${playerId}`;
}

function readPending(playerId?: string): PendingAction | null {
  if (!playerId) return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey(playerId)) ?? 'null') as PendingAction | null;
    if (typeof value?.requestId !== 'string' || !value.action) return null;
    const { action } = value;
    if (action.kind === 'redeem' && Object.hasOwn(offerCopy, action.productId)) return value;
    if (action.kind === 'draw' && Object.hasOwn(bannerNames, action.bannerId) &&
      (action.count === 1 || action.count === 10) && Number.isSafeInteger(action.expectedPrice)) return value;
  } catch {
    // This browser may block session storage.
  }
  return null;
}

function persistPending(playerId: string | undefined, value: PendingAction | null) {
  if (!playerId) return;
  try {
    if (value) sessionStorage.setItem(storageKey(playerId), JSON.stringify(value));
    else sessionStorage.removeItem(storageKey(playerId));
  } catch {
    // In-memory retries remain available while the shop is open.
  }
}

function ItemArt({ item, banner }: { item: ShopBannerItem; banner: ShopBannerId }) {
  if (banner === 'pawn') return <PawnPortrait {...item.colors} shape={pawnShape(item.id)} />;
  const palette = { '--dice-skin': item.colors.primary, '--dice-mark': item.colors.accent } as CSSProperties;
  return <div className="shop-hub-die" style={palette}><DiceCube /></div>;
}

function GachaBanner({ banner, catalog, disabled, choose }: {
  banner: ShopHubCatalog['banners'][number]; catalog: ShopHubCatalog; disabled: boolean;
  choose: (event: MouseEvent<HTMLButtonElement>, action: ShopAction) => void;
}) {
  return <article className="shop-hub-banner" data-banner={banner.id}>
    <div className="shop-hub-banner-art" aria-hidden="true">
      <div className="shop-hub-art-ring" />
      {banner.items.slice(0, 3).map((item) => <div className="shop-hub-art-item" key={item.id}>
        <ItemArt item={item} banner={banner.id} />
      </div>)}
    </div>
    <div className="shop-hub-banner-copy">
      <h3>{bannerNames[banner.id]}</h3>
      <div className="shop-hub-draw-buttons">
        {([1, 10] as const).map((count) => <button type="button" key={count} data-testid={`shop-draw-${banner.id}-${count}`}
          className="shop-hub-button" data-accent={count === 10} disabled={disabled || !banner.items.length}
          aria-label={`Quay ${bannerNames[banner.id]} ×${count} · ${format.format(catalog.prices[count])} vàng`}
          onClick={(event) => choose(event, { kind: 'draw', bannerId: banner.id, count, expectedPrice: catalog.prices[count] })}>
          <span>Quay ×{count}</span><span className="shop-hub-amount"><span className="shop-hub-coin" aria-hidden="true" />{format.format(catalog.prices[count])}</span>
        </button>)}
      </div>
      <details className="shop-hub-odds">
        <summary>Vật phẩm và tỷ lệ</summary>
        <ul>{banner.items.map((item) => <li key={item.id}><span>{item.name}</span><strong>{probability.format(1 / banner.items.length)}</strong></li>)}</ul>
        <p>Mỗi lượt quay độc lập. Vật phẩm trùng tự đổi thành {format.format(catalog.duplicateGold)} vàng.</p>
      </details>
    </div>
  </article>;
}

function OfferCard({ offer, catalog, disabled, choose }: {
  offer: ShopHubOffer; catalog: ShopHubCatalog; disabled: boolean;
  choose: (event: MouseEvent<HTMLButtonElement>, action: ShopAction) => void;
}) {
  const copy = offerCopy[offer.id];
  const ad = offer.id === 'ad-dice';
  const full = ad && catalog.wallet.dice >= catalog.wallet.diceCap;
  const available = !offer.owned && offer.remaining > 0 && !full;
  return <article className="shop-hub-offer" data-offer={offer.id}>
    <span className="shop-hub-offer-icon" aria-hidden="true">
      {ad ? <span className="shop-hub-play" /> : offer.id === 'gold-demo' ? <span className="shop-hub-coin" /> : offer.id === 'vip-demo' ? '×2' : 'PASS'}
    </span>
    <h3>{copy.name}</h3>
    <p>{copy.description}</p>
    <div className="shop-hub-offer-value">
      {ad ? <><strong>+{offer.amount} xúc xắc</strong><span>{offer.remaining}/{offer.limit} lượt hôm nay (UTC)</span></>
        : offer.id === 'gold-demo' ? <><strong>+{format.format(offer.amount ?? 0)} vàng</strong><span>Một lần mỗi tài khoản</span></> : null}
    </div>
    <button type="button" className="shop-hub-button" data-accent data-testid={`shop-offer-${offer.id}`} disabled={!available || disabled}
      onClick={(event) => choose(event, { kind: 'redeem', productId: offer.id })}>
      {offer.owned ? 'Đã sở hữu' : full ? 'Ví đã đầy' : !offer.remaining ? ad ? 'Hết lượt hôm nay' : 'Đã nhận' : copy.action}
    </button>
  </article>;
}

function resultGroups(rewards: ShopReward[]) {
  const groups = new Map<string, { reward: Extract<ShopReward, { kind: 'cosmetic' }>; count: number; compensation: number }>();
  for (const reward of rewards) {
    if (reward.kind !== 'cosmetic') continue;
    const key = `${reward.item.id}:${reward.duplicate}`;
    const prior = groups.get(key);
    if (prior) {
      prior.count += 1;
      prior.compensation += reward.compensation;
    } else groups.set(key, { reward, count: 1, compensation: reward.compensation });
  }
  return [...groups.entries()];
}

function ShopResult({ receipt, close }: { receipt: ShopActionReceipt; close: () => void }) {
  const { action, rewards } = receipt;
  return <section className="shop-hub-result" data-testid="shop-action-result" role="status">
    <header><h3>{action.kind === 'draw' ? `Kết quả ×${action.count}` : 'Đã nhận'}</h3>
      <button type="button" className="shop-hub-button shop-hub-dismiss" aria-label="Đóng kết quả" onClick={close}>×</button>
    </header>
    {action.kind === 'draw' ? <ul className="shop-hub-rewards">{resultGroups(rewards).map(([key, { reward, count, compensation }]) =>
      <li key={key}>
        <ItemArt item={reward.item} banner={action.bannerId} />
        <div><strong>{reward.item.name} ×{count}</strong>
          <span>{reward.duplicate ? `Trùng · +${format.format(compensation)} vàng` : 'Mới · Đã thêm vào Túi đồ'}</span>
        </div>
      </li>)}
    </ul> : <p>{rewards.map((reward) => reward.kind === 'entitlement' ? `${offerCopy[reward.productId].name} đã mở khóa.`
      : reward.kind === 'cosmetic' ? reward.item.name
        : `+${format.format(reward.amount)} ${reward.kind === 'gold' ? 'vàng' : 'xúc xắc'}`).join(' · ')}</p>}
  </section>;
}

export function ShopHub({ request, onPurchase, skins, jumpToSkins = false, playerId, vipOnly = false }: {
  request: Requester; onPurchase: () => void; skins?: ReactNode; jumpToSkins?: boolean; playerId?: string; vipOnly?: boolean;
}) {
  const [pending, setPending] = useState(() => readPending(playerId));
  const [confirming, setConfirming] = useState<ShopAction | null>(null);
  const [receipt, setReceipt] = useState<ShopActionReceipt | null>(null);
  const [notice, setNotice] = useState('');
  const [noticeSection, setNoticeSection] = useState<ActionSection>('gacha');
  const [sending, setSending] = useState(false);
  const [adReady, setAdReady] = useState(false);
  const { data, failure, reload, setData } = useResource<ShopHubCatalog>(catalogUrl, request, playerId);
  const confirmation = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const gachaHeading = useRef<HTMLHeadingElement>(null);
  const skinsSection = useRef<HTMLElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const titleId = useId();
  const ad = confirming?.kind === 'redeem' && confirming.productId === 'ad-dice';
  const catalogSettled = Boolean(data || failure);

  useLayoutEffect(() => {
    if (jumpToSkins && catalogSettled) skinsSection.current?.scrollIntoView({ block: 'start' });
  }, [jumpToSkins, catalogSettled]);

  useLayoutEffect(() => {
    if (!confirming) feedbackRef.current?.scrollIntoView({ block: 'nearest' });
  }, [confirming, notice, receipt]);

  useEffect(() => {
    const dialog = confirmation.current;
    if (!dialog || !confirming) return;
    dialog.showModal();
    return () => dialog.close();
  }, [confirming]);

  useEffect(() => {
    if (!ad || pending) return;
    const interval = window.setTimeout(() => setAdReady(true), 2000);
    return () => window.clearTimeout(interval);
  }, [ad, pending]);

  function choose(event: MouseEvent<HTMLButtonElement>, action: ShopAction) {
    trigger.current = event.currentTarget;
    setNotice('');
    setNoticeSection(actionSection(action));
    setAdReady(false);
    setConfirming(action);
  }

  function closeConfirmation() {
    setConfirming(null);
    window.requestAnimationFrame(() => {
      const opener = trigger.current;
      const target = opener?.isConnected && !opener.disabled ? opener : feedbackRef.current ?? gachaHeading.current;
      target?.focus({ preventScroll: true });
    });
  }

  async function submit() {
    if (!confirming || inFlight.current || (ad && !adReady && !pending)) return;
    inFlight.current = true;
    const operation = pending ?? { action: confirming, requestId: newRequestId() };
    setPending(operation);
    persistPending(playerId, operation);
    setSending(true);
    setNotice('');
    setReceipt(null);
    try {
      const result = await request<ShopActionReceipt>('/api/v1/shop/actions', {
        method: 'POST', body: JSON.stringify({ requestId: operation.requestId, ...operation.action }),
      });
      setPending(null);
      persistPending(playerId, null);
      setReceipt(result);
      if (data) {
        const entitlements = result.rewards.flatMap((reward) => reward.kind === 'entitlement' ? [reward.productId] : []);
        setData({ ...data, offers: data.offers.map((offer) => entitlements.some((id) => id === offer.id)
          ? { ...offer, owned: true, remaining: 0 } : offer), wallet: { ...data.wallet, gold: result.gold, dice: result.dice } });
      }
      closeConfirmation();
      reload();
      onPurchase();
    } catch (error) {
      if (error instanceof RequestError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        setPending(null);
        persistPending(playerId, null);
        setNotice(actionErrors[error.code ?? ''] ?? error.message);
        closeConfirmation();
        reload();
        onPurchase();
      } else setNotice('Chưa xác nhận được giao dịch. Hãy gửi lại cùng yêu cầu.');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  const blocked = sending || pending !== null;
  const confirmingOffer = confirming?.kind === 'redeem' && offerCopy[confirming.productId];
  const feedbackSection = receipt ? actionSection(receipt.action) : noticeSection;
  const feedback = !confirming && (receipt || notice) && <div ref={feedbackRef} tabIndex={-1}>
    {receipt ? <ShopResult receipt={receipt} close={() => setReceipt(null)} />
      : <p className="shop-hub-message" data-error role="alert">{notice}</p>}
  </div>;
  const catalogMessage = <div className="shop-hub-message" role={failure ? 'alert' : 'status'}>
    <span>{failure ? 'Chưa tải được ưu đãi Cửa hàng.' : 'Đang tải Cửa hàng…'}</span>
    {failure && <button type="button" className="shop-hub-button" onClick={reload}>Tải lại</button>}
  </div>;
  const vipOffer = vipOnly ? data?.offers.find((offer) => offer.id === 'vip-demo') : undefined;

  return <div className="shop-hub">
    {pending && !confirming && <div className="shop-hub-message" role="status">
      {vipOnly && (pending.action.kind !== 'redeem' || pending.action.productId !== 'vip-demo')
        ? <span>Hãy hoàn tất giao dịch đang chờ trong Cửa hàng trước khi mở VIP.</span>
        : <>
          <span>Có một yêu cầu chưa xác nhận.</span>
          <button type="button" className="shop-hub-button" onClick={(event) => choose(event, pending.action)}>Gửi lại yêu cầu</button>
        </>}
    </div>}
    {vipOnly ? <>
      {feedback}
      {data ? (vipOffer ? <OfferCard offer={vipOffer} catalog={data} disabled={blocked} choose={choose} />
        : <p className="shop-hub-message" role="status">Ưu đãi VIP hiện tạm đóng.</p>) : catalogMessage}
    </> : <>
    <section className="shop-hub-section" data-testid="shop-hub-section-gacha" aria-label="Gacha">
      <header className="shop-hub-section-heading">
        <h2 ref={gachaHeading} tabIndex={-1}>Gacha</h2>
        {data && <span className="shop-hub-balance shop-hub-amount" data-testid="shop-hub-gold"
          role="status" aria-label={`${format.format(data.wallet.gold)} vàng`}>
          <span className="shop-hub-coin" aria-hidden="true" />{format.format(data.wallet.gold)}
        </span>}
      </header>
      {feedbackSection === 'gacha' && feedback}
      {data ? <div className="shop-hub-banners">
        {data.banners.map((banner) => <GachaBanner key={banner.id} banner={banner} catalog={data} disabled={blocked} choose={choose} />)}
      </div> : catalogMessage}
    </section>
    {data && <>
      <section className="shop-hub-section" data-testid="shop-hub-section-resources" aria-label="Tài nguyên">
        <header className="shop-hub-section-heading"><h2>Tài nguyên</h2><span>Giao dịch mô phỏng</span></header>
        {feedbackSection === 'resources' && feedback}
        <div className="shop-hub-offers">
          {data.offers.filter((offer) => offer.id !== 'adventure-pass').map((offer) =>
            <OfferCard key={offer.id} offer={offer} catalog={data} disabled={blocked} choose={choose} />)}
        </div>
      </section>
      <section className="shop-hub-section" data-testid="shop-hub-section-pass" aria-label="Pass">
        <header className="shop-hub-section-heading"><h2>Pass</h2><span>Giao dịch mô phỏng</span></header>
        {feedbackSection === 'pass' && feedback}
        <div className="shop-hub-offers" data-shop-category="pass">
          {data.offers.filter((offer) => offer.id === 'adventure-pass').map((offer) =>
            <OfferCard key={offer.id} offer={offer} catalog={data} disabled={blocked} choose={choose} />)}
        </div>
      </section>
    </>}
    <section className="shop-hub-section" ref={skinsSection} data-testid="shop-hub-section-skins" aria-label="Skin">
      <header className="shop-hub-section-heading"><h2>Skin</h2></header>
      {skins}
    </section>
    </>}
    {confirming && <dialog className="shop-hub-confirm" ref={confirmation} aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault();
      if (!inFlight.current) closeConfirmation();
    }}>
      <h2 id={titleId}>{confirming.kind === 'draw' ? `Quay ×${confirming.count} · ${bannerNames[confirming.bannerId]}` : confirmingOffer && confirmingOffer.action}</h2>
      {confirming.kind === 'draw' ? <p>Chi phí <strong>{format.format(confirming.expectedPrice)} vàng</strong>{data && <> · Bạn có {format.format(data.wallet.gold)} vàng</>}.</p>
        : ad ? <p role="status">{adReady || pending ? 'Đã hoàn tất xem quảng cáo mô phỏng.' : 'Đang xem quảng cáo mô phỏng…'}</p>
          : <p>Xác nhận giao dịch mô phỏng cho {confirmingOffer && confirmingOffer.name}.</p>}
      {notice && <p className="shop-hub-confirm-error" role="alert">{notice}</p>}
      <footer>
        <button type="button" className="shop-hub-button" disabled={sending} onClick={closeConfirmation}>Quay lại</button>
        <button type="button" className="shop-hub-button" data-accent data-testid="shop-action-confirm"
          disabled={sending || (ad && !adReady && !pending)} onClick={() => void submit()}>
          {sending ? 'Đang xử lý…' : pending ? 'Gửi lại yêu cầu' : ad ? 'Nhận xúc xắc' : confirming.kind === 'draw' ? 'Xác nhận quay' : 'Xác nhận'}
        </button>
      </footer>
    </dialog>}
  </div>;
}
