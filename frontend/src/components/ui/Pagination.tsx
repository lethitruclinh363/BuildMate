import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useI18n } from '@/locales';

export interface PaginationProps {
  page: number;
  totalPages: number;
  total?: number;
  limit?: number;
  onPageChange: (page: number) => void;
  onLimitChange?: (limit: number) => void;
  limitOptions?: number[];
  showLimitSelector?: boolean;
  showSummary?: boolean;
  className?: string;
  disabled?: boolean;
}

export function Pagination({
  page,
  totalPages,
  total,
  limit = 20,
  onPageChange,
  onLimitChange,
  limitOptions = [20, 50, 100],
  showLimitSelector = true,
  showSummary = true,
  className = '',
  disabled = false,
}: PaginationProps) {
  const { t } = useI18n();
  if (total === 0 || totalPages === 0) return null;

  const safeTotalPages = Math.max(1, totalPages || 1);
  const safeCurrentPage = Math.min(Math.max(1, page || 1), safeTotalPages);

  const getPageNumbers = () => {
    if (safeTotalPages <= 7) {
      return Array.from({ length: safeTotalPages }, (_, i) => i + 1);
    }
    if (safeCurrentPage <= 4) {
      return [1, 2, 3, 4, 5, '...', safeTotalPages];
    }
    if (safeCurrentPage >= safeTotalPages - 3) {
      return [
        1,
        '...',
        safeTotalPages - 4,
        safeTotalPages - 3,
        safeTotalPages - 2,
        safeTotalPages - 1,
        safeTotalPages,
      ];
    }
    return [
      1,
      '...',
      safeCurrentPage - 1,
      safeCurrentPage,
      safeCurrentPage + 1,
      '...',
      safeTotalPages,
    ];
  };

  const pages = getPageNumbers();

  const startRecord = total === 0 ? 0 : (safeCurrentPage - 1) * limit + 1;
  const endRecord = total !== undefined ? Math.min(safeCurrentPage * limit, total) : safeCurrentPage * limit;

  return (
    <div
      className={`flex flex-col sm:flex-row items-center justify-between gap-4 py-4 px-2 select-none ${className}`}
    >
      {/* Summary & Limit selector */}
      <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-slate-600">
        {showSummary && (
          <div>
            {total !== undefined ? (
              <span>{t('pagination.showing', { start: startRecord, end: endRecord, total })}</span>
            ) : (
              <span>{t('pagination.pageOf', { page: safeCurrentPage, total: safeTotalPages })}</span>
            )}
          </div>
        )}

        {showLimitSelector && onLimitChange && (
          <div className="flex items-center gap-1.5 ml-auto sm:ml-2">
            <span className="text-slate-500">{t('pagination.perPage')}</span>
            <select
              value={limit}
              disabled={disabled}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              aria-label={t('pagination.perPage')}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs sm:text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-400 focus:border-[#173B4F] focus:outline-none focus:ring-1 focus:ring-[#173B4F] disabled:opacity-50"
            >
              {limitOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} {t('pagination.records')}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Pagination controls */}
      {safeTotalPages > 1 && (
        <div className="flex items-center gap-1">
          {/* First page */}
          <button
            type="button"
            onClick={() => onPageChange(1)}
            disabled={disabled || safeCurrentPage <= 1}
            aria-label={t('pagination.firstPage')}
            title={t('pagination.firstPage')}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>

          {/* Previous page */}
          <button
            type="button"
            onClick={() => onPageChange(safeCurrentPage - 1)}
            disabled={disabled || safeCurrentPage <= 1}
            aria-label={t('pagination.previousPage')}
            title={t('pagination.previousPage')}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {/* Page numbers */}
          <div className="flex items-center gap-1">
            {pages.map((p, idx) => {
              if (p === '...') {
                return (
                  <span
                    key={`ellipsis-${idx}`}
                    className="flex h-8 w-6 sm:h-9 sm:w-8 items-center justify-center text-xs text-slate-400"
                  >
                    ...
                  </span>
                );
              }
              const pageNum = Number(p);
              const isCurrent = pageNum === safeCurrentPage;
              return (
                <button
                  key={`page-${pageNum}`}
                  type="button"
                  onClick={() => onPageChange(pageNum)}
                  disabled={disabled}
                  className={`flex h-8 min-w-[2rem] px-2 sm:h-9 sm:min-w-[2.25rem] items-center justify-center rounded-lg text-xs sm:text-sm font-semibold transition ${
                    isCurrent
                      ? 'border border-[#173B4F] bg-[#173B4F] text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50'
                  }`}
                >
                  {pageNum}
                </button>
              );
            })}
          </div>

          {/* Next page */}
          <button
            type="button"
            onClick={() => onPageChange(safeCurrentPage + 1)}
            disabled={disabled || safeCurrentPage >= safeTotalPages}
            aria-label={t('pagination.nextPage') || 'Trang sau'}
            title={t('pagination.nextPage') || 'Trang sau'}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          {/* Last page */}
          <button
            type="button"
            onClick={() => onPageChange(safeTotalPages)}
            disabled={disabled || safeCurrentPage >= safeTotalPages}
            aria-label={t('pagination.lastPage')}
            title={t('pagination.lastPage')}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
