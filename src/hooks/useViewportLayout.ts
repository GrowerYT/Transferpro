import { useEffect, useState } from 'react';
import type { GraphicsQuality } from '../game/types';

export interface ViewportLayout {
  width: number;
  height: number;
  isPortrait: boolean;
  isLandscape: boolean;
  isCompactHeight: boolean;
  isTouchCoarse: boolean;
}

export function detectRecommendedGraphicsQuality(): {
  quality: GraphicsQuality;
  isSoftwareGl: boolean;
} {
  if (typeof window === 'undefined') {
    return { quality: 'low', isSoftwareGl: true };
  }

  let isSoftwareGl = false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      isSoftwareGl = true;
    } else {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const rendererName = String(gl.getParameter(param) ?? '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Microsoft Basic Render/i.test(
        rendererName
      );
    }
  } catch {
    isSoftwareGl = true;
  }

  const cores = navigator.hardwareConcurrency ?? 4;
  const memGb = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
  const isCoarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

  if (isSoftwareGl || cores <= 2 || memGb <= 2) {
    return { quality: 'low', isSoftwareGl };
  }
  if (isCoarse || window.innerWidth < 960) {
    return { quality: 'medium', isSoftwareGl };
  }
  return { quality: 'high', isSoftwareGl };
}

function readViewport(): ViewportLayout {
  if (typeof window === 'undefined') {
    return {
      width: 1280,
      height: 800,
      isPortrait: false,
      isLandscape: true,
      isCompactHeight: false,
      isTouchCoarse: false,
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const isPortrait = width / Math.max(1, height) < 1.0;
  const isTouchCoarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return {
    width,
    height,
    isPortrait,
    isLandscape: !isPortrait,
    isCompactHeight: height <= 460,
    isTouchCoarse,
  };
}

export function useViewportLayout(): ViewportLayout {
  const [layout, setLayout] = useState<ViewportLayout>(() => readViewport());

  useEffect(() => {
    let rafId = 0;
    const schedule = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setLayout(readViewport());
      });
    };

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(schedule)
        : null;
    ro?.observe(document.documentElement);
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
    };
  }, []);

  return layout;
}
