"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { OvroLogo } from "@/components/layout/OvroLogo";
import { Button, Input } from "@/components/ui/primitives";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";

export default function LoginPage() {
  const { login, register } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [role, setRole] = useState<"INDIVIDUAL" | "ORGANIZATION">("INDIVIDUAL");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [organizationDomain, setOrganizationDomain] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirectForRole = (userRole: string) => {
    if (userRole === "ORGANIZATION") router.push("/org");
    else if (userRole === "ADMIN") router.push("/admin");
    else router.push("/dashboard");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (mode === "login") {
        const user = await login(email, password);
        redirectForRole(user.role);
      } else {
        const user = await register({
          email,
          password,
          displayName,
          role,
          organizationName:
            role === "ORGANIZATION" ? organizationName : undefined,
          organizationDomain:
            role === "ORGANIZATION" ? organizationDomain : undefined,
        });
        redirectForRole(user.role);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-obsidian px-4 py-12 text-offwhite">
      <div className="mb-9">
        <Link href="/">
          <OvroLogo size={46} wordmarkSize="xl" />
        </Link>
      </div>

      <SpotlightCard className="w-full max-w-md p-6 sm:p-7">
        <div className="mb-6 flex items-center gap-1.5 rounded-md border border-border bg-obsidian p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`flex-1 rounded py-2 text-xs font-medium transition-colors ${
              mode === "login"
                ? "bg-graphite text-offwhite"
                : "text-muted hover:text-offwhite"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`flex-1 rounded py-2 text-xs font-medium transition-colors ${
              mode === "register"
                ? "bg-graphite text-offwhite"
                : "text-muted hover:text-offwhite"
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRole("INDIVIDUAL")}
                  className={`rounded-md border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                    role === "INDIVIDUAL"
                      ? "border-lime-electric/60 bg-lime-electric/10 text-offwhite"
                      : "border-border bg-obsidian text-muted hover:text-offwhite"
                  }`}
                >
                  Individual
                </button>
                <button
                  type="button"
                  onClick={() => setRole("ORGANIZATION")}
                  className={`rounded-md border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                    role === "ORGANIZATION"
                      ? "border-lime-electric/60 bg-lime-electric/10 text-offwhite"
                      : "border-border bg-obsidian text-muted hover:text-offwhite"
                  }`}
                >
                  Organization
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-muted">
                  Full Name
                </label>
                <Input
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your full name"
                />
              </div>

              {role === "ORGANIZATION" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs text-muted">
                      Organization
                    </label>
                    <Input
                      required
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder="Organization name"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs text-muted">
                      Domain
                    </label>
                    <Input
                      value={organizationDomain}
                      onChange={(e) => setOrganizationDomain(e.target.value)}
                      placeholder="company.com"
                    />
                  </div>
                </div>
              )}
            </>
          )}

          <div>
            <label className="mb-1.5 block text-xs text-muted">Email</label>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@domain.com"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-muted">Password</label>
            <Input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
            />
          </div>

          {error && (
            <div className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
              {error}
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting
              ? "Please wait…"
              : mode === "login"
              ? "Sign In"
              : "Create Account"}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      </SpotlightCard>
    </div>
  );
}
