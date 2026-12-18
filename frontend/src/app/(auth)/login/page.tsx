"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Sprout,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestRegister, setSuggestRegister] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuggestRegister(false);
    setLoading(true);

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        const msg = signInError.message.toLowerCase();
        if (msg.includes("invalid login credentials")) {
          setError(
            "No matching account or incorrect password. If you are a new user, create a new account first."
          );
          setSuggestRegister(true);
        } else if (msg.includes("email not confirmed")) {
          setError(
            "This email requires confirmation. Please check your inbox link or register with a new account."
          );
          setSuggestRegister(true);
        } else {
          setError(signInError.message);
        }
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const nextPath = params.get("next");
      const safeNext =
        nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : "/dashboard";

      router.push(safeNext);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sign in.");
    } finally {
      setLoading(false);
    }
  };

  const registerHref = email.trim()
    ? `/register?email=${encodeURIComponent(email.trim())}`
    : "/register";

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f6f7f3] px-4 py-8 sm:py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#dfe4dc] bg-white p-6 shadow-[0_8px_24px_-12px_rgba(20,51,38,0.12)] sm:p-7">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#143326] text-[#d8f3dc]">
            <Sprout className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-lg font-bold tracking-tight text-[#143326]">
              Sign in to GrainGuard AI
            </h1>
            <p className="text-xs text-[#56615b]">
              Access your storage units, monitoring, and risk alerts
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>{error}</span>
            </div>
            {suggestRegister && (
              <Link
                href={registerHref}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#143326]"
              >
                Create New Account
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-[#151f1a]">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#56615b]" />
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-[44px] w-full rounded-lg border border-[#dfe4dc] bg-[#f6f7f3] py-2 pl-9 pr-3 text-base text-[#151f1a] outline-hidden transition focus:border-[#2d6a4f] focus:bg-white sm:min-h-[40px] sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-xs font-medium text-[#151f1a]">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#56615b]" />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="min-h-[44px] w-full rounded-lg border border-[#dfe4dc] bg-[#f6f7f3] py-2 pl-9 pr-10 text-base text-[#151f1a] outline-hidden transition focus:border-[#2d6a4f] focus:bg-white sm:min-h-[40px] sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#56615b] hover:bg-[#dfe4dc]/50 hover:text-[#143326]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1b4332] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#143326] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign In
          </button>
        </form>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#dfe4dc] pt-4 text-xs text-[#56615b]">
          <Link href="/" className="hover:text-[#143326]">
            ← Back to Home
          </Link>
          <span>
            New here?{" "}
            <Link href={registerHref} className="font-semibold text-[#1b4332] hover:underline">
              Create an account
            </Link>
          </span>
        </div>
      </div>
    </div>
  );
}
