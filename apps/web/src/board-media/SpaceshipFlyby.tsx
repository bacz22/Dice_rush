import { useId } from 'react';

export function SpaceshipFlyby() {
  const glowId = useId();

  return (
    <svg className="scenic-actor-art" viewBox="0 0 240 106" aria-hidden="true">
      <defs>
        <linearGradient id={glowId} x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#a855f7" stopOpacity="0" />
          <stop offset=".55" stopColor="#9567ff" stopOpacity=".7" />
          <stop offset="1" stopColor="#55f6ff" />
        </linearGradient>
      </defs>
      <g className="scenic-ship-exhaust">
        <path d="M4 49 39 37 72 37 72 67 34 67Z" fill={`url(#${glowId})`} />
        <path d="m27 51 24-7 24 1v14l-27 1Z" fill="#94f7ff" opacity=".76" />
        <path d="m47 53 13-4h15v7H60Z" fill="#e9feff" />
        <path d="M12 39h19M24 68h17" stroke="#b38aff" strokeWidth="2" strokeLinecap="round" opacity=".7" />
      </g>
      <g stroke="#111832" strokeWidth="2" strokeLinejoin="round">
        <path d="M64 44 63 28 79 35 88 49Z" fill="#4b417e" />
        <path d="M111 48 88 14l26-1 45 28Z" fill="#5d56a3" />
        <path d="M89 14l25-1 34 21-36-5Z" fill="#a895f1" />
        <path d="m68 42 41-5 40-9 35 10 48 14-45 16-43 8-75-11Z" fill="#34365f" />
        <path d="m68 42 41-5 40-9 35 10 48 14-83 3-44 8Z" fill="#b6c7ed" />
        <path d="m103 44 47-13 42 10-46 11Z" fill="#707eb4" />
        <path d="m129 43 24-10 26 7-29 9Z" fill="#203e71" />
        <path d="m138 43 16-6 15 3-19 6Z" fill="#6df6fd" stroke="none" />
        <path d="m68 44 13 1 5 16-16 3-6-12Z" fill="#5762a0" />
        <path d="m68 48 8 1 3 9-9 2Z" fill="#7bfcff" stroke="none" />
        <path d="m119 58 30 3 36-2-65 34-27-4Z" fill="#555393" />
        <path d="m119 58 30 3-37 25-19 3Z" fill="#9899e6" />
        <path d="m108 86 52-22 25-5-65 34-27-4Z" fill="#353260" />
      </g>
      <path d="m179 52 32-1m-109 34 27-21" stroke="#57eff9" strokeWidth="2.5" strokeLinecap="round" />
      <path d="m94 20 12 2m51 53 11-5" stroke="#e486ff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
