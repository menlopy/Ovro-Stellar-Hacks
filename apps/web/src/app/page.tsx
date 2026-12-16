"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Cpu,
  Database,
  FileCheck2,
  Lock,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { OvroLogo } from "@/components/layout/OvroLogo";
import { Badge, Button } from "@/components/ui/primitives";
import { BlurText } from "@/components/react-bits/BlurText";
import { ShinyText } from "@/components/react-bits/ShinyText";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import { Magnet } from "@/components/react-bits/Magnet";
import { AnimatedContent } from "@/components/react-bits/AnimatedContent";
import { ClickSpark } from "@/components/react-bits/ClickSpark";
import { OvroDottedWaves } from "@/components/react-bits/OvroDottedWaves";
import { useAuth } from "@/lib/auth-context";

export default function LandingPage() {
  const { user } = useAuth();

  const homePath =
    user?.role === "ORGANIZATION"
      ? "/org"
      : user?.role === "ADMIN"
      ? "/admin"
      : "/dashboard";

  return (
    <ClickSpark sparkColor="#B7F34A" sparkSize={8} sparkRadius={16} sparkCount={8}>
      <div className="relative min-h-screen overflow-x-hidden bg-obsidian text-offwhite">
        {/* Clean Product Navbar */}
        <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-obsidian/85 backdrop-blur-md">
          <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6">
            <Link href="/">
              <OvroLogo size={36} wordmarkSize="lg" />
            </Link>

            <nav className="hidden items-center gap-8 text-[13px] font-medium text-muted md:flex">
              <a href="#how-it-works" className="hover:text-offwhite transition-colors">
                How It Works
              </a>
              <a href="#individuals" className="hover:text-offwhite transition-colors">
                Individuals
              </a>
              <a href="#organizations" className="hover:text-offwhite transition-colors">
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
        </header>

        {/* Full-Width Dotted Waves Hero — Clean Typography Above, Rolling Wave Horizon Across Full Width */}
        <section className="relative flex min-h-[84svh] flex-col justify-center overflow-hidden border-b border-white/[0.07]">
          {/* Full-width fluid Dotted Waves horizon */}
          <div className="pointer-events-none absolute inset-0 z-0">
            <OvroDottedWaves />
          </div>

          <div className="relative z-10 mx-auto w-full max-w-5xl px-6 pb-36 pt-20 text-center lg:pb-44 lg:pt-24">
            <div className="mb-7 inline-flex items-center gap-2.5 rounded-full border border-white/[0.09] bg-graphite/75 px-4 py-1.5 text-xs backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-lime-electric" />
              <ShinyText text="Personal Data Economy · Built on Stellar" speed={4.5} />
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

            <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
              <Magnet strength={0.16}>
                <Link href={user ? homePath : "/login"}>
                  <Button size="lg" className="h-12 px-7">
                    Launch OVRO
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </Magnet>
              <Link href="/login">
                <Button variant="secondary" size="lg" className="h-12 px-7">
                  Create Account
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* How It Works — Clean 3-Step Flow */}
        <section id="how-it-works" className="mx-auto max-w-7xl px-6 py-20">
          <AnimatedContent>
            <div className="mb-10 max-w-xl">
              <h2 className="font-brand text-2xl font-semibold tracking-tight text-offwhite sm:text-3xl">
                How OVRO works
              </h2>
              <p className="mt-2 text-sm text-muted">
                Full data ownership from encrypted storage to transparent payout.
              </p>
            </div>
          </AnimatedContent>

          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                step: "01",
                icon: <Database className="h-4 w-4 text-lime-electric" />,
                title: "Encrypt in Your Vault",
                desc: "Upload fitness, mobility, retail, or media datasets. Every file is encrypted with AES-256-GCM before storage.",
              },
              {
                step: "02",
                icon: <FileCheck2 className="h-4 w-4 text-lime-electric" />,
                title: "License on Your Terms",
                desc: "Review incoming requests with clear purpose, duration, and payout. Approve, decline, or revoke future access anytime.",
              },
              {
                step: "03",
                icon: <Scale className="h-4 w-4 text-lime-electric" />,
                title: "Compute & Earn",
                desc: "Isolated analytics deliver only differentially private aggregates while revenue splits fairly to every contributor.",
              },
            ].map((item, idx) => (
              <AnimatedContent key={item.step} delay={idx * 90}>
                <SpotlightCard className="h-full p-6">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-obsidian">
                      {item.icon}
                    </div>
                    <span className="font-mono text-xs text-muted">{item.step}</span>
                  </div>
                  <h3 className="mt-5 text-base font-semibold text-offwhite">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    {item.desc}
                  </p>
                </SpotlightCard>
              </AnimatedContent>
            ))}
          </div>
        </section>

        {/* Individuals & Organizations */}
        <section className="border-t border-white/[0.07] bg-graphite-subtle/40 py-20">
          <div className="mx-auto grid max-w-7xl gap-6 px-6 lg:grid-cols-2">
            <AnimatedContent>
              <SpotlightCard id="individuals" className="h-full p-7">
                <Badge variant="lime">FOR INDIVIDUALS</Badge>
                <h3 className="mt-4 font-brand text-xl font-semibold text-offwhite">
                  Own your data, control every use
                </h3>
                <ul className="mt-5 space-y-2.5 text-xs text-muted">
                  {[
                    "Granular rules for allowed purposes, max term, and minimum payout",
                    "Instant revocation that blocks all subsequent compute executions",
                    "Exportable Data Usage Passport tracking every analysis and payout",
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime-electric" />
                      <span className="text-offwhite/85">{line}</span>
                    </li>
                  ))}
                </ul>
              </SpotlightCard>
            </AnimatedContent>

            <AnimatedContent delay={100}>
              <SpotlightCard id="organizations" className="h-full p-7">
                <Badge variant="neutral">FOR ORGANIZATIONS</Badge>
                <h3 className="mt-4 font-brand text-xl font-semibold text-offwhite">
                  Ethical insights without raw PII risk
                </h3>
                <ul className="mt-5 space-y-2.5 text-xs text-muted">
                  {[
                    "Filter anonymized data pools by category, quality score, and cohort",
                    "Run isolated Python analytics with verified k-anonymity and Laplace DP",
                    "Auditable consent records and transparent USDC settlement on Stellar",
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime-electric" />
                      <span className="text-offwhite/85">{line}</span>
                    </li>
                  ))}
                </ul>
              </SpotlightCard>
            </AnimatedContent>
          </div>
        </section>

        {/* Security & Privacy Trust Strip */}
        <section id="security" className="border-t border-white/[0.07] py-16">
          <AnimatedContent>
            <div className="mx-auto max-w-7xl px-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    icon: <Lock className="h-4 w-4 text-lime-electric" />,
                    title: "AES-256-GCM Vault",
                    sub: "Encrypted at rest with per-dataset integrity tags",
                  },
                  {
                    icon: <Cpu className="h-4 w-4 text-lime-electric" />,
                    title: "Consent-to-Compute",
                    sub: "Isolated workers with k ≥ 5 and Laplace DP",
                  },
                  {
                    icon: <ShieldCheck className="h-4 w-4 text-lime-electric" />,
                    title: "Zero On-Chain PII",
                    sub: "Only pseudonymous hashes committed on Stellar",
                  },
                  {
                    icon: <Scale className="h-4 w-4 text-lime-electric" />,
                    title: "GDPR & KVKK Ready",
                    sub: "Auditable consent log and exportable passport",
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="rounded-lg border border-border bg-graphite/70 p-4"
                  >
                    <div className="flex items-center gap-2.5">
                      {item.icon}
                      <span className="text-xs font-semibold text-offwhite">
                        {item.title}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-muted">{item.sub}</p>
                  </div>
                ))}
              </div>
            </div>
          </AnimatedContent>
        </section>

        {/* Minimal Footer */}
        <footer className="border-t border-white/[0.07] py-8">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 sm:flex-row">
            <OvroLogo size={28} wordmarkSize="sm" />
            <span className="text-xs text-muted">
              OVRO · The People&apos;s Data Economy
            </span>
          </div>
        </footer>
      </div>
    </ClickSpark>
  );
}
