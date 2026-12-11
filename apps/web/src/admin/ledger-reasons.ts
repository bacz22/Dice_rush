// Vietnamese labels for wallet ledger reason codes shown in the admin console.
// A reason may carry a detail after ':' (e.g. SHOP_PURCHASE:board-tet); unknown codes fall back to the raw code.

const LABELS: Record<string, string> = {
  ADMIN_ADJUST: 'Admin điều chỉnh',
  ADMIN_GOLD_ADJUSTMENT: 'Admin điều chỉnh Gold',
  ACHIEVEMENT: 'Thưởng thành tựu',
  ACHIEVEMENT_FRAME_DUPLICATE: 'Quy đổi khung trùng (thành tựu)',
  ADVENTURE_START: 'Bắt đầu màn Adventure',
  ADVENTURE_WIN: 'Thắng màn Adventure',
  ADVENTURE_PARTICIPATION: 'Tham gia màn Adventure',
  DEMO_MATCH_COMPLETED: 'Hoàn thành trận demo',
  MULTIPLAYER_MATCH_COMPLETED: 'Hoàn thành trận nhiều người',
  JOURNEY_MAP_WIN: 'Thắng bản đồ Hành trình',
  JOURNEY_PICKUP: 'Nhặt vật phẩm Hành trình',
  JOURNEY_ROLL: 'Đổ xúc xắc Hành trình',
  DAILY_QUEST: 'Nhiệm vụ ngày',
  WEEKLY_QUEST: 'Nhiệm vụ tuần',
  DICE_REGEN: 'Hồi xúc xắc',
  ENERGY_REGEN: 'Hồi năng lượng',
  PROFILE_NAME_CHANGE: 'Đổi tên hiển thị',
  SHOP_PURCHASE: 'Mua trong cửa hàng',
  SHOP_DRAW: 'Quay thưởng cửa hàng',
  SHOP_DRAW_DUPLICATE: 'Quy đổi vật phẩm quay trùng',
  SHOP_AD_DICE: 'Xem quảng cáo nhận xúc xắc',
  SHOP_DEMO_TOPUP: 'Nạp thử (demo)',
};

export function ledgerReason(reason: string): { label: string; detail: string | null } {
  const split = reason.indexOf(':');
  const code = split >= 0 ? reason.slice(0, split) : reason;
  const detail = split >= 0 ? reason.slice(split + 1) || null : null;
  return { label: LABELS[code] ?? code, detail };
}
