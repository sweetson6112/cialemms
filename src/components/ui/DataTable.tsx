import { useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Printer,
  Search,
} from 'lucide-react';
import { exportTableToPdf, exportToExcel } from '../../lib/exportUtils';

export interface ColumnDef<T> {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  mono?: boolean;
  exportValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T extends { id: number | string }> {
  rows: T[];
  columns: ColumnDef<T>[];
  loading?: boolean;
  searchPlaceholder?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  exportTitle?: string;
  exportSubtitle?: string;
  exportFilename?: string;
  extraFilters?: ReactNode;
  pageSize?: number;
  rowSearchText?: (row: T) => string;
  landscapePdf?: boolean;
}

export function DataTable<T extends { id: number | string }>({
  rows,
  columns,
  loading = false,
  searchPlaceholder = 'Search records…',
  emptyTitle = 'No matching records found',
  emptyDescription = 'Try adjusting your search or filter criteria, or add a new record.',
  emptyAction,
  exportTitle,
  exportSubtitle,
  exportFilename,
  extraFilters,
  pageSize = 12,
  rowSearchText,
  landscapePdf = true,
}: DataTableProps<T>) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => {
      if (rowSearchText) return rowSearchText(row).toLowerCase().includes(q);
      return JSON.stringify(row).toLowerCase().includes(q);
    });
  }, [rows, search, rowSearchText]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const col = columns.find((c) => c.key === sortKey);
    return [...filtered].sort((a, b) => {
      const av = col?.exportValue
        ? col.exportValue(a)
        : ((a as Record<string, unknown>)[sortKey] ?? '');
      const bv = col?.exportValue
        ? col.exportValue(b)
        : ((b as Record<string, unknown>)[sortKey] ?? '');
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filtered, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleExportExcel = () => {
    const exportCols = columns.filter((c) => c.key !== 'actions');
    const data = sorted.map((row) => {
      const obj: Record<string, unknown> = {};
      for (const col of exportCols) {
        obj[col.label] = col.exportValue
          ? col.exportValue(row)
          : ((row as Record<string, unknown>)[col.key] ?? '');
      }
      return obj;
    });
    exportToExcel(exportFilename || 'CIAL_EMMS_Export', exportTitle || 'Records', data);
  };

  const handleExportPdf = () => {
    const exportCols = columns.filter((c) => c.key !== 'actions');
    exportTableToPdf({
      title: exportTitle || 'CIAL EMMS Register',
      subtitle: exportSubtitle,
      filename: exportFilename || 'CIAL_EMMS_Register',
      headers: exportCols.map((c) => c.label),
      rows: sorted.map((row) =>
        exportCols.map((col) =>
          String(
            col.exportValue
              ? col.exportValue(row)
              : ((row as Record<string, unknown>)[col.key] ?? '—'),
          ),
        ),
      ),
      landscape: landscapePdf,
    });
  };

  return (
    <div className="rounded-lg border border-[#DDE3EC] bg-white">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDE3EC] px-4 py-3 no-print">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={searchPlaceholder}
              className="w-full rounded-md border border-[#CBD5E1] bg-white py-1.5 pl-9 pr-3 text-sm text-[#0F1E33] placeholder:text-[#94A3B8] focus:border-[#164E87] focus:outline-none"
            />
          </div>
          {extraFilters}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="mr-2 text-xs text-[#52637A] tabular-nums">
            {sorted.length} record{sorted.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E293B] transition-colors hover:bg-[#F4F6F9] whitespace-nowrap shrink-0"
            title="Export to Excel"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#15803D]" />
            Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E293B] transition-colors hover:bg-[#F4F6F9] whitespace-nowrap shrink-0"
            title="Export to PDF"
          >
            <Download className="h-3.5 w-3.5 text-[#B91C1C]" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E293B] transition-colors hover:bg-[#F4F6F9] whitespace-nowrap shrink-0"
            title="Print table"
          >
            <Printer className="h-3.5 w-3.5 text-[#164E87]" />
            Print
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#DDE3EC] bg-[#F8FAFC]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-2.5 text-[11px] font-semibold text-[#475569] whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                  }`}
                >
                  {col.sortable !== false && col.key !== 'actions' ? (
                    <button
                      type="button"
                      onClick={() => handleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-[#0F1E33]"
                    >
                      <span>{col.label}</span>
                      {sortKey === col.key ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="h-3 w-3 text-[#164E87]" />
                        ) : (
                          <ArrowDown className="h-3 w-3 text-[#164E87]" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 opacity-40" />
                      )}
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={idx} className="border-b border-[#EEF2F6]">
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3">
                      <div className="h-3.5 w-full max-w-[120px] animate-pulse rounded bg-[#E2E8F0]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : pagedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-12 text-center">
                  <p className="text-sm font-medium text-[#0F1E33]">{emptyTitle}</p>
                  <p className="mt-1 text-xs text-[#64748B]">{emptyDescription}</p>
                  {emptyAction && <div className="mt-4">{emptyAction}</div>}
                </td>
              </tr>
            ) : (
              pagedRows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-[#EEF2F6] transition-colors hover:bg-[#F5F8FC] last:border-b-0"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-2.5 text-[13px] text-[#1E293B] align-middle ${
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                      } ${col.mono ? 'font-mono text-[12px] tabular-nums' : ''}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-[#DDE3EC] px-4 py-2.5 text-xs text-[#52637A] no-print">
          <span className="tabular-nums">
            Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sorted.length)} of {sorted.length}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center rounded border border-[#CBD5E1] bg-white px-2 py-1 hover:bg-[#F4F6F9] disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 tabular-nums">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center rounded border border-[#CBD5E1] bg-white px-2 py-1 hover:bg-[#F4F6F9] disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
