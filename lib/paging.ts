export const ROWS_PER_PAGE = 25;

export interface PageInfo {
  page: number;
  pages: number;
  offset: number;
  limit: number;
  /** 1-based index of the first row on this page, 0 when the page is empty. */
  from: number;
  /** 1-based index of the last row on this page, 0 when the page is empty. */
  to: number;
}

/** Clamps a requested page into the pages that actually exist for this row count. */
export function pageInfo(total: number, requested: number, perPage: number = ROWS_PER_PAGE): PageInfo {
  const size = Math.max(1, Math.floor(perPage));
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, Math.floor(Number.isFinite(requested) ? requested : 1)), pages);
  const offset = (page - 1) * size;
  const count = Math.max(0, Math.min(size, total - offset));
  return {
    page,
    pages,
    offset,
    limit: size,
    from: count ? offset + 1 : 0,
    to: count ? offset + count : 0
  };
}

/** Which page a given zero-based row index lands on. */
export function pageOfIndex(index: number, perPage: number = ROWS_PER_PAGE): number {
  const size = Math.max(1, Math.floor(perPage));
  return Math.floor(Math.max(0, index) / size) + 1;
}

export type VerdictFilter = 'all' | 'fail' | 'pass' | 'review';

export function parseVerdictFilter(value: string | undefined | null): VerdictFilter {
  return value === 'fail' || value === 'pass' || value === 'review' ? value : 'all';
}

/** Accepts only well-formed finding codes (`pii`, `pii.person_name`); anything else is ignored. */
export function parseCheckFilter(value: string | undefined | null): string | null {
  if (!value || value.length > 64) return null;
  return /^[a-z][a-z0-9_]{0,30}(\.[a-z][a-z0-9_]{0,30})?$/.test(value) ? value : null;
}

export function pageHref(base: string, params: { page?: number; verdict?: VerdictFilter; check?: string | null }): string {
  const search = new URLSearchParams();
  if (params.verdict && params.verdict !== 'all') search.set('verdict', params.verdict);
  if (params.check) search.set('check', params.check);
  if (params.page && params.page > 1) search.set('page', String(params.page));
  const query = search.toString();
  return query ? `${base}?${query}` : base;
}
