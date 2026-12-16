"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Building2,
  Cpu,
  Database,
  FileCheck2,
  Fingerprint,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  ShieldCheck,
  Store,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useStellarWallet } from "@/lib/stellar-wallet";
import { cn, shortHash } from "@/lib/utils";
import { OvroLogo } from "./OvroLogo";
import { Badge, Button } from "@/components/ui/primitives";

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  roles: Array<"INDIVIDUAL" | "ORGANIZATION" | "ADMIN">;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Overview",
    icon: <LayoutDashboard className="h-4 w-4" />,
    roles: ["INDIVIDUAL"],
  },
  {
    href: "/org",
    label: "Org Console",
    icon: <Building2 className="h-4 w-4" />,
    roles: ["ORGANIZATION"],
  },
  {
    href: "/admin",
    label: "Operations",
    icon: <ShieldCheck className="h-4 w-4" />,
    roles: ["ADMIN"],
  },
  {
    href: "/vault",
    label: "Data Vault",
    icon: <Database className="h-4 w-4" />,
    roles: ["INDIVIDUAL", "ADMIN"],
  },
  {
    href: "/marketplace",
    label: "Marketplace",
    icon: <Store className="h-4 w-4" />,
    roles: ["INDIVIDUAL", "ORGANIZATION", "ADMIN"],
  },
  {
    href: "/licenses",
    label: "Licenses",
    icon: <FileCheck2 className="h-4 w-4" />,
    roles: ["INDIVIDUAL", "ORGANIZATION", "ADMIN"],
  },
  {
    href: "/compute",
    label: "Compute",
    icon: <Cpu className="h-4 w-4" />,
    roles: ["INDIVIDUAL", "ORGANIZATION", "ADMIN"],
  },
  {
    href: "/earnings",
    label: "Earnings",
    icon: <Scale className="h-4 w-4" />,
    roles: ["INDIVIDUAL", "ORGANIZATION", "ADMIN"],
  },
  {
    href: "/passport",
    label: "Passport",
    icon: <Fingerprint className="h-4 w-4" />,
    roles: ["INDIVIDUAL", "ADMIN"],
  },
  {
    href: "/wallet",
    label: "Wallet",
    icon: <Wallet className="h-4 w-4" />,
    roles: ["INDIVIDUAL", "ORGANIZATION", "ADMIN"],
  },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, loading, logout } = useAuth();
  const { connectedAddress, connectWallet, connecting } = useStellarWallet();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-obsidian text-offwhite">
        <div className="flex items-center gap-3 text-sm text-muted">
          <Activity className="h-4 w-4 animate-pulse text-lime-electric" />
          <span>Loading OVRO session…</span>
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <div className="flex min-h-screen bg-obsidian text-offwhite">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border/80 bg-graphite-subtle lg:flex">
        <div className="flex h-20 items-center border-b border-border/80 px-6">
          <Link href="/">
            <OvroLogo size={34} wordmarkSize="md" />
          </Link>
        </div>

        <nav className="flex-1 space-y-1 p-3.5">
          {visibleNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-lime-electric/12 text-lime-electric border border-lime-electric/25"
                    : "text-muted hover:bg-graphite hover:text-offwhite border border-transparent"
                )}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-4 space-y-2.5">
          <div className="rounded-md border border-border bg-obsidian/80 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-offwhite truncate">
                {user.organizationName || user.displayName}
              </span>
              <Badge variant={user.role === "ADMIN" ? "lime" : "neutral"}>
                {user.role}
              </Badge>
            </div>
            <p className="mt-1 truncate text-[11px] text-muted">{user.email}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-muted hover:text-danger"
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col border-r border-border bg-graphite-subtle">
            <div className="flex h-20 items-center justify-between border-b border-border px-6">
              <OvroLogo size={32} wordmarkSize="md" />
              <button
                onClick={() => setMobileOpen(false)}
                className="text-muted hover:text-offwhite"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {visibleNav.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium",
                      active
                        ? "bg-lime-electric/12 text-lime-electric"
                        : "text-muted hover:bg-graphite hover:text-offwhite"
                    )}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-obsidian/95 px-5 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-muted hover:bg-graphite hover:text-offwhite lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-offwhite">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden truncate text-xs text-muted sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {actions}
            {connectedAddress ? (
              <Link
                href="/wallet"
                className="inline-flex items-center gap-2 rounded-md border border-lime-electric/30 bg-lime-electric/10 px-3 py-1.5 font-mono text-xs text-lime-electric hover:bg-lime-electric/15"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-lime-electric" />
                {shortHash(connectedAddress, 5, 5)}
              </Link>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                disabled={connecting}
                onClick={() => connectWallet()}
              >
                <Wallet className="h-3.5 w-3.5 text-lime-electric" />
                <span className="hidden sm:inline">
                  {connecting ? "Connecting…" : "Connect Wallet"}
                </span>
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8">
          <div className="mx-auto max-w-7xl space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
