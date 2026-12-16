"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const CHARS = "ABCDEF0123456789·";

/**
 * Adapted from DavidHDev/react-bits DecryptedText.
 * Crisp cryptographic character reveal for protocol tags and hashes.
 */
export function DecryptedText({
  text,
  speed = 28,
  className,
}: {
  text: string;
  speed?: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(text);

  useEffect(() => {
    let iteration = 0;
    const interval = setInterval(() => {
      setDisplay(
        text
          .split("")
          .map((char, idx) => {
            if (char === " " || char === "·") return char;
            if (idx < iteration) return text[idx];
            return CHARS[Math.floor(Math.random() * CHARS.length)];
          })
          .join("")
      );
      iteration += 0.6;
      if (iteration >= text.length) {
        clearInterval(interval);
        setDisplay(text);
      }
    }, speed);
    return () => clearInterval(interval);
  }, [text, speed]);

  return <span className={cn("font-mono", className)}>{display}</span>;
}
