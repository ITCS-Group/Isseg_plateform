import type { PaginationMeta } from "@/lib/pagination";

interface PaginationBarProps {
  meta: PaginationMeta;
  onPageChange: (page: number) => void;
  /** Libellé au pluriel de l'élément compté, ex. "ouvrage(s)". */
  itemLabel: string;
}

export function PaginationBar({ meta, onPageChange, itemLabel }: PaginationBarProps) {
  const totalPages = Math.max(1, meta.totalPages);
  return (
    <div className="mt-4 flex flex-col gap-2 text-sm text-navy/60 sm:flex-row sm:items-center sm:justify-between">
      <span>
        Page {meta.page} / {totalPages} · {meta.total} {itemLabel}
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, meta.page - 1))}
          disabled={meta.page <= 1}
          className="flex-1 rounded-lg border border-navy/20 bg-white px-3 py-1.5 text-navy disabled:opacity-40 sm:flex-none"
        >
          Précédent
        </button>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, meta.page + 1))}
          disabled={meta.page >= totalPages}
          className="flex-1 rounded-lg border border-navy/20 bg-white px-3 py-1.5 text-navy disabled:opacity-40 sm:flex-none"
        >
          Suivant
        </button>
      </div>
    </div>
  );
}
