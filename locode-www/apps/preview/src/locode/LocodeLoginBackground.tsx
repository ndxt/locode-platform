import { useEffect, useMemo, useRef, type CSSProperties } from 'react';

export type LocodeLoginThemeMode = 'light' | 'dark';

interface VantaEffect {
  destroy: () => void;
  resize?: () => void;
}

type VantaHaloFactory = (options: Record<string, unknown>) => VantaEffect;

const LOGIN_HALO_OPTIONS: Record<LocodeLoginThemeMode, Record<string, number | boolean>> = {
  light: {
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
  },
  dark: {
    backgroundColor: 0x07111f,
    baseColor: 0x2563eb,
    color2: 0xa78bfa,
    amplitudeFactor: 0.95,
    ringFactor: 0.78,
    rotationFactor: 0.42,
    xOffset: 0.05,
    yOffset: 0,
    size: 1.12,
    speed: 0.6,
  },
};

const LOGIN_BACKGROUND_STYLE: Record<LocodeLoginThemeMode, CSSProperties> = {
  light: {
    background:
      'radial-gradient(circle at 34% 24%, rgba(96, 165, 250, 0.14), transparent 38%), radial-gradient(circle at 72% 68%, rgba(45, 212, 191, 0.12), transparent 42%), linear-gradient(135deg, #f4f8fd 0%, #eaf0f8 46%, #dcebf7 100%)',
  },
  dark: {
    background:
      'radial-gradient(circle at 28% 20%, rgba(37, 99, 235, 0.32), transparent 36%), radial-gradient(circle at 72% 68%, rgba(167, 139, 250, 0.2), transparent 40%), #07111f',
  },
};

const LOGIN_BACKGROUND_OVERLAY_STYLE: Record<LocodeLoginThemeMode, CSSProperties> = {
  light: {
    background:
      'radial-gradient(circle at 50% 45%, rgba(255, 255, 255, 0.24), transparent 32%), linear-gradient(135deg, rgba(248, 250, 252, 0.2), rgba(226, 232, 240, 0.1))',
  },
  dark: {
    background: 'linear-gradient(135deg, rgba(2, 6, 23, 0.28), rgba(15, 23, 42, 0.16))',
  },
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

export function LocodeLoginBackground({
  themeMode = 'light',
}: {
  themeMode?: LocodeLoginThemeMode;
}) {
  const vantaRef = useRef<HTMLDivElement | null>(null);
  const haloOptions = useMemo(() => LOGIN_HALO_OPTIONS[themeMode], [themeMode]);
  const backgroundStyle = LOGIN_BACKGROUND_STYLE[themeMode];
  const overlayStyle = LOGIN_BACKGROUND_OVERLAY_STYLE[themeMode];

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
    <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div
        id="vantajs"
        ref={vantaRef}
        style={{
          position: 'absolute',
          inset: 0,
          ...backgroundStyle,
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          ...overlayStyle,
        }}
      />
    </div>
  );
}
