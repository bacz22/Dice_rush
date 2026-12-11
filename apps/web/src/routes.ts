export const MAIN_LOBBY_PATH = '/?view=modes';
export const PVE_PATH = '/pve';
export const PVP_PATH = '/pvp';
export const ADMIN_PATH = '/admin';

export function isAdminPath(path: string) {
  return path === ADMIN_PATH || path.startsWith(`${ADMIN_PATH}/`);
}
export type LobbyModePath = typeof PVE_PATH | typeof PVP_PATH;

export function isLobbyModePath(path: string): path is LobbyModePath {
  return path === PVE_PATH || path === PVP_PATH;
}
export const LOBBY_INVENTORY_PANEL = 'inventory';
export const LOBBY_SHOP_PANEL = 'shop';
export const LOBBY_QUESTS_PANEL = 'quests';
export const LOBBY_ACHIEVEMENTS_PANEL = 'achievements';
