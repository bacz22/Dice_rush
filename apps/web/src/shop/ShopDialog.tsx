import type { Requester } from '../api';
import { HubDialog } from '../adventure/HubDialog';
import type { Wallet } from '../adventure/types';
import { useResource } from '../adventure/useResource';
import type { PurchaseReceipt } from './checkout';
import { ShopHub } from './ShopHub';
import { ShopScreen } from './ShopScreen';

export function ShopDialog({ request, playerId, purchase, itemId, onPurchase, onOpenInventory, onClose }: {
  request: Requester; playerId: string; purchase: (itemId: string, price: number) => Promise<PurchaseReceipt>;
  itemId?: string; onPurchase: () => void; onOpenInventory: () => void; onClose: () => void;
}) {
  const wallet = useResource<Wallet>('/api/v1/wallet', request, playerId);
  function refresh() {
    wallet.reload();
    onPurchase();
  }

  return <HubDialog className="shop-hub-dialog" title="Cửa hàng" icon="shop" onClose={onClose}
    actions={<button type="button" aria-haspopup="dialog" className="quiet shop-collection" onClick={onOpenInventory}>Túi đồ</button>}>
    <ShopHub request={request} playerId={playerId} jumpToSkins={Boolean(itemId)} onPurchase={refresh}
      skins={<ShopScreen request={request} gold={wallet.data?.gold} purchase={purchase} itemId={itemId} onPurchase={refresh} onOpenInventory={onOpenInventory} />} />
  </HubDialog>;
}
