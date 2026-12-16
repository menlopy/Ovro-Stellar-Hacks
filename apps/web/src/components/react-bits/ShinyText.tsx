"use client";

import React from "react";
import { cn } from "@/lib/utils";

/**
 * Adapted from DavidHDev/react-bits ShinyText.
 * Subtle metallic sheen gliding across text in OVRO Off-White & Light Lime.
 */
export function ShinyText({
  text,
  speed = 4,
  className,
}: {
  text: string;
  speed?: number;
  className?: string;
}) {
  return (
    <span
      style={{
        backgroundImage:
          "linear-gradient(120deg, rgba(148,155,168,0.85) 38%, rgba(217,255,143,0.95) 50%, rgba(148,155,168,0.85) 62%)",
        backgroundSize: "220% 100%",
        animation: `ovro-shine ${speed}s linear infinite`,
      }}
      className={cn("inline-block bg-clip-text text-transparent", className)}
    >
      {text}
    </span>
  );
}
