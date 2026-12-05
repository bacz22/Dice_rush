import type { PawnShape } from './style-catalog';
export type PortraitPaint = { shape: PawnShape; primary: string; accent: string };

export function PawnPortrait({ shape, primary, accent }: PortraitPaint) {
  return <svg aria-hidden="true" className="pawn-portrait" viewBox="0 0 48 48">
    <path d="M4 40l5-8 15-5 15 5 5 8-4 5H8z" fill="#262338" stroke={accent} strokeOpacity=".46" />
    {shape === 'classic' ? <>
      <path d="M9 39l5-13 9-2 14 2 5 13-8 4H13z" fill={primary}/>
      <path d="M22 10l-1-7 10 2 3 9" fill="#ba526c"/>
      <path d="M13 20l2-8 9-5 10 5 2 8-5 8H18z" fill="#e9edf6" stroke="#4d3e46" strokeWidth="1.4"/>
      <path d="M15 17h19l-4 6-6 3-6-3z" fill="#363245"/>
      <path d="M7 28l8-2 8 3-2 10-6 5-6-5z" fill="#563a3c" stroke={accent} strokeWidth="1.6"/>
      <path d="M15 30l1.6 3.5 3.5 1.5-3.5 1.6L15 40l-1.6-3.4-3.4-1.6 3.4-1.5z" fill={accent}/>
    </> : shape === 'flame' ? <>
      <path d="M8 39l3-13 12-4 14 4 4 13-7 4H13z" fill={primary}/>
      <path d="M15 19h19v9l-5 6H19l-4-6z" fill="#dca786"/>
      <path d="M10 21l3-11L24 6l10 4 5 11z" fill={primary} stroke="#4d2931" strokeWidth="1.6"/>
      <path d="M9 21h30" stroke={accent} strokeWidth="2"/>
      <circle cx="25" cy="15" r="5" fill={accent} stroke="#4d2931" strokeWidth="1.4"/>
      <circle cx="19" cy="25" r="3" fill="#3a2838"/><circle cx="29" cy="25" r="3" fill="#3a2838"/>
      <path d="M9 30l5 6-3 7-5-6z" fill={accent}/>
    </> : shape === 'crystal' ? <>
      <path d="M5 39l10-14 10-1 15 3 3 12-9 4H12z" fill={primary}/>
      <path d="M11 23l5-10 8-9 9 5 6 14-8 9-8 1-8-4z" fill="#18594f" stroke={accent} strokeWidth="1.4"/>
      <path d="M15 22l9-6 11 6-5 7H21z" fill="#d6aa81"/>
      <path d="M14 22l9-10 12 9-10-2z" fill={primary}/>
      <path d="M11 27c-7 5-7 12 2 16M35 38l5-16" fill="none" stroke={accent} strokeWidth="2"/>
      <path d="M29 32l4 3-4 4-4-4z" fill={accent}/>
    </> : <>
      <path d="M9 39l7-15 13-2 9 12 2 6-7 3H14z" fill={primary}/>
      <path d="M17 20h15l-1 11-7 5-5-5z" fill="#f1d7be"/>
      <path d="M18 25l6 3 7-3-1 10-6 4-6-5z" fill="#e5deec"/>
      <path d="M8 21l8-5 4-12 8-2-1 5 8 10 6 5-9 3-17-1z" fill="#56478f" stroke={accent} strokeWidth="1.45"/>
      <path d="M40 40l1-16" stroke={accent} strokeWidth="1.7"/><path d="M41 14l4 5-4 6-4-6z" fill={accent}/>
      <path d="M24 13l1.5 2.4 2.6.9-2.6.9L24 20l-1.2-2.8-2.7-.9 2.7-.9z" fill={accent}/>
    </>}
  </svg>;
}
