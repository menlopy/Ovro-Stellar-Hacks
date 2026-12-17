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
    sm: "text-[18px] tracking-[0.04em]",
    md: "text-[21px] tracking-[0.04em]",
    lg: "text-[24px] tracking-[0.05em]",
    xl: "text-[32px] tracking-[0.05em]",
  }[wordmarkSize];

  return (
    <div
      className={cn(
        "group inline-flex items-center gap-2.5 select-none",
        className
      )}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 92"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 overflow-visible"
      >
        {/* Row 1 */}
        <rect x="2" y="2" width="26" height="26" rx="5.5" fill="#F5F5F0" />
        <rect x="33" y="2" width="26" height="26" rx="5.5" fill="#F5F5F0" />

        {/* Row 2 — Electric Lime blocks with subtle hover micro-glide */}
        <rect x="2" y="33" width="26" height="26" rx="5.5" fill="#F5F5F0" />
        <rect
          x="33"
          y="33"
          width="26"
          height="26"
          rx="5.5"
          fill="#B7F34A"
          className="transition-transform duration-300 ease-out group-hover:translate-x-[1.5px]"
        />
        <rect
          x="72"
          y="33"
          width="26"
          height="26"
          rx="5.5"
          fill="#B7F34A"
          className="transition-all duration-300 ease-out group-hover:-translate-x-[4px] group-hover:fill-[#D9FF8F]"
        />

        {/* Row 3 */}
        <rect x="2" y="64" width="26" height="26" rx="5.5" fill="#F5F5F0" />
        <rect x="33" y="64" width="26" height="26" rx="5.5" fill="#F5F5F0" />
        <rect x="64" y="64" width="26" height="26" rx="5.5" fill="#F5F5F0" />
      </svg>

      {showWordmark && (
        <span
          className={cn(
            "font-wordmark font-medium leading-none text-offwhite/95 transition-colors duration-300 group-hover:text-offwhite",
            textClasses
          )}
        >
          OVRO
        </span>
      )}
    </div>
  );
}
