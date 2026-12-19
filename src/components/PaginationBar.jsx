import React, { useState, useMemo, useEffect } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import './PaginationBar.css';

export const DEFAULT_PAGE_SIZE_OPTIONS = [50, 75, 100];

/**
 * Hook de paginação client-side com seletor de 50, 75 e 100 itens por página.
 */
export function usePagination(items = [], { defaultPageSize = 50, storageKey = '' } = {}) {
  const safeList = Array.isArray(items) ? items : [];

  const [pageSize, setPageSizeState] = useState(() => {
    if (storageKey) {
      try {
        const saved = Number(localStorage.getItem(`gestormf_ps_${storageKey}`));
        if (DEFAULT_PAGE_SIZE_OPTIONS.includes(saved)) return saved;
      } catch {
        // Ignora indisponibilidade de storage
      }
    }
    return DEFAULT_PAGE_SIZE_OPTIONS.includes(defaultPageSize) ? defaultPageSize : 50;
  });

  const [page, setPageState] = useState(1);

  const totalItems = safeList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  useEffect(() => {
    if (page !== safePage) {
      setPageState(safePage);
    }
  }, [page, safePage]);

  const setPageSize = (nextSize) => {
    const parsed = Number(nextSize);
    if (!DEFAULT_PAGE_SIZE_OPTIONS.includes(parsed)) return;
    setPageSizeState(parsed);
    setPageState(1);
    if (storageKey) {
      try {
        localStorage.setItem(`gestormf_ps_${storageKey}`, String(parsed));
      } catch {
        // Ignora
      }
    }
  };

  const setPage = (nextPage) => {
    const num = Math.min(Math.max(1, Number(nextPage) || 1), totalPages);
    setPageState(num);
  };

  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIndex = Math.min(totalItems, startIndex + pageSize);

  const paginatedItems = useMemo(
    () => safeList.slice(startIndex, endIndex),
    [safeList, startIndex, endIndex]
  );

  return {
    page: safePage,
    setPage,
    pageSize,
    setPageSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    paginatedItems,
  };
}

function buildPageRange(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) pages.push('ellipsis-left');
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < total - 1) pages.push('ellipsis-right');
  pages.push(total);
  return pages;
}

/**
 * Barra padronizada de paginação com seletor de 50, 75 e 100 itens
 * e navegação numerada (1, 2, 3...) ao fundo das tabelas e listas.
 */
export default function PaginationBar({
  page = 1,
  totalPages = 1,
  totalItems = 0,
  pageSize = 50,
  startIndex = 0,
  endIndex = 0,
  onPageChange,
  onPageSizeChange,
  itemLabel = 'itens',
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  compact = false,
}) {
  if (totalItems === 0) return null;

  const pageNumbers = buildPageRange(page, totalPages);
  const displayStart = totalItems === 0 ? 0 : startIndex + 1;
  const displayEnd = Math.min(totalItems, endIndex);

  return (
    <div className={`gmf-pagination-bar ${compact ? 'is-compact' : ''}`}>
      <div className="gmf-pag-left">
        <span className="gmf-pag-summary">
          Exibindo <strong>{displayStart}–{displayEnd}</strong> de <strong>{totalItems}</strong> {itemLabel}
        </span>

        <div className="gmf-pag-size-group" role="group" aria-label="Quantidade de itens por página">
          <span className="gmf-pag-size-label">Exibir:</span>
          {pageSizeOptions.map((opt) => (
            <button
              key={opt}
              type="button"
              className={`gmf-pag-size-btn ${Number(pageSize) === opt ? 'is-active' : ''}`}
              onClick={() => onPageSizeChange && onPageSizeChange(opt)}
              title={`Mostrar ${opt} ${itemLabel} por página`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <nav className="gmf-pag-nav" aria-label="Navegação de páginas">
        <button
          type="button"
          className="gmf-pag-btn gmf-pag-nav-arrow"
          disabled={page <= 1}
          onClick={() => onPageChange && onPageChange(1)}
          title="Primeira página"
          aria-label="Primeira página"
        >
          <ChevronsLeft size={14} />
        </button>
        <button
          type="button"
          className="gmf-pag-btn gmf-pag-nav-arrow"
          disabled={page <= 1}
          onClick={() => onPageChange && onPageChange(page - 1)}
          title="Página anterior"
          aria-label="Página anterior"
        >
          <ChevronLeft size={14} />
        </button>

        <div className="gmf-pag-numbers">
          {pageNumbers.map((item) =>
            typeof item === 'string' ? (
              <span key={item} className="gmf-pag-ellipsis">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                className={`gmf-pag-btn gmf-pag-num ${item === page ? 'is-active' : ''}`}
                onClick={() => onPageChange && onPageChange(item)}
                aria-current={item === page ? 'page' : undefined}
              >
                {item}
              </button>
            )
          )}
        </div>

        <button
          type="button"
          className="gmf-pag-btn gmf-pag-nav-arrow"
          disabled={page >= totalPages}
          onClick={() => onPageChange && onPageChange(page + 1)}
          title="Próxima página"
          aria-label="Próxima página"
        >
          <ChevronRight size={14} />
        </button>
        <button
          type="button"
          className="gmf-pag-btn gmf-pag-nav-arrow"
          disabled={page >= totalPages}
          onClick={() => onPageChange && onPageChange(totalPages)}
          title="Última página"
          aria-label="Última página"
        >
          <ChevronsRight size={14} />
        </button>
      </nav>
    </div>
  );
}
