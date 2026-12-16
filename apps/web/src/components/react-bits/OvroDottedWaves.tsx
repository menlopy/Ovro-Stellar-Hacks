"use client";

import React, { useEffect, useRef } from "react";

/**
 * Original 60fps 3D perspective Dotted Waves canvas tailored to OVRO's
 * Obsidian (#111318), Off-White (#F5F5F0), Electric Lime (#B7F34A), and Light Lime (#D9FF8F) palette.
 * Designed to span full-width across the lower Hero horizon with silky mouse-reactive wave lift.
 */
export function OvroDottedWaves({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let rafId = 0;
    const startTime = performance.now();

    // Normalized pointer state (-1..1), smoothly damped
    const pointer = {
      active: false,
      targetX: 0,
      targetY: 0,
      curX: 0,
      curY: 0,
      strength: 0,
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.offsetWidth;
      height = canvas.offsetHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const onMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        pointer.active = true;
        pointer.targetX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
        pointer.targetY = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      } else {
        pointer.active = false;
      }
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });

    const cols = 74;
    const rows = 30;

    const draw = (now: number) => {
      const t = (now - startTime) / 1000;

      pointer.curX += (pointer.targetX - pointer.curX) * 0.06;
      pointer.curY += (pointer.targetY - pointer.curY) * 0.06;
      pointer.strength += ((pointer.active ? 1 : 0) - pointer.strength) * 0.06;

      ctx.clearRect(0, 0, width, height);

      const fov = 420;
      const camY = 175;
      const horizonY = height * 0.52;
      const spacingX = Math.max(24, (width * 1.65) / cols);
      const spacingZ = 28;

      // Subtle lime atmospheric glow under the wave horizon
      const glow = ctx.createRadialGradient(
        width * 0.5 + pointer.curX * 120,
        height * 0.78,
        0,
        width * 0.5,
        height * 0.78,
        Math.max(width * 0.52, 420)
      );
      glow.addColorStop(0, "rgba(183, 243, 74, 0.07)");
      glow.addColorStop(0.55, "rgba(32, 36, 44, 0.06)");
      glow.addColorStop(1, "rgba(17, 19, 24, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Draw back-to-front so foreground wave crests sit cleanly in front
      for (let r = rows - 1; r >= 0; r--) {
        const z = 110 + r * spacingZ;
        const perspective = fov / (fov + z);
        const depthFade = 1 - r / rows; // 1 = near front, 0 = far horizon

        for (let c = 0; c < cols; c++) {
          const nx = (c / (cols - 1) - 0.5) * 2; // -1..1
          const worldX = (c - (cols - 1) / 2) * spacingX;

          // Layered rolling silk waves
          const w1 = Math.sin(c * 0.21 + t * 0.95) * Math.cos(r * 0.26 + t * 0.55);
          const w2 = Math.sin((c * 0.14 - r * 0.18) + t * 1.2) * 0.55;
          const w3 = Math.cos(c * 0.09 + r * 0.12 - t * 0.7) * 0.35;
          let wave = (w1 + w2 + w3) / 1.9; // approx -1..1

          // Gentle interactive cursor wave lift
          let mouseLift = 0;
          if (pointer.strength > 0.01) {
            const nz = (r / (rows - 1)) * 2 - 1;
            const dx = nx - pointer.curX * 0.9;
            const dy = nz - pointer.curY * 0.8;
            const dist = Math.hypot(dx, dy);
            if (dist < 0.55) {
              mouseLift = Math.pow(1 - dist / 0.55, 2) * 0.75 * pointer.strength;
              wave += mouseLift;
            }
          }

          const worldY = wave * 54;
          const screenX = width * 0.5 + worldX * perspective;
          const screenY = horizonY + (camY - worldY) * perspective;

          if (screenX < -10 || screenX > width + 10 || screenY < -10 || screenY > height + 10) {
            continue;
          }

          // Edge horizontal fade so the wave melts cleanly into the viewport sides
          const edgeFade = Math.max(0, 1 - Math.pow(Math.abs(nx), 3.4));
          const crest = Math.max(0, Math.min(1, (wave + 0.15) / 1.05));
          const radius = (1.0 + depthFade * 1.65 + crest * 0.55) * Math.min(1.15, perspective * 1.35);

          const baseAlpha = (0.12 + depthFade * 0.65) * edgeFade;
          if (baseAlpha < 0.02) continue;

          if (crest > 0.52 || mouseLift > 0.18) {
            const limeStrength = Math.min(1, (crest - 0.45) * 1.8 + mouseLift * 1.2);
            const alpha = Math.min(0.95, baseAlpha * (0.75 + limeStrength * 0.55));
            ctx.fillStyle =
              limeStrength > 0.72
                ? `rgba(217, 255, 143, ${alpha})` // Light Lime #D9FF8F
                : `rgba(183, 243, 74, ${alpha})`; // Electric Lime #B7F34A
          } else {
            ctx.fillStyle = `rgba(245, 245, 240, ${baseAlpha * 0.62})`; // Off-White #F5F5F0
          }

          ctx.beginPath();
          ctx.arc(screenX, screenY, Math.max(0.7, radius), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Soft Obsidian top fade so Hero text always has crisp, effortless readability
      const topFade = ctx.createLinearGradient(0, 0, 0, height * 0.48);
      topFade.addColorStop(0, "#111318");
      topFade.addColorStop(0.55, "rgba(17, 19, 24, 0.72)");
      topFade.addColorStop(1, "rgba(17, 19, 24, 0)");
      ctx.fillStyle = topFade;
      ctx.fillRect(0, 0, width, height * 0.48);

      // Clean bottom transition into #111318
      const bottomFade = ctx.createLinearGradient(0, height * 0.86, 0, height);
      bottomFade.addColorStop(0, "rgba(17, 19, 24, 0)");
      bottomFade.addColorStop(1, "#111318");
      ctx.fillStyle = bottomFade;
      ctx.fillRect(0, height * 0.86, width, height * 0.14);

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
}
