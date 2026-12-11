export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div
        role="progressbar"
        aria-label="Loading content view"
        className="h-1 w-full overflow-hidden rounded-full bg-[#d8f3dc]"
      >
        <div className="gg-loading-bar h-full w-2/5 rounded-r-full bg-[#1b4332]" />
      </div>

      <div className="space-y-2">
        <div className="h-7 w-52 animate-pulse rounded-lg bg-[#e2e6df]" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded-lg bg-[#eef1ec]" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-xl border border-[#e2e6df] bg-white p-5"
          />
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-64 animate-pulse rounded-xl border border-[#e2e6df] bg-white p-5" />
        <div className="h-64 animate-pulse rounded-xl border border-[#e2e6df] bg-white p-5" />
      </div>
    </div>
  );
}
