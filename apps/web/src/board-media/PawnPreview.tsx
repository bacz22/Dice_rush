import { Canvas, useThree } from '@react-three/fiber';
import { OrthographicCamera } from 'three';
import { Component, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { PawnImpact, pawnSignature } from './PawnImpact';
import { ImpactIcon } from './TileImpactLayer';
import { impactStyle } from './tile-impacts';
import { DioramaPawn } from './DioramaPawn';
import { PawnPortrait, type PortraitPaint } from './PawnPortrait';

class PreviewBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const tileY = .70;

function PreviewCamera() {
  const camera = useThree((state) => state.camera);
  const { width, height } = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    if (!(camera instanceof OrthographicCamera) || !width || !height) return;
    camera.lookAt(0, 0, 0);
    camera.zoom = Math.min(164, height * .57, width * .51);
    // Project the pawn's ground point onto the same stage coordinate as the tile.
    // Keep the Canvas layout box unscaled so it measures the actual viewport.
    camera.setViewOffset(width, height, 0, (.5 - tileY) * height, width, height);
    camera.updateMatrixWorld();
    invalidate();
  }, [camera, width, height, invalidate]);
  return null;
}

const previewTiles = [
  { kind: 'BOOST', label: 'Tăng tốc' },
  { kind: 'TRAP', label: 'Bẫy' },
  { kind: 'COIN', label: 'Xu' },
  { kind: 'MYSTERY', label: 'Bí ẩn' },
] as const;
type PreviewTile = (typeof previewTiles)[number]['kind'];

export function PawnPreview({ name, detail, paint, showIdentity }: { name: string; detail: string; paint: PortraitPaint; showIdentity: boolean }) {
  const [side, setSide] = useState(false);
  const [trial, setTrial] = useState<{ kind: PreviewTile; replay: number }>({ kind: 'BOOST', replay: 0 });
  const model = useRef<HTMLDivElement>(null);
  const signature = pawnSignature[paint.shape];
  const tone = impactStyle[trial.kind].color;
  useLayoutEffect(() => {
    if (!trial.replay || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const motion = model.current?.animate?.([
      { transform: 'translateY(0)' },
      { transform: 'translateY(-25px)', offset: .46 },
      { transform: 'translateY(0)', offset: .81 },
      { transform: 'translateY(0)' },
    ], { duration: 258, easing: 'ease-out' });
    return () => motion?.cancel();
  }, [trial]);
  const fallback = <div className="pawn-preview-fallback"><PawnPortrait {...paint} /></div>;
  return <section className="pawn-preview" data-testid="pawn-preview" data-preview-shape={paint.shape} aria-label="Xem trước quân cờ">
    <div className="pawn-preview-stage" data-testid="pawn-preview-stage" data-preview-angle={side ? 'side' : 'front'}
      style={{ '--pawn-tile-y': `${tileY * 100}%` } as CSSProperties} aria-hidden="true">
      <div className="pawn-demo-platform" style={{ '--demo-tile': tone } as CSSProperties} />
      <div className="pawn-demo-model" ref={model}><PreviewBoundary fallback={fallback}>
        <Canvas orthographic frameloop="demand" gl={{ antialias: true, alpha: true }}
          camera={{ position: [-1.45, 1.05, -2.05], near: .1, far: 20 }} dpr={[1, 1.7]}
          fallback={fallback}>
          <ambientLight intensity={1.55} color="#f5ebff" />
          <directionalLight position={[-2, 3, -1.6]} intensity={3.35} color="#fff0dd" />
          <directionalLight position={[2.5, 1.2, 2]} intensity={2.05} color="#b4cfff" />
          <PreviewCamera />
          <DioramaPawn {...paint} turn={side ? -.98 : 0} />
        </Canvas>
      </PreviewBoundary></div>
      <div className="pawn-demo-marker" style={{ '--demo-tile': tone } as CSSProperties }><ImpactIcon kind={trial.kind} /></div>
      <div className="pawn-demo-anchor">
        {trial.replay > 0 && <PawnImpact key={trial.replay} shape={paint.shape} kind={trial.kind} demo />}
      </div>
    </div>
    <div className="pawn-preview-copy">
      {showIdentity && <><span>Xem trước 3D</span><strong>{name}</strong><small>{detail}</small></>}
      <button type="button" className="quiet" onClick={() => setSide((value) => !value)} aria-pressed={side} title="Đổi góc nhìn quân cờ">↻ Xoay mẫu</button>
    </div>
    <fieldset className="pawn-demo-controls">
      <legend>Xem thử khi đáp ô</legend>
      <div>
        {previewTiles.map(({ kind, label }) => (
          <button className="quiet" key={kind} type="button" aria-pressed={trial.replay > 0 && trial.kind === kind}
            data-testid={`pawn-demo-${kind.toLowerCase()}`} style={{ '--demo-tile': impactStyle[kind].color } as CSSProperties}
            onClick={() => setTrial(({ replay }) => ({ kind, replay: replay + 1 }))}>
            <ImpactIcon kind={kind} />{label}
          </button>
        ))}
      </div>
      <p><strong style={{ color: `var(--pawn-signature-ink, ${signature.color})` }}>{signature.name}.</strong> Bấm một ô để xem hoặc phát lại. Hiệu ứng không đổi luật chơi.</p>
    </fieldset>
  </section>;
}
