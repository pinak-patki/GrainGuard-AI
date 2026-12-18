"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Sprout,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ApiError, registerAccount } from "@/lib/api-client";

type PublicRole = "farmer" | "warehouse_admin";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<PublicRole>("farmer");
  const [organizationName, setOrganizationName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [alreadyExists, setAlreadyExists] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const prefill = params.get("email");
    if (prefill) setEmail(prefill);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAlreadyExists(false);

    if (role === "warehouse_admin" && organizationName.trim().length < 2) {
      setError("Please enter your organization or warehouse name.");
      return;
    }

    setLoading(true);
    try {
      await registerAccount({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        role,
        organization_name:
          role === "warehouse_admin" ? organizationName.trim() : undefined,
      });

      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      router.push("/dashboard");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("An account with this email already exists. Sign in to continue.");
        setAlreadyExists(true);
      } else {
        setError(err instanceof Error ? err.message : "Registration failed.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f6f7f4] px-4 py-8 sm:py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#e1e6de] bg-white p-6 shadow-[0_8px_24px_-12px_rgba(20,51,38,0.12)] sm:p-7">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#143326] text-[#d8f3dc]">
            <Sprout className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#143326]">
              Create GrainGuard Account
            </h1>
            <p className="text-xs text-[#58655e]">
              Set up your storage workspace and start monitoring right away
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 space-y-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            {alreadyExists && (
              <Link
                href="/login"
                className="inline-flex min-h-[36px] items-center rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Go to Sign In →
              </Link>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="reg-name" className="mb-1.5 block text-xs font-medium text-[#18221d]">
              Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#58655e]" />
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Asha Patel"
                className="min-h-[44px] w-full rounded-lg border border-[#e1e6de] bg-[#f6f7f4] py-2 pl-9 pr-3 text-base text-[#18221d] outline-hidden transition focus:border-[#2d6a4f] focus:bg-white sm:min-h-[40px] sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className="mb-1.5 block text-xs font-medium text-[#18221d]">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#58655e]" />
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-[44px] w-full rounded-lg border border-[#e1e6de] bg-[#f6f7f4] py-2 pl-9 pr-3 text-base text-[#18221d] outline-hidden transition focus:border-[#2d6a4f] focus:bg-white sm:min-h-[40px] sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-password" className="mb-1.5 block text-xs font-medium text-[#18221d]">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#58655e]" />
              <input
                id="reg-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="min-h-[44px] w-full rounded-lg border border-[#e1e6de] bg-[#f6f7f4] py-2 pl-9 pr-10 text-base text-[#18221d] outline-hidden transition focus:border-[#2d6a4f] focus:bg-white sm:min-h-[40px] sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#58655e] hover:bg-[#e1e6de]/50 hover:text-[#143326]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-[#18221d]">Account Role</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setRole("farmer")}
                className={`min-h-[56px] rounded-xl border px-3 py-2 text-left text-xs transition ${
                  role === "farmer"
                    ? "border-[#1b4332] bg-[#e9f5ee] font-semibold text-[#143326]"
                    : "border-[#e1e6de] bg-[#f6f7f4] text-[#58655e] hover:bg-white"
                }`}
              >
                Farmer / Owner
                <span className="mt-0.5 block text-[11px] font-normal">
                  Personal silos & batches
                </span>
              </button>
              <button
                type="button"
                onClick={() => setRole("warehouse_admin")}
                className={`min-h-[56px] rounded-xl border px-3 py-2 text-left text-xs transition ${
                  role === "warehouse_admin"
                    ? "border-[#1b4332] bg-[#e9f5ee] font-semibold text-[#143326]"
                    : "border-[#e1e6de] bg-[#f6f7f4] text-[#58655e] hover:bg-white"
                }`}
              >
                Warehouse Admin
                <span className="mt-0.5 block text-[11px] font-normal">
                  Organization multi-unit
                </span>
              </button>
            </div>
          </div>

          {role === "warehouse_admin" && (
            <div>
              <label htmlFor="reg-org" className="mb-1.5 block text-xs font-medium text-[#18221d]">
                Organization / Warehouse Name
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#58655e]" />
                <input
                  id="reg-org"
                  type="text"
                  required
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="GreenHarvest Grain Co-op"
                  className="min-h-[44px] w-full rounded-lg border border-[#e1e6de] bg-[#f6f7f4] py-2 pl-9 pr-3 text-base text-[#18221d] outline-hidden transition focus:border-[#2d6a4f] focus:bg-white sm:min-h-[40px] sm:text-sm"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1b4332] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#143326] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Account & Enter Workspace
          </button>
        </form>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#e1e6de] pt-4 text-xs text-[#58655e]">
          <Link href="/" className="hover:text-[#143326]">
            ← Back to Home
          </Link>
          <span>
            Already registered?{" "}
            <Link href="/login" className="font-semibold text-[#1b4332] hover:underline">
              Sign in
            </Link>
          </span>
        </div>
      </div>
    </div>
  );
}
