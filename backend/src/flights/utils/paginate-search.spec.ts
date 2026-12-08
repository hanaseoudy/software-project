import 'reflect-metadata';

// The pagination module imports @nestjs/swagger (an ES module jest cannot load here).
jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

import { paginateFlightSearch } from './paginate-search';

const list = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('paginateFlightSearch (GEN-05, GET /api/flights/search)', () => {
  it('returns one page of 10 of the outbound list with the totals', () => {
    expect(paginateFlightSearch({ outbound: list(23) }, 3)).toEqual({
      outbound: {
        items: [21, 22, 23],
        total: 23,
        page: 3,
        pageSize: 10,
        totalPages: 3,
      },
    });
  });

  it('pages the two lists of a round trip separately', () => {
    const result = paginateFlightSearch(
      { outbound: list(12), return: list(25) },
      2,
      3,
    );
    expect(result.outbound.items).toEqual([11, 12]);
    expect(result.return).toEqual({
      items: [21, 22, 23, 24, 25],
      total: 25,
      page: 3,
      pageSize: 10,
      totalPages: 3,
    });
  });

  it('starts on page 1 and keeps empty lists empty', () => {
    expect(paginateFlightSearch({ outbound: [], return: [] })).toEqual({
      outbound: { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 },
      return: { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 },
    });
  });

  it('gives an empty page past the end', () => {
    expect(paginateFlightSearch({ outbound: list(5) }, 4).outbound).toEqual({
      items: [],
      total: 5,
      page: 4,
      pageSize: 10,
      totalPages: 1,
    });
  });
});
