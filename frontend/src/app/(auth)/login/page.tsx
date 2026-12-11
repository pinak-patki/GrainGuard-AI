"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Loader2, Lock, Mail, Sprout } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
            "This email was created before instant onboarding was enabled. Please confirm your inbox link or register with a new account."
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f7f8f5] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[#e2e6df] bg-white p-7 shadow-xs">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#143326] text-[#d8f3dc]">
            <Sprout className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#143326]">Sign in to GrainGuard AI</h1>
            <p className="text-xs text-[#5b6660]">
              Access your storage units, monitoring, and risk alerts
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 space-y-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>{error}</span>
            </div>
            {suggestRegister && (
              <Link
                href={registerHref}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#143326]"
              >
                Create New Account
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#18221d]">
              Email address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5b6660]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] py-2 pl-9 pr-3 text-sm text-[#18221d] outline-hidden focus:border-[#2d6a4f] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#18221d]">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5b6660]" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] py-2 pl-9 pr-3 text-sm text-[#18221d] outline-hidden focus:border-[#2d6a4f] focus:bg-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1b4332] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#143326] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign In
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-[#e2e6df] pt-4 text-xs text-[#5b6660]">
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
