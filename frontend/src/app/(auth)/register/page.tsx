"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f7f8f5] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[#e2e6df] bg-white p-7 shadow-xs">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#143326] text-[#d8f3dc]">
            <Sprout className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#143326]">Create GrainGuard Account</h1>
            <p className="text-xs text-[#5b6660]">
              Sign up and enter your workspace right away
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            {alreadyExists && (
              <Link
                href="/login"
                className="inline-block rounded-lg bg-[#1b4332] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Go to Sign In →
              </Link>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#18221d]">
              Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5b6660]" />
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Asha Patel"
                className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] py-2 pl-9 pr-3 text-sm text-[#18221d] outline-hidden focus:border-[#2d6a4f] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#18221d]">
              Email Address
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
                placeholder="Minimum 6 characters"
                className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] py-2 pl-9 pr-3 text-sm text-[#18221d] outline-hidden focus:border-[#2d6a4f] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#18221d]">
              Account Role
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRole("farmer")}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  role === "farmer"
                    ? "border-[#1b4332] bg-[#e9f5ee] font-semibold text-[#143326]"
                    : "border-[#e2e6df] bg-[#f7f8f5] text-[#5b6660]"
                }`}
              >
                Farmer / Owner
                <span className="mt-0.5 block text-[10px] font-normal">
                  Personal silos & batches
                </span>
              </button>
              <button
                type="button"
                onClick={() => setRole("warehouse_admin")}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  role === "warehouse_admin"
                    ? "border-[#1b4332] bg-[#e9f5ee] font-semibold text-[#143326]"
                    : "border-[#e2e6df] bg-[#f7f8f5] text-[#5b6660]"
                }`}
              >
                Warehouse Admin
                <span className="mt-0.5 block text-[10px] font-normal">
                  Organization multi-unit
                </span>
              </button>
            </div>
          </div>

          {role === "warehouse_admin" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#18221d]">
                Organization / Warehouse Name
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5b6660]" />
                <input
                  type="text"
                  required
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="GreenHarvest Grain Co-op"
                  className="w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] py-2 pl-9 pr-3 text-sm text-[#18221d] outline-hidden focus:border-[#2d6a4f] focus:bg-white"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1b4332] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#143326] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Account & Enter Workspace
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-[#e2e6df] pt-4 text-xs text-[#5b6660]">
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
