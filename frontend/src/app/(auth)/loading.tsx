import { Sprout } from "lucide-react";

export default function AuthLoading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f7f8f5] px-4 py-10">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-[#e2e6df] bg-white p-7 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#143326] text-[#d8f3dc]">
            <Sprout className="h-5 w-5 animate-pulse" />
          </div>
          <div className="space-y-1.5">
            <div className="h-4 w-40 animate-pulse rounded bg-[#e2e6df]" />
            <div className="h-3 w-52 animate-pulse rounded bg-[#eef1ec]" />
          </div>
        </div>
        <div className="space-y-3">
          <div className="h-10 w-full animate-pulse rounded-lg bg-[#eef1ec]" />
          <div className="h-10 w-full animate-pulse rounded-lg bg-[#eef1ec]" />
          <div className="h-10 w-full animate-pulse rounded-lg bg-[#d8f3dc]" />
        </div>
      </div>
    </div>
  );
}
