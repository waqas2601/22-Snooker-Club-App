import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { formatNumber } from "@/lib/format";

export default function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="flex items-center justify-between gap-3 px-4 py-3 border-t border-line text-sm" aria-label="Pagination">
      <p className="muted">
        {formatNumber(from)}–{formatNumber(to)} of {formatNumber(total)}
      </p>
      <div className="flex items-center gap-1">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <FiChevronLeft aria-hidden="true" /> <span className="hidden sm:inline">Previous</span>
        </button>
        <span className="px-2 tabular-nums muted">
          {page} / {pages}
        </span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page">
          <span className="hidden sm:inline">Next</span> <FiChevronRight aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
