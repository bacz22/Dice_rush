import type { Requester } from '../api';
import { HubDialog } from '../adventure/HubDialog';
import { ShopHub } from './ShopHub';
import './journey-vip-dialog.css';

export function JourneyVipDialog({ request, playerId, onPurchase, onClose }: {
  request: Requester; playerId: string; onPurchase: () => void; onClose: () => void;
}) {
  return <HubDialog className="journey-vip-dialog" title="Nạp VIP" icon="shop" subtitle="Giao dịch mô phỏng" onClose={onClose}>
    <ShopHub request={request} playerId={playerId} onPurchase={onPurchase} vipOnly />
  </HubDialog>;
}
