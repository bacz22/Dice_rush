export const MAIN_LOBBY_PATH = '/?view=modes';
export const PVE_PATH = '/pve';
export const PVP_PATH = '/pvp';
export const ADMIN_PATH = '/admin';
// Stage-based Adventure (GDD §5) lives in the PvE lobby next to Solo and Chaos.
export const PVE_ADVENTURE_PATH = '/pve/adventure';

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

/** Screens the web app renders; any other path falls back to the lobby. */
const knownPaths = new Set(['/', '/adventure', '/play', PVE_PATH, PVP_PATH, PVE_ADVENTURE_PATH]);

/** Lobby panels that the retired Adventure dashboard's `?view=` tabs map onto. */
const legacyPanels: Record<string, string | null> = {
  collection: LOBBY_INVENTORY_PANEL,
  shop: LOBBY_SHOP_PANEL,
  quests: LOBBY_QUESTS_PANEL,
  achievements: LOBBY_ACHIEVEMENTS_PANEL,
  // The lobby has no profile panel; the account button sits on the mode screen.
  profile: null,
};

function openLobbyPanel(url: URL, panel: string | null) {
  const item = panel === LOBBY_SHOP_PANEL ? url.searchParams.get('item') : null;
  url.pathname = '/';
  url.search = '';
  url.searchParams.set('view', 'modes');
  if (panel) url.searchParams.set('panel', panel);
  if (item) url.searchParams.set('item', item);
}

/**
 * Maps old and alias URLs onto the current screens. The retired Adventure dashboard
 * (`/adventure?view=map|quests|achievements|shop|profile`) now points at the PvE
 * Adventure screen or a lobby panel; `/adventure` without a view stays the Journey.
 */
export function canonicalUrl(href: string) {
  const url = new URL(href);
  const path = url.pathname.replace(/\/$/, '') || '/';
  const view = url.searchParams.get('view');
  if (isAdminPath(path)) return url.href;
  if (path === '/preview/sanh') url.pathname = '/';
  else if (path === '/multiplayer') url.pathname = PVP_PATH;
  else if (!knownPaths.has(path)) {
    url.pathname = '/';
    url.search = '';
    return url.href;
  }
  const current = url.pathname.replace(/\/$/, '') || '/';
  if ((current === '/' || current === '/adventure') && view !== null) {
    if (view === 'map') {
      const resume = url.searchParams.get('resume') === '1';
      url.pathname = PVE_ADVENTURE_PATH;
      url.search = '';
      if (resume) url.searchParams.set('resume', '1');
    } else if (view === 'adventure') {
      // `?view=adventure` has always opened the Journey, not the stage map.
      url.pathname = '/adventure';
      url.searchParams.delete('view');
    } else if (Object.prototype.hasOwnProperty.call(legacyPanels, view)) openLobbyPanel(url, legacyPanels[view]);
    else if (current === '/adventure' && (view === 'lobby' || view === 'modes')) {
      url.pathname = '/';
      if (view === 'lobby') url.searchParams.delete('view');
    } else if (current === '/adventure') url.searchParams.delete('view');
  }
  return url.href;
}
