"use client";

import React, { useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Adapted from DavidHDev/react-bits SpotlightCard.
 * Styled strictly in OVRO Graphite (#20242C) with subtle Electric Lime (#B7F34A) cursor spotlight.
 */
export function SpotlightCard({
  children,
  className,
  spotlightColor = "rgba(183, 243, 74, 0.11)",
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  spotlightColor?: string;
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [opacity, setOpacity] = useState(0);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!divRef.current) return;
    const rect = divRef.current.getBoundingClientRect();
    setPosition({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <div
      ref={divRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setOpacity(1)}
      onMouseLeave={() => setOpacity(0)}
      className={cn(
        "relative overflow-hidden rounded-lg border border-border bg-graphite text-offwhite transition-colors hover:border-[#39404F]",
        className
      )}
      {...props}
    >
      <div
        className="pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          opacity,
          background: `radial-gradient(360px circle at ${position.x}px ${position.y}px, ${spotlightColor}, transparent 75%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
