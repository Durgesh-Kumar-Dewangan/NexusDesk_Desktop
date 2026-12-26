import React, { useEffect, useRef } from "react";

interface DotParticle {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  rowNorm: number;
  colNorm: number;
  baseRadius: number;
}

interface PulseRing {
  x: number;
  y: number;
  radius: number;
  strength: number;
}

export const ArizVedMotionWordmark: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let dots: DotParticle[] = [];
    let rafId = 0;
    let resizeRafId = 0;
    let isVisible = true;
    let startTime = performance.now();

    const pointer = { x: -9999, y: -9999, active: false };
    const pulses: PulseRing[] = [];

    const buildParticles = (force = false) => {
      const rect = container.getBoundingClientRect();
      const nextWidth = Math.max(300, Math.round(rect.width));
      const nextHeight = Math.max(88, Math.round(nextWidth * 0.195));
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

      if (
        !force &&
        nextWidth === width &&
        nextHeight === height &&
        nextDpr === dpr &&
        dots.length > 0
      ) {
        return false;
      }

      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = "100%";
      canvas.style.height = `${height}px`;

      // Offscreen mask canvas to sample exact "MecoTab" letterforms into halftone dots
      const maskCanvas = document.createElement("canvas");
      maskCanvas.width = width;
      maskCanvas.height = height;
      const mctx = maskCanvas.getContext("2d");
      if (!mctx) return;

      const fontSize = Math.round(Math.min(height * 0.90, width * 0.175));
      mctx.clearRect(0, 0, width, height);
      mctx.fillStyle = "#FFFFFF";
      mctx.textAlign = "center";
      mctx.textBaseline = "middle";
      mctx.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif`;

      // Gentle tracking via manual glyph spacing for clean halftone separation
      const word = "MecoTab";
      const tracking = fontSize * 0.035;
      const charWidths = Array.from(word).map((ch) => mctx.measureText(ch).width);
      const totalWidth =
        charWidths.reduce((sum, w) => sum + w, 0) + tracking * (word.length - 1);
      let cursorX = (width - totalWidth) / 2;
      const centerY = height * 0.54;

      Array.from(word).forEach((ch, idx) => {
        mctx.fillText(ch, cursorX + charWidths[idx] / 2, centerY);
        cursorX += charWidths[idx] + tracking;
      });

      const img = mctx.getImageData(0, 0, width, height).data;
      const spacing = Math.max(4.5, Math.min(8.5, width / 140));
      const baseRadius = spacing * 0.31;
      const nextDots: DotParticle[] = [];

      let rowIdx = 0;
      for (let y = spacing * 0.6; y < height; y += spacing) {
        const xOffset = rowIdx % 2 === 1 ? spacing * 0.5 : 0;
        for (let x = spacing * 0.6 + xOffset; x < width; x += spacing) {
          const px = Math.min(width - 1, Math.round(x));
          const py = Math.min(height - 1, Math.round(y));
          const alpha = img[(py * width + px) * 4 + 3];
          if (alpha > 110) {
            const colNorm = x / width;
            const rowNorm = y / height;
            nextDots.push({
              homeX: x,
              homeY: y,
              x,
              y: prefersReduced ? y : y + (rowIdx % 2 === 0 ? -12 : 12),
              vx: 0,
              vy: 0,
              phase: colNorm * 8.5 + rowNorm * 3.1,
              rowNorm,
              colNorm,
              baseRadius,
            });
          }
        }
        rowIdx += 1;
      }

      dots = nextDots;
      return true;
    };

    const renderFrame = (now: number) => {
      const elapsed = (now - startTime) * 0.001;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Update expanding shockwave pulses
      for (let i = pulses.length - 1; i >= 0; i -= 1) {
        pulses[i].radius += width * 0.018;
        pulses[i].strength *= 0.94;
        if (pulses[i].strength < 0.04 || pulses[i].radius > width * 1.1) {
          pulses.splice(i, 1);
        }
      }

      // Diagonal cinema shimmer wave position (-0.25 -> 1.35 cycling smoothly)
      const sweepPos = ((elapsed * 0.24) % 1.65) - 0.25;
      const mouseRadius = Math.max(70, width * 0.105);
      const mouseRadiusSq = mouseRadius * mouseRadius;

      for (let i = 0; i < dots.length; i += 1) {
        const d = dots[i];

        if (!prefersReduced) {
          // Subtle ambient wave motion
          const waveY = Math.sin(elapsed * 1.65 + d.phase) * 0.9;
          const targetX = d.homeX;
          const targetY = d.homeY + waveY;

          // Spring pull back to home
          d.vx += (targetX - d.x) * 0.14;
          d.vy += (targetY - d.y) * 0.14;

          // Interactive cursor repel
          if (pointer.active) {
            const dx = d.x - pointer.x;
            const dy = d.y - pointer.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < mouseRadiusSq && distSq > 0.01) {
              const dist = Math.sqrt(distSq);
              const force = (1 - dist / mouseRadius) * 4.4;
              d.vx += (dx / dist) * force;
              d.vy += (dy / dist) * force;
            }
          }

          // Click shockwave impulse
          for (let p = 0; p < pulses.length; p += 1) {
            const ring = pulses[p];
            const dx = d.x - ring.x;
            const dy = d.y - ring.y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const diff = Math.abs(dist - ring.radius);
            if (diff < 34) {
              const push = (1 - diff / 34) * ring.strength * 3.8;
              d.vx += (dx / dist) * push;
              d.vy += (dy / dist) * push;
            }
          }

          d.vx *= 0.78;
          d.vy *= 0.78;
          d.x += d.vx;
          d.y += d.vy;
        }

        // Bottom soft fade matching original halftone design
        const verticalFade = Math.max(0.32, 1 - Math.max(0, d.rowNorm - 0.56) * 1.45);

        // Shimmer sweep intensity
        const diag = d.colNorm * 0.92 + d.rowNorm * 0.24;
        const distSweep = Math.abs(diag - sweepPos);
        const sweepGlow = prefersReduced ? 0 : Math.max(0, 1 - distSweep / 0.14);

        // Cursor glow intensity
        let cursorGlow = 0;
        if (pointer.active && !prefersReduced) {
          const dx = d.homeX - pointer.x;
          const dy = d.homeY - pointer.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < mouseRadius * 1.15) {
            cursorGlow = Math.max(0, 1 - dist / (mouseRadius * 1.15));
          }
        }

        // Shockwave glow
        let pulseGlow = 0;
        for (let p = 0; p < pulses.length; p += 1) {
          const ring = pulses[p];
          const dx = d.homeX - ring.x;
          const dy = d.homeY - ring.y;
          const diff = Math.abs(Math.sqrt(dx * dx + dy * dy) - ring.radius);
          if (diff < 38) {
            pulseGlow = Math.max(pulseGlow, (1 - diff / 38) * ring.strength);
          }
        }

        const energy = Math.min(1, sweepGlow * 0.8 + cursorGlow * 1.15 + pulseGlow);
        const twinkle = prefersReduced
          ? 0
          : 0.08 * Math.sin(elapsed * 2.4 + d.phase * 1.7);

        // Interpolate cool slate (#8C939E) -> ArizVed lime (#C6F432) / bright highlight
        const r = Math.round(138 + energy * 62);
        const g = Math.round(146 + energy * 98);
        const b = Math.round(158 - energy * 108);
        const alpha = Math.min(1, verticalFade * (0.78 + twinkle + energy * 0.45));
        const radius = d.baseRadius * (0.94 + energy * 0.36 + twinkle * 0.25);

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReduced && isVisible) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const startLoop = () => {
      cancelAnimationFrame(rafId);
      if (prefersReduced) {
        renderFrame(performance.now());
      } else if (isVisible) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    buildParticles(true);
    startLoop();

    const onResize = () => {
      cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        if (buildParticles() && prefersReduced) {
          renderFrame(performance.now());
        }
      });
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) {
          startTime = performance.now();
          startLoop();
        } else {
          cancelAnimationFrame(rafId);
        }
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };
    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pulses.push({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        radius: 6,
        strength: 1,
      });
    };

    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("pointerdown", onPointerDown);

    return () => {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(resizeRafId);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full mt-10 sm:mt-14 mb-6 sm:mb-8 select-none overflow-hidden cursor-pointer"
      aria-label="MecoTab animated halftone wordmark"
    >
      {/* Subtle ambient lime glow under the wordmark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-12 bottom-2 h-10 bg-[#C6F432]/10 blur-3xl rounded-full"
      />
      <canvas
        ref={canvasRef}
        className="relative w-full h-auto block"
        role="img"
        aria-label="MecoTab interactive motion graphic wordmark"
      />
      <span className="sr-only">MecoTab</span>
    </div>
  );
};
