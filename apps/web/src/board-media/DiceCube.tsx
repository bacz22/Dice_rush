import './dice-drop.css';

const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
const sides = [
  { name: 'front', value: 1 }, { name: 'top', value: 2 }, { name: 'right', value: 3 },
  { name: 'left', value: 4 }, { name: 'bottom', value: 5 }, { name: 'back', value: 6 },
] as const;

export function DiceCube() {
  return <div className="dice-drop-cube" aria-hidden="true">
    {sides.map(({ name, value }) => <span key={name} className={`dice-drop-face face-${name}`}>
      {Array.from({ length: 9 }, (_, i) => <i key={i} className={pips[value].includes(i) ? 'lit' : ''} />)}
    </span>)}
  </div>;
}
