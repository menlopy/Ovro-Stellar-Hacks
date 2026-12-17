"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { OvroLogo } from "@/components/layout/OvroLogo";
import { Button } from "@/components/ui/primitives";
import { BlurText } from "@/components/react-bits/BlurText";
import { ShinyText } from "@/components/react-bits/ShinyText";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import { Magnet } from "@/components/react-bits/Magnet";
import { AnimatedContent } from "@/components/react-bits/AnimatedContent";
import { OvroDottedWaves } from "@/components/react-bits/OvroDottedWaves";
import { useAuth } from "@/lib/auth-context";

export default function LandingPage() {
  const { user } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [audience, setAudience] = useState<"individual" | "organization">(
    "individual"
  );

  useEffect(() => {
    let rafId = 0;
    const update = () => {
      const y = window.scrollY;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(y > 24);
      setScrollProgress(docHeight > 0 ? Math.min(1, Math.max(0, y / docHeight)) : 0);
      rafId = 0;
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const homePath =
    user?.role === "ORGANIZATION"
      ? "/org"
      : user?.role === "ADMIN"
      ? "/admin"
      : "/dashboard";

  return (
      <div className="relative min-h-screen overflow-x-hidden bg-obsidian text-offwhite">
        {/* Adaptive Product Navbar — seamless at top, floating glass capsule on scroll */}
        <header
          className={`sticky top-0 z-30 transition-all duration-300 ease-out ${
            scrolled ? "px-4 pt-3 sm:px-6" : "px-0 pt-0"
          }`}
        >
          <div
            className={`relative mx-auto overflow-hidden transition-all duration-300 ease-out ${
              scrolled
                ? "max-w-5xl rounded-2xl border border-white/[0.08] bg-obsidian/80 shadow-[0_14px_40px_rgba(0,0,0,0.48)] backdrop-blur-xl"
                : "max-w-full border border-transparent bg-gradient-to-b from-obsidian/95 via-obsidian/75 to-transparent backdrop-blur-md"
            }`}
          >
            <div
              className={`mx-auto flex max-w-7xl items-center justify-between px-6 transition-all duration-300 ease-out ${
                scrolled ? "h-16" : "h-20"
              }`}
            >
              <Link href="/">
                <OvroLogo size={scrolled ? 32 : 36} wordmarkSize={scrolled ? "md" : "lg"} />
              </Link>

              <nav className="hidden items-center gap-8 text-[13px] font-medium text-muted md:flex">
                <a href="#how-it-works" className="hover:text-offwhite transition-colors">
                  How It Works
                </a>
                <a
                  href="#audience"
                  onClick={() => setAudience("individual")}
                  className="hover:text-offwhite transition-colors"
                >
                  Individuals
                </a>
                <a
                  href="#audience"
                  onClick={() => setAudience("organization")}
                  className="hover:text-offwhite transition-colors"
                >
                  Organizations
                </a>
                <a href="#security" className="hover:text-offwhite transition-colors">
                  Security
                </a>
              </nav>

              <div className="flex items-center gap-2.5">
                {user ? (
                  <Link href={homePath}>
                    <Button size="md">
                      Open Console
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                ) : (
                  <>
                    <Link href="/login">
                      <Button variant="ghost" size="md">
                        Sign In
                      </Button>
                    </Link>
                    <Magnet strength={0.14}>
                      <Link href="/login">
                        <Button size="md">
                          Get Started
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </Link>
                    </Magnet>
                  </>
                )}
              </div>
            </div>

            {/* Subtle Electric Lime scroll progress hairline — invisible at top */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] transition-opacity duration-300 ${
                scrollProgress > 0.005 ? "opacity-100" : "opacity-0"
              }`}
            >
              <div
                className="h-full w-full origin-left bg-gradient-to-r from-lime-electric/45 via-lime-electric to-lime-light"
                style={{ transform: `scaleX(${scrollProgress})` }}
              />
            </div>
          </div>
        </header>

        {/* Full-Width Dotted Waves Hero — Clean Typography Above, Rolling Wave Horizon Across Full Width */}
        <section className="relative flex min-h-[84svh] flex-col justify-center overflow-hidden">
          {/* Full-width fluid Dotted Waves horizon */}
          <div className="pointer-events-none absolute inset-0 z-0">
            <OvroDottedWaves />
          </div>

          <div className="relative z-10 mx-auto w-full max-w-5xl px-6 pb-36 pt-20 text-center lg:pb-44 lg:pt-24">
            <div className="mb-7 inline-flex items-center justify-center gap-3.5 text-[13px] tracking-[0.04em]">
              <span
                className="h-px w-8 bg-gradient-to-r from-transparent to-white/20"
                aria-hidden="true"
              />
              <ShinyText text="Personal Data Economy · Built on Stellar" speed={4.5} />
              <span
                className="h-px w-8 bg-gradient-to-l from-transparent to-white/20"
                aria-hidden="true"
              />
            </div>

            <h1 className="mx-auto max-w-4xl font-brand text-4xl font-semibold tracking-[-0.03em] text-offwhite sm:text-6xl lg:text-[68px] leading-[1.05]">
              <BlurText
                text="Your Data. Your Terms. Your Earnings."
                delay={70}
                highlightWords={["Earnings."]}
                className="justify-center"
              />
            </h1>

            <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-[17px]">
              Encrypt your personal datasets, approve purpose-bound analytics
              without sharing raw rows, and receive transparent payouts every
              time your data creates value.
            </p>

            <div className="mt-9 flex flex-wrap items-center justify-center gap-5">
              <Magnet strength={0.16}>
                <Link href={user ? homePath : "/login"}>
                  <Button size="lg" className="h-12 px-7">
                    Launch OVRO
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </Magnet>
              <a
                href="#how-it-works"
                className="inline-flex h-12 items-center gap-2 px-2 text-sm font-medium text-muted transition-colors hover:text-offwhite"
              >
                See how it works
                <ArrowRight className="h-3.5 w-3.5 text-lime-electric/80" />
              </a>
            </div>
          </div>
        </section>

        {/* How It Works — Single Editorial Rail inside Spotlight Surface */}
        <section id="how-it-works" className="mx-auto max-w-7xl px-6 py-24">
          <AnimatedContent>
            <div className="mb-12 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-xl">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-lime-electric/90">
                  Protocol Flow
                </p>
                <h2 className="mt-2.5 font-brand text-2xl font-semibold tracking-tight text-offwhite sm:text-3xl">
                  From encrypted vault to verified payout.
                </h2>
              </div>
              <p className="max-w-sm text-sm text-muted">
                Raw rows never leave your vault. Only approved, differentially
                private aggregates reach buyers.
              </p>
            </div>
          </AnimatedContent>

          <AnimatedContent delay={80}>
            <SpotlightCard className="p-0">
              <div className="grid divide-y divide-white/[0.07] md:grid-cols-3 md:divide-x md:divide-y-0">
                {[
                  {
                    step: "01",
                    title: "Encrypt in Your Vault",
                    desc: "Upload fitness, mobility, retail, or media datasets. Every file is sealed with AES-256-GCM before storage.",
                  },
                  {
                    step: "02",
                    title: "License on Your Terms",
                    desc: "Review incoming requests with explicit purpose, duration, and budget. Approve, decline, or revoke future access anytime.",
                  },
                  {
                    step: "03",
                    title: "Compute & Settle",
                    desc: "Isolated workers return only privacy-protected aggregates while Stellar distributes revenue fairly to contributors.",
                  },
                ].map((item) => (
                  <div key={item.step} className="p-8 lg:p-10">
                    <span className="font-mono text-xs tracking-[0.14em] text-lime-electric/85">
                      {item.step}
                    </span>
                    <h3 className="mt-5 font-brand text-lg font-semibold tracking-tight text-offwhite">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-muted">
                      {item.desc}
                    </p>
                  </div>
                ))}
              </div>
            </SpotlightCard>
          </AnimatedContent>
        </section>

        {/* Soft center-fading divider */}
        <div
          aria-hidden="true"
          className="mx-auto h-px max-w-5xl bg-gradient-to-r from-transparent via-white/[0.08] to-transparent"
        />

        {/* Individuals & Organizations — Interactive Segmented Panel */}
        <section id="audience" className="mx-auto max-w-7xl px-6 py-24">
          <AnimatedContent>
            <div className="mb-10 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-lime-electric/90">
                  Built for Both Sides
                </p>
                <h2 className="mt-2.5 font-brand text-2xl font-semibold tracking-tight text-offwhite sm:text-3xl">
                  Two roles, one verifiable standard.
                </h2>
              </div>

              {/* Clean Segmented Control */}
              <div
                role="tablist"
                aria-label="Audience role"
                className="inline-flex rounded-xl border border-white/[0.08] bg-graphite/70 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={audience === "individual"}
                  onClick={() => setAudience("individual")}
                  className={`rounded-lg px-4 py-2 text-xs font-medium transition-all duration-200 ${
                    audience === "individual"
                      ? "bg-lime-electric text-obsidian"
                      : "text-muted hover:text-offwhite"
                  }`}
                >
                  Individuals
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={audience === "organization"}
                  onClick={() => setAudience("organization")}
                  className={`rounded-lg px-4 py-2 text-xs font-medium transition-all duration-200 ${
                    audience === "organization"
                      ? "bg-lime-electric text-obsidian"
                      : "text-muted hover:text-offwhite"
                  }`}
                >
                  Organizations
                </button>
              </div>
            </div>
          </AnimatedContent>

          <AnimatedContent delay={80}>
            <SpotlightCard className="p-8 lg:p-12">
              {audience === "individual" ? (
                <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
                  <div className="lg:col-span-5">
                    <h3 className="font-brand text-2xl font-semibold tracking-tight text-offwhite sm:text-3xl">
                      Own your data, control every use.
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-muted">
                      Decide which categories are discoverable, set your own
                      terms, and earn transparent payouts whenever approved
                      analyses run.
                    </p>
                    <div className="mt-7">
                      <Link href={user ? homePath : "/login"}>
                        <Button size="md">
                          Open Personal Vault
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                  </div>

                  <div className="divide-y divide-white/[0.07] lg:col-span-7 lg:pl-6">
                    {[
                      {
                        label: "Granular Permissions",
                        detail:
                          "Define allowed purposes, maximum license duration, and minimum payout thresholds per dataset.",
                      },
                      {
                        label: "Instant Future Revocation",
                        detail:
                          "Revoking a license immediately blocks all subsequent compute executions against your vault.",
                      },
                      {
                        label: "Data Usage Passport",
                        detail:
                          "Export a complete JSON or CSV ledger of every requester, analysis, license term, and payout.",
                      },
                    ].map((row) => (
                      <div key={row.label} className="py-5 first:pt-0 last:pb-0">
                        <div className="text-sm font-medium text-offwhite">
                          {row.label}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted">
                          {row.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
                  <div className="lg:col-span-5">
                    <h3 className="font-brand text-2xl font-semibold tracking-tight text-offwhite sm:text-3xl">
                      Ethical insights without raw PII risk.
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-muted">
                      Discover consented data pools, submit purpose-bound
                      license requests, and run isolated analytics with
                      provable on-chain settlement.
                    </p>
                    <div className="mt-7">
                      <Link href={user ? homePath : "/login"}>
                        <Button size="md">
                          Explore Marketplace
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                  </div>

                  <div className="divide-y divide-white/[0.07] lg:col-span-7 lg:pl-6">
                    {[
                      {
                        label: "Targeted Pool Discovery",
                        detail:
                          "Filter anonymized cohorts by category, freshness, and quality score before committing budget.",
                      },
                      {
                        label: "Privacy-Preserving Compute",
                        detail:
                          "Isolated Python workers enforce k-anonymity and Laplace differential privacy on every output.",
                      },
                      {
                        label: "Verifiable Stellar Settlement",
                        detail:
                          "Every license hash, compute attestation, and USDC payout split is auditable on Stellar.",
                      },
                    ].map((row) => (
                      <div key={row.label} className="py-5 first:pt-0 last:pb-0">
                        <div className="text-sm font-medium text-offwhite">
                          {row.label}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted">
                          {row.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </SpotlightCard>
          </AnimatedContent>
        </section>

        {/* Soft center-fading divider */}
        <div
          aria-hidden="true"
          className="mx-auto h-px max-w-5xl bg-gradient-to-r from-transparent via-white/[0.08] to-transparent"
        />

        {/* Security & Privacy — Frameless Editorial Spec Sheet */}
        <section id="security" className="mx-auto max-w-7xl px-6 py-24">
          <AnimatedContent>
            <div className="grid gap-12 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-lime-electric/90">
                  Security Architecture
                </p>
                <h2 className="mt-2.5 font-brand text-2xl font-semibold tracking-tight text-offwhite sm:text-3xl">
                  Privacy isn&apos;t a promise. It&apos;s enforced.
                </h2>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
                  Every layer separates personal data from on-chain proofs,
                  ensuring verifiable consent without exposing identity.
                </p>

                <a
                  href="https://stellar.expert/explorer/testnet/contract/CB3J3TGNHX5OYR477ZT2ABC2O6PY53WLXQDEWMQ7T6U7S7AWNWKFNEQX"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-6 inline-flex items-center gap-2 font-mono text-xs text-muted transition-colors hover:text-lime-electric"
                >
                  <span>Soroban Contract · CB3J3T…FNEQX</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>

              <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:col-span-7">
                {[
                  {
                    kicker: "01 / ENCRYPTION",
                    title: "AES-256-GCM Vault",
                    sub: "Every uploaded dataset is encrypted at rest with per-asset authenticated integrity tags.",
                  },
                  {
                    kicker: "02 / COMPUTE",
                    title: "Consent-to-Compute",
                    sub: "Ephemeral isolated workers enforce k ≥ 5 cohort suppression and Laplace differential privacy.",
                  },
                  {
                    kicker: "03 / LEDGER",
                    title: "Zero On-Chain PII",
                    sub: "Only pseudonymous hashes, license references, and settlement proofs are committed on Stellar.",
                  },
                  {
                    kicker: "04 / COMPLIANCE",
                    title: "GDPR & KVKK Aligned",
                    sub: "Purpose-bound authorization, expiration checks, audit logs, and an exportable Data Usage Passport.",
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="border-t border-white/[0.08] pt-5"
                  >
                    <span className="font-mono text-[10px] tracking-[0.16em] text-muted">
                      {item.kicker}
                    </span>
                    <h3 className="mt-2 text-sm font-semibold text-offwhite">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      {item.sub}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </AnimatedContent>
        </section>

        {/* Soft center-fading divider above footer */}
        <div
          aria-hidden="true"
          className="mx-auto h-px max-w-7xl bg-gradient-to-r from-transparent via-white/[0.08] to-transparent"
        />

        {/* Minimal Footer */}
        <footer className="py-10">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 sm:flex-row">
            <OvroLogo size={28} wordmarkSize="sm" />
            <span className="text-xs text-muted">
              OVRO · The People&apos;s Data Economy
            </span>
          </div>
        </footer>
      </div>
  );
}
