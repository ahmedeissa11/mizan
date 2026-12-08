import { describe, expect, it } from 'vitest';
import { pageHref, pageInfo, pageOfIndex, parseCheckFilter, parseVerdictFilter } from '../lib/paging';

describe('row pagination', () => {
  it('splits rows into pages of 25', () => {
    expect(pageInfo(0, 1)).toEqual({ page: 1, pages: 1, offset: 0, limit: 25, from: 0, to: 0 });
    expect(pageInfo(25, 1)).toMatchObject({ pages: 1, offset: 0, from: 1, to: 25 });
    expect(pageInfo(26, 2)).toMatchObject({ pages: 2, offset: 25, from: 26, to: 26 });
    expect(pageInfo(120, 5)).toMatchObject({ pages: 5, offset: 100, from: 101, to: 120 });
  });

  it('clamps a page outside the range instead of showing an empty page', () => {
    expect(pageInfo(30, 99).page).toBe(2);
    expect(pageInfo(30, 0).page).toBe(1);
    expect(pageInfo(30, -4).page).toBe(1);
    expect(pageInfo(30, Number.NaN).page).toBe(1);
  });

  it('maps a row index to the page it lands on', () => {
    expect(pageOfIndex(0)).toBe(1);
    expect(pageOfIndex(24)).toBe(1);
    expect(pageOfIndex(25)).toBe(2);
    expect(pageOfIndex(999)).toBe(40);
  });

  it('only accepts known verdict and check filters', () => {
    expect(parseVerdictFilter('fail')).toBe('fail');
    expect(parseVerdictFilter('pass')).toBe('pass');
    expect(parseVerdictFilter('whatever')).toBe('all');
    expect(parseVerdictFilter(undefined)).toBe('all');
    expect(parseCheckFilter('script')).toBe('script');
    expect(parseCheckFilter('pii.person_name')).toBe('pii.person_name');
    expect(parseCheckFilter('drop table')).toBeNull();
    expect(parseCheckFilter('pii.person_name; --')).toBeNull();
    expect(parseCheckFilter('')).toBeNull();
    expect(parseCheckFilter('x'.repeat(80))).toBeNull();
  });

  it('builds hrefs that keep the filter and drop the default page', () => {
    expect(pageHref('/batches/x', {})).toBe('/batches/x');
    expect(pageHref('/batches/x', { page: 1, verdict: 'all' })).toBe('/batches/x');
    expect(pageHref('/batches/x', { page: 3, verdict: 'fail', check: 'pii' })).toBe('/batches/x?verdict=fail&check=pii&page=3');
  });
});
