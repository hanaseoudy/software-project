import { FlightBookingsService } from './flight-bookings.service';

// FLT-12(b): createHold checks each passenger type against the age on the
// outbound flight's local departure date, before any seat is held.
// The @nestjs/* packages are ES modules that jest cannot load here, and the
// service only needs them for decorators and exceptions, so they are stubbed.
jest.mock('@nestjs/common', () => {
  class HttpError extends Error {}
  return {
    Injectable: () => () => undefined,
    BadRequestException: class BadRequestException extends HttpError {},
    ConflictException: class ConflictException extends HttpError {},
    NotFoundException: class NotFoundException extends HttpError {},
  };
});
jest.mock('@nestjs/mongoose', () => ({ InjectModel: () => () => undefined }));
jest.mock('../airlines/schemas/airline.schema', () => ({
  Airline: { name: 'Airline' },
}));
jest.mock('../airports/schemas/airport.schema', () => ({
  Airport: { name: 'Airport' },
}));
jest.mock('../flights/schemas/flight.schema', () => ({
  Flight: { name: 'Flight' },
  FlightStatus: { SCHEDULED: 'SCHEDULED', CANCELLED: 'CANCELLED' },
}));
jest.mock('./schemas/flight-booking.schema', () => ({
  FlightBooking: { name: 'FlightBooking' },
  FlightBookingStatus: { PENDING_PAYMENT: 'PENDING_PAYMENT' },
}));
jest.mock('./schemas/passenger.schema', () => ({
  PassengerType: { ADULT: 'ADULT', CHILD: 'CHILD', INFANT: 'INFANT' },
}));
jest.mock('../payments/schemas/refund.schema', () => ({
  Refund: { name: 'Refund' },
}));
jest.mock('../payments/enums/payment.enums', () => ({
  BookingType: { FLIGHT: 'flight' },
}));
jest.mock('./dto/list-my-bookings.dto', () => ({ BookingGroup: {} }));

const flight = {
  _id: 'f1',
  flightNumber: 'MS901',
  status: 'SCHEDULED',
  airline: 'a1',
  departureTime: new Date('2099-12-09T23:00:00.000Z'),
  // Local date at the departure airport (Cairo), one day after the UTC date.
  departureLocalDate: '2099-12-10',
  cabins: [
    { cabinClass: 'ECONOMY', price: 100, freeBags: 1, maxBagWeightKg: 23 },
  ],
};

function makeService() {
  const flightModel = {
    findById: jest.fn(() => ({ lean: () => Promise.resolve(flight) })),
    updateOne: jest.fn(() => Promise.resolve({ modifiedCount: 1 })),
  };
  const airlineModel = {
    findById: jest.fn(() => ({
      lean: () =>
        Promise.resolve({
          isActive: true,
          baggagePolicy: { extraBagPrice: 0, maxExtraBagsPerPassenger: 0 },
        }),
    })),
  };
  const bookingModel = {
    create: jest.fn((doc: object) => Promise.resolve(doc)),
  };
  const service = new FlightBookingsService(
    flightModel as never,
    bookingModel as never,
    {} as never,
    airlineModel as never,
    {} as never,
  );
  return { service, flightModel, bookingModel };
}

const passenger = (type: string, dateOfBirth: string) => ({
  firstName: 'Mariam',
  lastName: 'Mashoud',
  type,
  dateOfBirth,
  documentType: 'PASSPORT',
  documentNumber: 'A1234567',
});

const hold = (passengers: object[]) => ({
  outboundFlightId: '0123456789abcdef01234567',
  tripType: 'ONE_WAY' as const,
  cabinClass: 'ECONOMY',
  passengers,
});

describe('FlightBookingsService.createHold passenger types (FLT-12 b)', () => {
  it('refuses a type that does not match the age, before holding any seat', async () => {
    const { service, flightModel, bookingModel } = makeService();
    await expect(
      service.createHold(
        '0123456789abcdef0123456a',
        hold([
          passenger('ADULT', '1990-05-20'),
          passenger('INFANT', '1996-01-01'),
        ]) as never,
      ),
    ).rejects.toThrow(
      'Passenger 2 is 103 on the departure date 2099-12-10, so the passenger type must be ADULT, not INFANT',
    );
    expect(flightModel.updateOne).not.toHaveBeenCalled();
    expect(bookingModel.create).not.toHaveBeenCalled();
  });

  it('counts the age on the local departure date (12th birthday that day: adult)', async () => {
    const { service, bookingModel } = makeService();
    await service.createHold(
      '0123456789abcdef0123456a',
      hold([
        passenger('ADULT', '1990-05-20'),
        passenger('ADULT', '2087-12-10'),
        passenger('CHILD', '2087-12-11'),
        passenger('INFANT', '2098-12-11'),
      ]) as never,
    );
    expect(bookingModel.create).toHaveBeenCalledTimes(1);
  });
});
