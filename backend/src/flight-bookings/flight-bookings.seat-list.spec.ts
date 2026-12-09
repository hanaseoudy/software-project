import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightBookingStatus } from './schemas/flight-booking.schema';
import { PassengerType } from './schemas/passenger.schema';

// FLT-28 / FLT-17: GET /api/flight-bookings/:id/seats for the seat selection step.
describe('FLT-28 seat list (getSeats)', () => {
  const NOW = new Date('2026-12-05T10:00:00.000Z');
  const userId = new Types.ObjectId();
  const bookingId = new Types.ObjectId();
  const outbound = new Types.ObjectId();
  const inbound = new Types.ObjectId();
  const adultId = new Types.ObjectId();
  const infantId = new Types.ObjectId();

  let booking: any;
  let others: unknown[];
  let bookingModel: { findOne: jest.Mock; find: jest.Mock };
  let findChain: { select: jest.Mock; lean: jest.Mock };
  let service: FlightBookingsService;

  beforeEach(() => {
    booking = {
      _id: bookingId,
      user: userId,
      outboundFlight: outbound,
      returnFlight: inbound,
      tripType: 'ROUND_TRIP',
      status: FlightBookingStatus.PENDING_PAYMENT,
      holdExpiresAt: new Date(NOW.getTime() + 5 * 60 * 1000),
      passengers: [
        { _id: adultId, firstName: 'Sara', lastName: 'Gomaa', type: PassengerType.ADULT, seatNumber: '3C' },
        { _id: infantId, firstName: 'Baby', lastName: 'Gomaa', type: PassengerType.INFANT },
      ],
    };
    others = [
      { passengers: [{ seatNumber: '12A' }, { seatNumber: '2C' }] },
      { passengers: [{ seatNumber: '12A' }, {}] },
    ];
    findChain = { select: jest.fn(), lean: jest.fn() };
    findChain.select.mockReturnValue(findChain);
    findChain.lean.mockImplementation(() => Promise.resolve(others));
    bookingModel = {
      findOne: jest.fn().mockImplementation(() => Promise.resolve(booking)),
      find: jest.fn().mockReturnValue(findChain),
    };
    service = new FlightBookingsService({} as never, bookingModel as never, {} as never, {} as never, {} as never);
  });

  it('returns the passengers with ids and seats, and the seats taken on its flights (sorted, no duplicates)', async () => {
    const result = await service.getSeats(userId.toString(), bookingId.toString(), NOW);

    expect(bookingModel.findOne).toHaveBeenCalledWith({ _id: bookingId, user: userId });
    expect(result).toEqual({
      bookingId: bookingId.toString(),
      status: FlightBookingStatus.PENDING_PAYMENT,
      tripType: 'ROUND_TRIP',
      holdExpiresAt: booking.holdExpiresAt,
      canSelect: true,
      passengers: [
        { passengerId: adultId.toString(), firstName: 'Sara', lastName: 'Gomaa', type: 'ADULT', seatNumber: '3C' },
        { passengerId: infantId.toString(), firstName: 'Baby', lastName: 'Gomaa', type: 'INFANT', seatNumber: null },
      ],
      occupiedSeats: ['2C', '12A'],
    });
    // Only seat numbers are read from other bookings.
    expect(findChain.select).toHaveBeenCalledWith('passengers.seatNumber');
  });

  it('looks at both legs, excludes this booking and counts only Confirmed bookings and active holds', async () => {
    await service.getSeats(userId.toString(), bookingId.toString(), NOW);
    const filter = bookingModel.find.mock.calls[0][0];
    expect(filter.$or).toHaveLength(2);
    for (const [index, legId] of [outbound, inbound].entries()) {
      expect(filter.$or[index]).toEqual({
        _id: { $ne: bookingId },
        $and: [
          {
            $or: [
              { status: FlightBookingStatus.CONFIRMED },
              { status: FlightBookingStatus.PENDING_PAYMENT, holdExpiresAt: { $gt: NOW } },
            ],
          },
          { $or: [{ outboundFlight: legId }, { returnFlight: legId }] },
        ],
      });
    }
  });

  it('canSelect is false once the hold has expired or the booking is no longer pending', async () => {
    booking.holdExpiresAt = new Date(NOW.getTime() - 1000);
    expect((await service.getSeats(userId.toString(), bookingId.toString(), NOW)).canSelect).toBe(false);
    booking.holdExpiresAt = new Date(NOW.getTime() + 1000);
    booking.status = FlightBookingStatus.CONFIRMED;
    expect((await service.getSeats(userId.toString(), bookingId.toString(), NOW)).canSelect).toBe(false);
  });

  it('a one-way booking checks only its outbound flight', async () => {
    booking.returnFlight = undefined;
    await service.getSeats(userId.toString(), bookingId.toString(), NOW);
    expect(bookingModel.find.mock.calls[0][0].$or).toHaveLength(1);
  });

  it("ACC-11: another user's or an unknown booking is 404", async () => {
    booking = null;
    await expect(service.getSeats(userId.toString(), bookingId.toString(), NOW)).rejects.toBeInstanceOf(NotFoundException);
    expect(bookingModel.find).not.toHaveBeenCalled();
  });

  it('an invalid booking id is 400', async () => {
    await expect(service.getSeats(userId.toString(), 'abc', NOW)).rejects.toBeInstanceOf(BadRequestException);
  });
});
