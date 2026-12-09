import { useState, type CSSProperties } from 'react';

const sparkCount = 40;
const randomBetween = (min: number, max: number) => min + Math.random() * (max - min);

export function PvpSparks() {
  const [sparks] = useState(() => Array.from({ length: sparkCount }, (_, index) => ({
    '--spark-x': `${(index + Math.random()) * 100 / sparkCount}%`,
    '--spark-drift': `${randomBetween(-28, 28)}vw`,
    '--spark-rise': `${randomBetween(32, 112)}vh`,
    '--spark-delay': `${randomBetween(8, 310)}ms`,
    '--spark-duration': `${randomBetween(790, 1770)}ms`,
    '--spark-size': `${randomBetween(2.5, 7.5)}px`,
    '--spark-angle': `${randomBetween(-80, 80)}deg`,
  }) as CSSProperties));

  return <div className="pvp-sparks">
    {sparks.map((style, index) => <span key={index} className="pvp-spark" style={style} />)}
  </div>;
}
