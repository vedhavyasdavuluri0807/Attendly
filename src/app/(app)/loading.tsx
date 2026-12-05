export default function AppSectionLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6" aria-busy="true" aria-label="Loading page">
      <div className="animate-pulse space-y-6">
        <div className="h-44 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 rounded-full bg-slate-200" />
            <div className="flex-1 space-y-3">
              <div className="h-6 w-56 rounded-lg bg-slate-200" />
              <div className="h-4 w-72 rounded-md bg-slate-100" />
              <div className="h-8 w-44 rounded-lg bg-slate-100" />
            </div>
          </div>
        </div>
        <div className="h-64 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="h-5 w-48 rounded-md bg-slate-200" />
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="h-28 rounded-xl bg-slate-100" />
            <div className="h-28 rounded-xl bg-slate-100" />
          </div>
        </div>
      </div>
    </main>
  );
}
