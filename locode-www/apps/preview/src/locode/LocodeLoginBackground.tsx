import { previewText, usePreviewLocale } from '../frontend-i18n';
import { useEffect, useMemo, useRef } from 'react';
import './style.css';

interface VantaEffect {
  destroy: () => void;
  resize?: () => void;
}

type VantaHaloFactory = (options: Record<string, unknown>) => VantaEffect;

const LOGIN_HALO_OPTIONS: Record<string, number | boolean> = {
  backgroundColor: 0xeaf0f8,
  baseColor: 0x82b7ff,
  color2: 0xb8f2e6,
  amplitudeFactor: 0.58,
  ringFactor: 0.38,
  rotationFactor: 0.22,
  xOffset: 0.04,
  yOffset: 0,
  size: 0.96,
  speed: 0.5,
};

function canRenderVanta(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  if (!window.WebGLRenderingContext) {
    return false;
  }
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }

  const canvas = document.createElement('canvas');
  return Boolean(canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl'));
}

export function LocodeLoginBackground() {
  usePreviewLocale();
  const vantaRef = useRef<HTMLDivElement | null>(null);
  const haloOptions = useMemo(() => LOGIN_HALO_OPTIONS, []);

  useEffect(() => {
    if (!vantaRef.current || !canRenderVanta()) {
      return;
    }

    let cancelled = false;
    let effect: VantaEffect | undefined;

    void Promise.all([import('three'), import('vanta/dist/vanta.halo.min.js')])
      .then(([THREE, haloModule]) => {
        if (cancelled || !vantaRef.current) {
          return;
        }

        (window as typeof window & { THREE?: typeof THREE }).THREE = THREE;
        const createHalo = ((haloModule as { default?: VantaHaloFactory }).default ??
          haloModule) as VantaHaloFactory;
        effect = createHalo({
          el: vantaRef.current,
          THREE,
          mouseControls: true,
          touchControls: true,
          gyroControls: false,
          minHeight: 200,
          minWidth: 200,
          scale: 1,
          scaleMobile: 1,
          ...haloOptions,
        });
        window.requestAnimationFrame(() => effect?.resize?.());
      })
      .catch(() => {
        effect = undefined;
      });

    return () => {
      cancelled = true;
      effect?.destroy();
    };
  }, [haloOptions]);

  return (
    <div aria-hidden className="locode-login-background">
      <div id="vantajs" ref={vantaRef} className="locode-login-background__vanta" />
      <div className="locode-login-background__overlay" />
    </div>
  );
}
