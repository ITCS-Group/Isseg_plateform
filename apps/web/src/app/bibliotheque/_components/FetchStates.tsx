import { AlertTriangle, Inbox } from "lucide-react";

export function LoadingState({ label = "Chargement…" }: { label?: string }) {
  return (
    <div className="mt-4 rounded-2xl border border-navy/10 bg-white p-5" role="status" aria-live="polite">
      <div className="space-y-3" aria-hidden="true">
        <div className="h-4 w-2/3 animate-pulse rounded bg-navy/10" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-navy/10" />
        <div className="h-4 w-3/4 animate-pulse rounded bg-navy/10" />
      </div>
      <p className="mt-3 text-sm text-navy/50">{label}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      className="mt-4 flex flex-col gap-3 rounded-2xl border border-status-red/30 bg-status-red/5 p-5 sm:flex-row sm:items-center sm:justify-between"
      role="alert"
    >
      <div className="flex min-w-0 items-start gap-2 text-sm text-status-red">
        <AlertTriangle size={18} strokeWidth={1.75} className="mt-0.5 flex-shrink-0" />
        <p className="min-w-0 break-words">{message || "Une erreur est survenue."}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="flex-shrink-0 rounded-lg border border-status-red/40 px-3 py-1.5 text-sm font-medium text-status-red hover:bg-status-red/10"
        >
          Réessayer
        </button>
      )}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-dashed border-navy/20 bg-white p-5 text-sm text-navy/60">
      <Inbox size={18} strokeWidth={1.75} className="flex-shrink-0" />
      <p>{message}</p>
    </div>
  );
}
