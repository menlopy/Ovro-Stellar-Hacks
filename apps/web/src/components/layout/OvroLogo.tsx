"use client";

import React from "react";
import { cn } from "@/lib/utils";

/**
 * Frameless vector OVRO brand mark — pixel-sharp at all DPRs with zero box/border around it.
 * Exact geometry from the uploaded OVRO mark:
 *   Row 1: Off-White, Off-White
 *   Row 2: Off-White, Electric Lime, (offset) Electric Lime
 *   Row 3: Off-White, Off-White, Off-White
 */
export function OvroLogo({
  size = 34,
  showWordmark = true,
  wordmarkSize = "md",
  className,
}: {
  size?: number;
  showWordmark?: boolean;
  wordmarkSize?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const textClasses = {
    sm: "text-[17px] tracking-[0.1em]",
    md: "text-[20px] tracking-[0.11em]",
    lg: "text-[23px] tracking-[0.12em]",
    xl: "text-[30px] tracking-[0.13em]",
  }[wordmarkSize];

  return (
    <div className={cn("inline-flex items-center gap-3 select-none", className)}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 92"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Row 1 */}
        <rect x="2" y="2" width="26" height="26" rx="5.5" fill="#F5F5F0" />
        <rect x="33" y="2" width="26" height="26" rx="5.5" fill="#F5F5F0" />

        {/* Row 2 — Electric Lime blocks with exact subtle right offset on the third block */}
        <rect x="2" y="33" width="26" height="26" rx="5.5" fill="#F5F5F0" />
        <rect x="33" y="33" width="26" height="26" rx="5.5" fill="#B7F34A" />
        <rect x="72" y="33" width="26" height="26" rx="5.5" fill="#B7F34A" />

        {/* Row 3 */}
        <rect x="2" y="64" width="26" height="26" rx="5.5" fill="#F5F5F0" />
        <rect x="33" y="64" width="26" height="26" rx="5.5" fill="#F5F5F0" />
        <rect x="64" y="64" width="26" height="26" rx="5.5" fill="#F5F5F0" />
      </svg>

      {showWordmark && (
        <span
          className={cn(
            "font-brand font-medium leading-none text-offwhite",
            textClasses
          )}
        >
          OVRO
        </span>
      )}
    </div>
  );
}
