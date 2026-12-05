import { AlertTriangle } from "lucide-react";

export function ConfigWarningBanner({ missingEnvVars }: { missingEnvVars: string[] }) {
  if (missingEnvVars.length === 0) return null;

  return (
    <div
      role="alert"
      className="mb-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
      <div>
        <p className="font-semibold">Supabase environment variables required</p>
        <p className="mt-0.5 text-amber-900">
          Set{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
            {missingEnvVars.join(", ")}
          </code>{" "}
          in your deployment environment settings to enable authentication and database operations.
        </p>
      </div>
    </div>
  );
}
