import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { FlightsService } from './flights.service';

describe('FLT-29 moderator flight bookings', () => {
  const moderatorId = new Types.ObjectId();
  const airlineId = new Types.ObjectId();
  const otherAirlineId = new Types.ObjectId();
  const flightId = new Types.ObjectId();

  const flight = {
    _id: flightId,
    flightNumber: 'MS777',
    airline: airlineId,
    cabins: [
      {
        cabinClass: 'ECONOMY',
        totalSeats: 100,
        bookedSeats: 40,
        heldSeats: 5,
      },
      {
        cabinClass: 'BUSINESS',
        totalSeats: 20,
        bookedSeats: 8,
        heldSeats: 2,
      },
    ],
  };

  const confirmedId = new Types.ObjectId();
  const cancelledId = new Types.ObjectId();
  const bookings = [
    {
      _id: confirmedId,
      bookingReference: 'FLT-ABC123',
      cabinClass: 'ECONOMY',
      status: 'CONFIRMED',
      tripType: 'ONE_WAY',
      totalPrice: 180,
      baggageFees: 40,
      currency: 'USD',
      user: new Types.ObjectId(),
      passengers: [
        {
          firstName: 'Sara',
          lastName: 'Gomaa',
          type: 'ADULT',
          documentNumber: 'A1234567',
          seatNumber: '12A',
          baggage: [
            { weightKg: 23, isExtra: false },
            { weightKg: 20, isExtra: true },
          ],
        },
        {
          firstName: 'Omar',
          lastName: 'Hassan',
          type: 'CHILD',
          documentNumber: 'B7654321',
          seatNumber: null,
        },
      ],
    },
    {
      _id: cancelledId,
      bookingReference: 'FLT-XYZ789',
      cabinClass: 'ECONOMY',
      status: 'CANCELLED',
      tripType: 'ROUND_TRIP',
      totalPrice: 90,
      currency: 'USD',
      user: new Types.ObjectId(),
      passengers: [
        { firstName: 'Mona', lastName: 'Ali', type: 'ADULT', documentNumber: 'C1', baggage: [] },
      ],
    },
  ];
  const processedAt = new Date('2026-12-09T11:45:04Z');

  let assignmentModel: { findOne: jest.Mock };
  let flightsModel: { findById: jest.Mock };
  let bookingModel: { find: jest.Mock };
  let refundsService: { findLatestByBookings: jest.Mock };
  let service: FlightsService;

  beforeEach(() => {
    assignmentModel = {
      findOne: jest.fn().mockResolvedValue({
        providerId: airlineId,
        providerType: 'airline',
      }),
    };
    flightsModel = {
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(flight),
      }),
    };
    bookingModel = {
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(bookings),
        }),
      }),
    };
    refundsService = {
      findLatestByBookings: jest.fn().mockResolvedValue(
        new Map([
          [
            cancelledId.toString(),
            { status: 'refunded', amount: 90, currency: 'USD', processedAt, reason: 'x', paymentId: 'p' },
          ],
        ]),
      ),
    };
    service = new FlightsService(
      flightsModel as never,
      {} as never,
      assignmentModel as never,
      {} as never,
      bookingModel as never,
      refundsService as never,
      {} as never,
    );
  });

  it('lists Confirmed, Completed (flight departed) and Cancelled bookings, never holds', async () => {
    await service.getModeratorFlightBookings(flightId.toString(), moderatorId.toString());

    const filter = bookingModel.find.mock.calls[0][0];
    expect(filter.status.$in).toEqual(
      expect.arrayContaining(['CONFIRMED', 'COMPLETED', 'CANCELLED']),
    );
    expect(filter.status.$in).not.toContain('PENDING_PAYMENT');
    expect(filter.status.$in).not.toContain('EXPIRED');
  });

  it('returns the owned flight bookings and remaining seats', async () => {
    const report = await service.getModeratorFlightBookings(
      flightId.toString(),
      moderatorId.toString(),
    );

    expect(report.flightNumber).toBe('MS777');
    expect(report.cabinsRemaining).toEqual([
      { cabinClass: 'ECONOMY', seatsRemaining: 55 },
      { cabinClass: 'BUSINESS', seatsRemaining: 10 },
    ]);
    expect(report.bookings).toEqual([
      {
        bookingReference: 'FLT-ABC123',
        cabinClass: 'ECONOMY',
        status: 'CONFIRMED',
        tripType: 'ONE_WAY',
        payment: { fares: 180, baggageFees: 40, total: 220, currency: 'USD' },
        refund: null,
        passengers: [
          {
            firstName: 'Sara',
            lastName: 'Gomaa',
            type: 'ADULT',
            seatNumber: '12A',
            baggage: [
              { weightKg: 23, isExtra: false },
              { weightKg: 20, isExtra: true },
            ],
          },
          { firstName: 'Omar', lastName: 'Hassan', type: 'CHILD', seatNumber: null, baggage: [] },
        ],
      },
      {
        bookingReference: 'FLT-XYZ789',
        cabinClass: 'ECONOMY',
        status: 'CANCELLED',
        tripType: 'ROUND_TRIP',
        payment: { fares: 90, baggageFees: 0, total: 90, currency: 'USD' },
        refund: { status: 'refunded', amount: 90, currency: 'USD', processedAt },
        passengers: [
          { firstName: 'Mona', lastName: 'Ali', type: 'ADULT', seatNumber: null, baggage: [] },
        ],
      },
    ]);
    // One query for every booking's refund, not one per booking.
    expect(refundsService.findLatestByBookings).toHaveBeenCalledTimes(1);
    expect(refundsService.findLatestByBookings).toHaveBeenCalledWith('flight', [confirmedId, cancelledId]);
  });

  it('never returns passport numbers or the booking user', async () => {
    const report = await service.getModeratorFlightBookings(
      flightId.toString(),
      moderatorId.toString(),
    );

    const json = JSON.stringify(report);
    expect(json).not.toContain('A1234567');
    expect(json).not.toContain('documentNumber');
    expect(json).not.toContain(String(bookings[0].user));
  });

  it('exports a CSV with passenger details and escaped fields', async () => {
    const csv = await service.getModeratorPassengerCsv(
      flightId.toString(),
      moderatorId.toString(),
    );

    expect(csv).toContain('"Booking Reference","Passenger Name","Cabin","Seat","Status"');
    expect(csv).toContain('"FLT-ABC123","Sara Gomaa","ECONOMY","12A","CONFIRMED"');
  });

  it('rejects a moderator assigned to another airline', async () => {
    assignmentModel.findOne.mockResolvedValue({
      providerId: otherAirlineId,
      providerType: 'airline',
    });

    await expect(
      service.getModeratorFlightBookings(
        flightId.toString(),
        moderatorId.toString(),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects an unknown flight', async () => {
    flightsModel.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue(null),
    });

    await expect(
      service.getModeratorFlightBookings(
        flightId.toString(),
        moderatorId.toString(),
      ),
    ).rejects.toThrow(NotFoundException);
  });
});
