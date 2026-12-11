import { Types } from 'mongoose';
import { FlightsService } from './flights.service';

// FLT-30 / PAY-03: when an airline cancels a flight, each passenger is told what really happened
// to their money; "a refund has been initiated" is only sent when a refund was created.
describe('FlightsService.cancelFlight refund notices', () => {
  const moderatorId = new Types.ObjectId();
  const airlineId = new Types.ObjectId();
  const flightId = new Types.ObjectId();

  const makeFlight = () => {
    const flight: any = {
      _id: flightId,
      flightNumber: 'MS888',
      airline: airlineId,
      status: 'SCHEDULED',
      departureTime: new Date(Date.now() + 24 * 3_600_000),
      cabins: [{ cabinClass: 'ECONOMY', totalSeats: 28, bookedSeats: 3, heldSeats: 1 }],
    };
    flight.save = jest.fn().mockResolvedValue(flight);
    flight.populate = jest.fn().mockResolvedValue(flight);
    return flight;
  };

  const makeBooking = (status: string, user = new Types.ObjectId()) => {
    const booking: any = {
      _id: new Types.ObjectId(),
      user,
      status,
      outboundFlight: flightId,
      cabinClass: 'ECONOMY',
      totalPrice: 90,
      baggageFees: 0,
      passengers: [{ type: 'ADULT' }],
    };
    booking.save = jest.fn().mockResolvedValue(booking);
    return booking;
  };

  function setup(bookings: any[], issueRefund: jest.Mock) {
    const flight = makeFlight();
    const notifications = { createForMany: jest.fn().mockResolvedValue(undefined) };
    const service = new FlightsService(
      { findById: jest.fn().mockResolvedValue(flight), updateOne: jest.fn() } as never,
      {} as never,
      { findOne: jest.fn().mockResolvedValue({ providerId: airlineId, providerType: 'airline' }) } as never,
      {} as never,
      { find: jest.fn().mockResolvedValue(bookings) } as never,
      { issueRefund } as never,
      notifications as never,
    );
    const cancel = () => service.cancelFlight(flightId.toString(), moderatorId.toString(), {} as never);
    const messageFor = (user: Types.ObjectId) =>
      notifications.createForMany.mock.calls.find(([ids]: [string[]]) => ids.includes(user.toString()))?.[1].message;
    return { cancel, notifications, messageFor };
  }

  it('says a refund was initiated only to passengers whose refund was created', async () => {
    const refunded = makeBooking('CONFIRMED');
    const failed = makeBooking('CONFIRMED');
    const issueRefund = jest.fn(async ({ bookingId }: { bookingId: Types.ObjectId }) => {
      if (bookingId === failed._id) throw new Error('No successful payment found for this booking');
      return { status: 'pending' };
    });
    const { cancel, messageFor } = setup([refunded, failed], issueRefund);

    const result = await cancel();

    expect(messageFor(refunded.user)).toBe(
      'Your flight MS888 has been cancelled by the airline. A 100% refund has been initiated.',
    );
    expect(messageFor(failed.user)).toBe(
      'Your flight MS888 has been cancelled by the airline. Your refund could not be started automatically. Please contact support.',
    );
    expect(refunded.status).toBe('CANCELLED');
    expect(failed.status).toBe('CANCELLED');
    expect(result.cancelledBookingsCount).toBe(2);
  });

  it('does not promise a refund when nothing was paid', async () => {
    const free = makeBooking('CONFIRMED');
    const { cancel, messageFor } = setup([free], jest.fn().mockResolvedValue(null));

    await cancel();

    expect(messageFor(free.user)).toBe(
      'Your flight MS888 has been cancelled by the airline. No payment was taken, so there is nothing to refund.',
    );
  });

  it('releases an unpaid hold without a refund or a notification', async () => {
    const hold = makeBooking('PENDING_PAYMENT');
    const issueRefund = jest.fn();
    const { cancel, notifications } = setup([hold], issueRefund);

    const result = await cancel();

    expect(hold.status).toBe('EXPIRED');
    expect(issueRefund).not.toHaveBeenCalled();
    expect(notifications.createForMany).not.toHaveBeenCalled();
    expect(result.releasedHoldsCount).toBe(1);
  });
});
