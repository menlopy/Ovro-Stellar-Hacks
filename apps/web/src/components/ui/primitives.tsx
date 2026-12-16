"use client";

import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import { CountUp } from "@/components/react-bits/CountUp";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-electric/70 disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary:
          "bg-lime-electric text-obsidian hover:bg-lime-light font-semibold",
        secondary:
          "bg-graphite-elevated text-offwhite border border-border hover:border-lime-electric/40 hover:bg-[#2B313D]",
        ghost:
          "text-muted hover:text-offwhite hover:bg-graphite-elevated",
        danger:
          "bg-danger/15 text-danger border border-danger/35 hover:bg-danger/25",
        outline:
          "border border-border bg-transparent text-offwhite hover:border-offwhite/30 hover:bg-graphite-subtle",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4 text-sm",
        lg: "h-11 px-5 text-sm",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-graphite text-offwhite",
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex items-start justify-between gap-4 p-5 pb-3", className)}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("text-sm font-semibold tracking-tight text-offwhite", className)}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("text-xs text-muted mt-0.5", className)} {...props} />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pt-2", className)} {...props} />;
}

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium tracking-wide border",
  {
    variants: {
      variant: {
        lime: "bg-lime-electric/12 text-lime-electric border-lime-electric/30",
        neutral: "bg-graphite-elevated text-offwhite/85 border-border",
        muted: "bg-obsidian/70 text-muted border-border",
        warning: "bg-warning/12 text-warning border-warning/30",
        danger: "bg-danger/12 text-danger border-danger/30",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex h-9 w-full rounded-md border border-border bg-obsidian px-3 py-1.5 text-sm text-offwhite placeholder:text-muted/70 focus:outline-none focus:border-lime-electric/70 transition-colors disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "flex min-h-[84px] w-full rounded-md border border-border bg-obsidian px-3 py-2 text-sm text-offwhite placeholder:text-muted/70 focus:outline-none focus:border-lime-electric/70 transition-colors disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-9 w-full rounded-md border border-border bg-obsidian px-3 py-1.5 text-sm text-offwhite focus:outline-none focus:border-lime-electric/70 transition-colors disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  accent = false,
  icon,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: boolean;
  icon?: React.ReactNode;
}) {
  const renderAnimatedValue = () => {
    if (typeof value === "number") {
      return <CountUp to={value} />;
    }
    const usdMatch = /^\$([\d,]+(?:\.\d+)?)$/.exec(value.trim());
    if (usdMatch) {
      const parsed = Number(usdMatch[1].replace(/,/g, ""));
      const decimals = usdMatch[1].includes(".") ? 2 : 0;
      return <CountUp to={parsed} prefix="$" decimals={decimals} />;
    }
    const pctMatch = /^([\d,]+(?:\.\d+)?)%$/.exec(value.trim());
    if (pctMatch) {
      const parsed = Number(pctMatch[1].replace(/,/g, ""));
      const decimals = pctMatch[1].includes(".") ? 1 : 0;
      return <CountUp to={parsed} suffix="%" decimals={decimals} />;
    }
    return value;
  };

  return (
    <SpotlightCard className="p-5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
          {label}
        </span>
        {icon && <span className="text-muted">{icon}</span>}
      </div>
      <div
        className={cn(
          "mt-3 text-2xl font-semibold tracking-tight tabular-nums",
          accent ? "text-lime-electric" : "text-offwhite"
        )}
      >
        {renderAnimatedValue()}
      </div>
      {sublabel && <p className="mt-1.5 text-xs text-muted">{sublabel}</p>}
    </SpotlightCard>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-graphite-subtle/60 px-6 py-12 text-center">
      {icon && <div className="mb-3 text-muted">{icon}</div>}
      <h4 className="text-sm font-semibold text-offwhite">{title}</h4>
      <p className="mt-1 max-w-md text-xs text-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = status.toUpperCase();
  if (s === "ACTIVE" || s === "COMPLETED" || s === "ANCHORED_TESTNET" || s === "SETTLED_STELLAR") {
    return <Badge variant="lime">{s.replace(/_/g, " ")}</Badge>;
  }
  if (s === "PENDING" || s === "OPEN" || s === "MATCHED" || s === "RUNNING" || s === "CONFIG_REQUIRED" || s === "PENDING_SIGNATURE") {
    return <Badge variant="warning">{s.replace(/_/g, " ")}</Badge>;
  }
  if (s === "REVOKED" || s === "REJECTED" || s === "FAILED" || s === "EXPIRED") {
    return <Badge variant="danger">{s.replace(/_/g, " ")}</Badge>;
  }
  return <Badge variant="muted">{s.replace(/_/g, " ")}</Badge>;
}
