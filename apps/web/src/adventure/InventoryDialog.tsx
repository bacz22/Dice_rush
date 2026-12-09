import { HubDialog } from './HubDialog';
import { CollectionScreen } from './Screens';
import type { Cosmetic, Inventory } from './types';
import './inventory-dialog.css';

type InventoryDialogProps = {
  inventory?: Inventory;
  failure: string;
  reload: () => void;
  equip: (item: Cosmetic) => void;
  busy: boolean;
  feedback?: { message: string; failed: boolean };
  onOpenShop?: (itemId: string) => void;
  onClose: () => void;
};

export function InventoryDialog({ inventory, failure, reload, equip, busy, feedback, onOpenShop, onClose }: InventoryDialogProps) {
  const owned = inventory?.items.filter((item) => item.owned).length;
  return <HubDialog className="inventory-dialog" title="Túi đồ" icon="collection" onClose={onClose}
    subtitle={owned === undefined ? undefined : `${owned} đã sở hữu`}>
    {feedback && <p className="inventory-dialog-feedback" data-failed={feedback.failed} role={feedback.failed ? 'alert' : 'status'}>{feedback.message}</p>}
    {inventory ? <CollectionScreen inventory={inventory} equip={equip} busy={busy} onOpenShop={onOpenShop} />
      : failure ? <div className="inventory-dialog-resource"><p role="alert">{failure}</p><button type="button" className="quiet" onClick={reload}>Thử lại</button></div>
        : <p className="inventory-dialog-resource" role="status">Đang tải túi đồ…</p>}
  </HubDialog>;
}
