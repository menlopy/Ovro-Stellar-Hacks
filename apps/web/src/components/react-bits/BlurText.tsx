"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Adapted from DavidHDev/react-bits BlurText.
 * Subtle staggered blur-to-sharp reveal for headline typography.
 */
export function BlurText({
  text,
  delay = 70,
  className,
  highlightWords = [],
}: {
  text: string;
  delay?: number;
  className?: string;
  highlightWords?: string[];
}) {
  const [mounted, setMounted] = useState(false);
  const words = text.split(" ");

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <span className={cn("inline-flex flex-wrap gap-x-[0.28em] gap-y-1", className)}>
      {words.map((word, idx) => {
        const isHighlighted = highlightWords.some(
          (w) => w.toLowerCase() === word.replace(/[.,]/g, "").toLowerCase()
        );
        return (
          <span
            key={`${word}-${idx}`}
            style={{
              transitionDelay: `${idx * delay}ms`,
            }}
            className={cn(
              "inline-block transition-all duration-700 ease-out will-change-[transform,filter,opacity]",
              mounted
                ? "translate-y-0 opacity-100 blur-0"
                : "translate-y-3 opacity-0 blur-[8px]",
              isHighlighted && "text-lime-electric"
            )}
          >
            {word}
          </span>
        );
      })}
    </span>
  );
}
