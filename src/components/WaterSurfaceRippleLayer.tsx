import React, { useEffect, useRef } from 'react';

interface WaterSurfaceRippleLayerProps {
  isAdmin?: boolean;
}

interface LiquidCaustic {
  x: number;
  y: number;
  vx: number;
  vy: number;
  createdAt: number;
  duration: number;
  radius: number;
  angle: number;
}

interface LightPearl {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  createdAt: number;
  duration: number;
}

/**
 * Smooth liquid-silk caustic & drifting pearl shimmer layer.
 * Responds organically to touch/drag across the banner with soft moving light waves
 * and tiny dispersing light pearls instead of hard circular rings.
 */
export const WaterSurfaceRippleLayer: React.FC<WaterSurfaceRippleLayerProps> = ({
  isAdmin = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const causticsRef = useRef<LiquidCaustic[]>([]);
  const pearlsRef = useRef<LightPearl[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastSpawnRef = useRef<number>(0);
  const isPointerDownRef = useRef<boolean>(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const syncSize = () => {
      const rect = parent.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncSize();
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    resizeObserver?.observe(parent);

    const drawFrame = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      // 1. Soft diffused liquid-light caustics drifting smoothly across surface
      const activeCaustics: LiquidCaustic[] = [];
      for (const c of causticsRef.current) {
        const elapsed = now - c.createdAt;
        if (elapsed >= c.duration) continue;
        activeCaustics.push(c);

        const p = elapsed / c.duration;
        const ease = 1 - Math.pow(1 - p, 2.2);
        const alpha = Math.sin(p * Math.PI) * 0.42;

        const cx = c.x + c.vx * elapsed * 0.045;
        const cy = c.y + c.vy * elapsed * 0.045;
        const rx = c.radius * (0.45 + ease * 1.35);
        const ry = rx * 0.48;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(c.angle + ease * 0.25);
        ctx.scale(1, ry / Math.max(1, rx));

        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        if (isAdmin) {
          grad.addColorStop(0, `rgba(255, 251, 235, ${alpha})`);
          grad.addColorStop(0.42, `rgba(253, 224, 71, ${alpha * 0.55})`);
          grad.addColorStop(0.75, `rgba(245, 158, 11, ${alpha * 0.2})`);
        } else {
          grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
          grad.addColorStop(0.42, `rgba(103, 232, 249, ${alpha * 0.55})`);
          grad.addColorStop(0.75, `rgba(52, 211, 153, ${alpha * 0.22})`);
        }
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      causticsRef.current = activeCaustics;

      // 2. Delicate glowing micro-pearls gently floating away from touch point
      const activePearls: LightPearl[] = [];
      for (const pt of pearlsRef.current) {
        const elapsed = now - pt.createdAt;
        if (elapsed >= pt.duration) continue;
        activePearls.push(pt);

        const p = elapsed / pt.duration;
        const drag = 1 - p * 0.35;
        const px = pt.x + pt.vx * (elapsed * 0.055) * drag;
        const py = pt.y + pt.vy * (elapsed * 0.055) * drag - p * 10;
        const alpha = Math.sin(p * Math.PI) * 0.85;
        const r = pt.size * (1 - p * 0.4);

        const pGrad = ctx.createRadialGradient(px, py, 0, px, py, r * 2.2);
        if (isAdmin) {
          pGrad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
          pGrad.addColorStop(0.5, `rgba(253, 224, 71, ${alpha * 0.6})`);
        } else {
          pGrad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
          pGrad.addColorStop(0.5, `rgba(165, 243, 252, ${alpha * 0.6})`);
        }
        pGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.arc(px, py, r * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      pearlsRef.current = activePearls;

      if (activeCaustics.length > 0 || activePearls.length > 0) {
        rafRef.current = window.requestAnimationFrame(drawFrame);
      } else {
        rafRef.current = null;
      }
    };

    const spawnEffect = (clientX: number, clientY: number, isDrag = false) => {
      const rect = parent.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (x < -10 || y < -10 || x > rect.width + 10 || y > rect.height + 10) return;

      const now = performance.now();
      const waveCount = isDrag ? 1 : 2;
      for (let i = 0; i < waveCount; i++) {
        const dir = (Math.random() - 0.5) * 1.4;
        causticsRef.current.push({
          x,
          y,
          vx: (i === 0 ? 1 : -1) * (0.6 + Math.random() * 0.8),
          vy: dir * 0.35,
          createdAt: now,
          duration: isDrag ? 950 : 1250,
          radius: isDrag ? 58 : 82 + i * 16,
          angle: (Math.random() - 0.5) * 0.6,
        });
      }

      const pearlCount = isDrag ? 3 : 7;
      for (let i = 0; i < pearlCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const speed = 0.4 + Math.random() * 1.1;
        pearlsRef.current.push({
          x,
          y,
          vx: Math.cos(theta) * speed,
          vy: Math.sin(theta) * speed,
          size: 1.8 + Math.random() * 2.2,
          createdAt: now,
          duration: 750 + Math.random() * 450,
        });
      }

      if (causticsRef.current.length > 14) {
        causticsRef.current = causticsRef.current.slice(-14);
      }
      if (pearlsRef.current.length > 42) {
        pearlsRef.current = pearlsRef.current.slice(-42);
      }

      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(drawFrame);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      isPointerDownRef.current = true;
      lastSpawnRef.current = performance.now();
      spawnEffect(e.clientX, e.clientY, false);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const isMouseHover = e.pointerType === 'mouse';
      if (!isPointerDownRef.current && !isMouseHover) return;
      const now = performance.now();
      if (now - lastSpawnRef.current < (isPointerDownRef.current ? 55 : 90)) return;
      lastSpawnRef.current = now;
      spawnEffect(e.clientX, e.clientY, true);
    };

    const handlePointerUp = () => {
      isPointerDownRef.current = false;
    };

    parent.addEventListener('pointerdown', handlePointerDown, { passive: true });
    parent.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { passive: true });

    return () => {
      resizeObserver?.disconnect();
      parent.removeEventListener('pointerdown', handlePointerDown);
      parent.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isAdmin]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none z-[1] rounded-[inherit]"
    />
  );
};
