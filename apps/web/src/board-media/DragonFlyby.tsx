import { useEffect, useRef } from 'react';
import art from './dragon-flyby.webp';

const frameWidth = 772;
const frameHeight = 386;
const paintedWidth = 720;
const stripWidth = 16;
const cycle = 2800;

function riseAt(x: number, phase: number, height: number) {
  const progress = x / paintedWidth;
  const distanceFromHead = Math.max(0, 1 - progress / .83);
  const bodyWave = Math.sin(phase - progress * 2.9 * Math.PI) * distanceFromHead ** 1.25;
  const headBob = Math.sin(phase + .45) * (.015 + (progress - .83) * .018);
  return height * (.055 * bodyWave + headBob);
}

function paintDragon(ctx: CanvasRenderingContext2D, image: HTMLImageElement, elapsed?: number) {
  const scale = paintedWidth / image.naturalWidth;
  const height = image.naturalHeight * scale;
  const x = (frameWidth - paintedWidth) / 2, y = (frameHeight - height) / 2;

  ctx.resetTransform();
  ctx.clearRect(0, 0, frameWidth, frameHeight);
  if (elapsed === undefined) {
    ctx.drawImage(image, x, y, paintedWidth, height);
    return;
  }

  // Shear adjacent strips to meet edge-to-edge. Every visible pixel comes from
  // the same painting, including the scales, feet and tail.
  const phase = elapsed / cycle * 2 * Math.PI;
  let leftRise = riseAt(0, phase, height);
  for (let left = 0; left < paintedWidth; left += stripWidth) {
    const right = Math.min(left + stripWidth, paintedWidth);
    const rightRise = riseAt(right, phase, height);
    const width = right - left;
    const shear = (rightRise - leftRise) / width;
    ctx.setTransform(1, shear, 0, 1, x, y + leftRise - shear * left);
    ctx.drawImage(image, left / scale, 0, width / scale, image.naturalHeight, left, 0, width, height);
    leftRise = rightRise;
  }
  ctx.resetTransform();
}

export function DragonFlyby() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;

    const image = new Image();
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, elapsed = 0, previous = 0, visible = false, loaded = false;

    const tick = (now: number) => {
      elapsed = (elapsed + (previous ? Math.min(now - previous, 48) : 0)) % cycle;
      previous = now;
      paintDragon(ctx, image, elapsed);
      frame = requestAnimationFrame(tick);
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      previous = 0;
      if (!loaded) return;
      if (motion.matches) paintDragon(ctx, image);
      else if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(element);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    image.onload = () => {
      loaded = true;
      paintDragon(ctx, image);
      sync();
    };
    image.src = art;

    return () => {
      cancelAnimationFrame(frame);
      image.onload = null;
      observer.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return <canvas ref={canvas} className="scenic-actor-art" width={frameWidth} height={frameHeight} />;
}
