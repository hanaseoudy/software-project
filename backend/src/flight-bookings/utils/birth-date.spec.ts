import {
  ageOnDate,
  isPastCalendarDate,
  passengerTypeForAge,
  passengerTypeMismatch,
} from './birth-date';

describe('isPastCalendarDate', () => {
  it('accepts a real past date', () =>
    expect(isPastCalendarDate('1999-05-20')).toBe(true));
  it('rejects a future date', () =>
    expect(isPastCalendarDate('2999-01-01')).toBe(false));
  it('rejects a day that does not exist', () =>
    expect(isPastCalendarDate('2001-02-30')).toBe(false));
  it('rejects a wrong format', () => {
    expect(isPastCalendarDate('20/05/1999')).toBe(false);
    expect(isPastCalendarDate('1999-05-20T10:00:00Z')).toBe(false);
    expect(isPastCalendarDate(19990520)).toBe(false);
  });
});

describe('FLT-12(b) passenger type by age on the departure date', () => {
  it('counts whole years, birthday included', () => {
    expect(ageOnDate('2014-12-10', '2026-12-10')).toBe(12);
    expect(ageOnDate('2014-12-11', '2026-12-10')).toBe(11);
    expect(ageOnDate('2024-12-10', '2026-12-10')).toBe(2);
  });

  it('maps ages to adult 12+, child 2-11, infant under 2', () => {
    expect([0, 1, 2, 11, 12, 40].map(passengerTypeForAge)).toEqual([
      'INFANT',
      'INFANT',
      'CHILD',
      'CHILD',
      'ADULT',
      'ADULT',
    ]);
  });

  it('accepts a matching type and explains a mismatch', () => {
    expect(
      passengerTypeMismatch(
        { type: 'CHILD', dateOfBirth: '2018-01-01' },
        '2026-12-10',
        1,
      ),
    ).toBeNull();
    expect(
      passengerTypeMismatch(
        { type: 'INFANT', dateOfBirth: '1996-01-01' },
        '2026-12-10',
        2,
      ),
    ).toBe(
      'Passenger 2 is 30 on the departure date 2026-12-10, so the passenger type must be ADULT, not INFANT',
    );
  });
});
