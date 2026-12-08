// @nestjs/swagger is an ES module jest cannot load here; the decorators only add docs.
jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

jest.mock('../../airlines/schemas/airline.schema', () => ({
  CabinClass: {
    ECONOMY: 'ECONOMY',
    PREMIUM_ECONOMY: 'PREMIUM_ECONOMY',
    BUSINESS: 'BUSINESS',
    FIRST: 'FIRST',
  },
}));

import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { SearchFlightsPageDto } from './search-flights-page.dto';

const base = {
  departureAirport: 'CAI',
  arrivalAirport: 'DXB',
  departureDate: '2040-12-05',
  adults: '1',
};

const check = (query: Record<string, string>) => {
  const dto = plainToInstance(SearchFlightsPageDto, { ...base, ...query });
  return { dto, errors: validateSync(dto, { whitelist: true }) };
};

describe('SearchFlightsPageDto (GEN-05)', () => {
  it('leaves page and returnPage out when they are not sent (whole lists)', () => {
    const { dto, errors } = check({});
    expect(errors).toEqual([]);
    expect(dto.page).toBeUndefined();
    expect(dto.returnPage).toBeUndefined();
  });

  it('accepts whole page numbers from 1', () => {
    const { dto, errors } = check({ page: '2', returnPage: '1' });
    expect(errors).toEqual([]);
    expect(dto.page).toBe(2);
    expect(dto.returnPage).toBe(1);
  });

  it('refuses page 0, negative or decimal pages', () => {
    for (const page of ['0', '-1', '1.5', 'abc']) {
      const props = check({ page }).errors.map((e) => e.property);
      expect(props).toEqual(['page']);
    }
    expect(check({ returnPage: '0' }).errors.map((e) => e.property)).toEqual([
      'returnPage',
    ]);
  });

  it('keeps the search rules of SearchFlightsDto', () => {
    expect(check({ adults: '0' }).errors.map((e) => e.property)).toEqual([
      'adults',
    ]);
  });
});
