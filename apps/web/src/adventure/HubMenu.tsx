import type { ReactNode } from 'react';
import './hub-menu.css';

const paths = {
  lobby:'m3 11 9-7 9 7v9h-6v-6H9v6H3z',
  adventure:'m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15m6-12v15',
  quests:'M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 12l2 2 5-5 M8 17h8',
  achievements:'M8 4h8v7a4 4 0 0 1-8 0z M8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4 M12 15v5m-4 1h8',
  collection:'m4 8 8-4 8 4v11H4z M4 8l8 4 8-4m-8 4v7 M8 6l8 4',
  shop:'M4 10v10h16V10 M3 10l2-6h14l2 6c-1.7 2-3.3 2-5 0-1.3 2-2.7 2-4 0-1.3 2-2.7 2-4 0-1.7 2-3.3 2-5 0z M10 20v-5h4v5',
  profile:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 21v-2c0-3 3-5 7-5s7 2 7 5v2',
  multiplayer:'M5 21V4m0 1h14l-3 4 3 4H5',
} as const;
export type HubIconName = keyof typeof paths;

export function HubIcon({ name }: { name: HubIconName }) {
  return <svg className="hub-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

export function HubMenuTitle({ icon, title, children, aside }: { icon: HubIconName; title: string; children?: ReactNode; aside?: ReactNode }) {
  return <header className="hub-menu-title" data-menu-tone={icon}>
    <span className="hub-title-icon"><HubIcon name={icon} /></span>
    <div className="hub-title-copy"><h1>{title}</h1>{children && <p>{children}</p>}</div>
    {aside && <div className="hub-title-aside">{aside}</div>}
  </header>;
}
