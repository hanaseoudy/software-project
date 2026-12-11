import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, type QueryFilter } from 'mongoose';
import { Airline } from '../airlines/schemas/airline.schema';
import { Airport } from '../airports/schemas/airport.schema';
import { Flight, FlightStatus } from '../flights/schemas/flight.schema';
import { HoldFlightBookingDto } from './dto/hold-flight-booking.dto';
import {
  FlightBooking,
  FlightBookingStatus,
} from './schemas/flight-booking.schema';
import { PassengerType } from './schemas/passenger.schema';
import {
  BaggageRuleError,
  calculateLegBaggageFees,
} from './utils/baggage-fees';
import { passengerTypeMismatch } from './utils/birth-date';
import { buildETicketPdf } from './utils/e-ticket-pdf';
import { buildBookingSummary } from './utils/booking-summary';
import { INFANT_FARE_RATIO } from './utils/flight-change';
import type { SummaryFlight } from './utils/booking-summary';
import { BookingGroup, ListMyBookingsDto } from './dto/list-my-bookings.dto';
import { formatInTimeZone } from 'date-fns-tz';
import { Refund } from '../payments/schemas/refund.schema';
import { BookingType } from '../payments/enums/payment.enums';
import { SelectFlightSeatsDto } from './dto/select-flight-seats.dto';

export const HOLD_DURATION_MS = 10 * 60 * 1000; // FLT-22: 10-minute hold

@Injectable()
export class FlightBookingsService {
  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(FlightBooking.name)
    private readonly bookingModel: Model<FlightBooking>,
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    @InjectModel(Refund.name) private readonly refundModel: Model<Refund>,
  ) {}

  private readonly PAGE_SIZE = 10;

  private readonly FLIGHT_POPULATE = ['outboundFlight', 'returnFlight'].map(
    (path) => ({
      path,
      populate: [
        { path: 'airline', select: 'name code logoUrl' },
        { path: 'departureAirport', select: 'iataCode city timezone' },
        { path: 'arrivalAirport', select: 'iataCode city timezone' },
      ],
    }),
  );

  async findMine(userId: string, dto: ListMyBookingsDto) {
    const bookings = await this.bookingModel
      .find({
        user: userId,
        status: {
          $in: [
            FlightBookingStatus.CONFIRMED,
            FlightBookingStatus.COMPLETED,
            FlightBookingStatus.CANCELLED,
          ],
        },
      })
      .populate(this.FLIGHT_POPULATE)
      .lean();

    const now = new Date();
    const inGroup = bookings
      .filter((b) => b.outboundFlight)
      .filter((b) => this.groupOf(b, now) === dto.group)
      .sort((a: any, b: any) => {
        const diff =
          a.outboundFlight.departureTime - b.outboundFlight.departureTime;
        return dto.group === BookingGroup.UPCOMING ? diff : -diff;
      });

    const start = (dto.page - 1) * this.PAGE_SIZE;
    return {
      items: inGroup
        .slice(start, start + this.PAGE_SIZE)
        .map((b) => this.toCard(b)),
      page: dto.page,
      pageSize: this.PAGE_SIZE,
      total: inGroup.length,
    };
  }

  async findMineById(userId: string, bookingId: string) {
    const { summary, bookingReference, refund } = await this.loadOwnedSummary(
      userId,
      bookingId,
    );
    return { ...summary, bookingReference, refund };
  }

  private groupOf(b: any, now: Date): BookingGroup {
    if (b.status === FlightBookingStatus.CANCELLED)
      return BookingGroup.CANCELLED;
    if (
      b.status === FlightBookingStatus.COMPLETED ||
      b.outboundFlight.departureTime < now
    ) {
      return BookingGroup.PAST;
    }
    return BookingGroup.UPCOMING;
  }

  private toCard(b: any) {
    const fmt = (utc: Date, tz: string) =>
      formatInTimeZone(utc, tz, "yyyy-MM-dd'T'HH:mm");

    const leg = (f: any) => ({
      flightNumber: f.flightNumber,
      airline: f.airline,
      from: f.departureAirport,
      to: f.arrivalAirport,
      departureLocal: fmt(f.departureTime, f.departureAirport.timezone),
      departureUtc: f.departureTime,
      arrivalLocal: fmt(f.arrivalTime, f.arrivalAirport.timezone),
      arrivalUtc: f.arrivalTime,
    });

    return {
      id: b._id,
      bookingReference: b.bookingReference,
      status: b.status,
      tripType: b.tripType,
      date: b.outboundFlight.departureLocalDate, // assumed field name, check your Flight schema
      cabinClass: b.cabinClass,
      passengers: b.passengers.map((p: any) => `${p.firstName} ${p.lastName}`),
      totalPrice: b.totalPrice,
      currency: b.currency,
      outbound: leg(b.outboundFlight),
      ...(b.returnFlight && { return: leg(b.returnFlight) }),
    };
  }
  /**
   * FLT-21: booking summary shown before payment (flight, passengers, baggage,
   * total). Only the owner of the booking can read it.
   */
  async getSummary(userId: string, bookingId: string) {
    return (await this.loadOwnedSummary(userId, bookingId)).summary;
  }

  /**
   * FLT-23: confirmation page data: the booking summary plus the booking
   * reference. Only available once the booking is confirmed (or completed).
   */
  async getConfirmation(userId: string, bookingId: string) {
    const { summary, bookingReference } = await this.loadConfirmed(
      userId,
      bookingId,
    );
    return { ...summary, bookingReference };
  }

  /** FLT-23: downloadable e-ticket (PDF) of a confirmed booking. */
  async getETicket(userId: string, bookingId: string) {
    const { summary, bookingReference } = await this.loadConfirmed(
      userId,
      bookingId,
    );
    return {
      filename: `e-ticket-${bookingReference}.pdf`,
      pdf: await buildETicketPdf(summary, bookingReference),
    };
  }

  private async loadConfirmed(userId: string, bookingId: string) {
    const { summary, bookingReference } = await this.loadOwnedSummary(
      userId,
      bookingId,
    );
    const confirmed =
      summary.status === FlightBookingStatus.CONFIRMED ||
      summary.status === FlightBookingStatus.COMPLETED;
    if (!confirmed) {
      throw new ConflictException('Booking is not confirmed yet');
    }
    if (!bookingReference) {
      // Paid, but the reference is still being generated (the hourly job completes it).
      throw new ConflictException(
        'Booking reference is not ready yet, try again shortly',
      );
    }
    return { summary, bookingReference };
  }

  private async loadOwnedSummary(userId: string, bookingId: string) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new BadRequestException('Invalid booking ID');
    }
    const booking = await this.bookingModel
      .findOne({
        _id: new Types.ObjectId(bookingId),
        user: new Types.ObjectId(userId),
      })
      .populate('refund')
      .lean();
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const outbound = await this.loadSummaryFlight(booking.outboundFlight);
    const inbound = booking.returnFlight
      ? await this.loadSummaryFlight(booking.returnFlight)
      : undefined;

    const summary = buildBookingSummary(
      {
        id: String(booking._id),
        status: booking.status,
        tripType: booking.tripType,
        cabinClass: booking.cabinClass,
        currency: booking.currency,
        totalPrice: booking.totalPrice,
        baggageFees: booking.baggageFees,
        holdExpiresAt: booking.holdExpiresAt,
        passengers: booking.passengers,
      },
      outbound,
      inbound,
    );

    const refundDoc = booking.refund
      ? await this.refundModel.findById(booking.refund).lean()
      : await this.refundModel
          .findOne({
            bookingId: booking._id,
            bookingType: BookingType.FLIGHT,
          })
          .sort({ createdAt: -1 })
          .lean();

    const refund = refundDoc
      ? {
          id: refundDoc._id,
          amount: refundDoc.amount,
          currency: refundDoc.currency,
          status: refundDoc.status,
          reason: refundDoc.reason ?? null,
          appliedPolicy: refundDoc.appliedPolicy ?? null,
          stripeRefundId: refundDoc.stripeRefundId ?? null,
          processedAt: refundDoc.processedAt ?? null,
          createdAt: (refundDoc as any).createdAt,
        }
      : null;

    return { summary, bookingReference: booking.bookingReference, refund };
  }

  private async loadSummaryFlight(
    flightId: Types.ObjectId,
  ): Promise<SummaryFlight> {
    const flight = await this.flightModel.findById(flightId).lean();
    if (!flight) {
      throw new NotFoundException('Flight of this booking no longer exists');
    }
    const [airline, departure, arrival] = await Promise.all([
      this.airlineModel.findById(flight.airline).lean(),
      this.airportModel.findById(flight.departureAirport).lean(),
      this.airportModel.findById(flight.arrivalAirport).lean(),
    ]);
    if (!departure || !arrival) {
      throw new NotFoundException('Airport of this booking no longer exists');
    }
    const toAirport = (a: Airport) => ({
      iataCode: a.iataCode,
      name: a.name,
      city: a.city,
      timezone: a.timezone,
    });
    return {
      flightNumber: flight.flightNumber,
      airlineName: airline?.name ?? '',
      departureAirport: toAirport(departure),
      arrivalAirport: toAirport(arrival),
      departureTime: flight.departureTime,
      arrivalTime: flight.arrivalTime,
      durationMinutes: flight.durationMinutes,
    };
  }

  /**
   * FLT-28 (FLT-17 seat step): the booking's passengers with their ids and current seats, and
   * the seat numbers already taken on its flights by other active bookings (Confirmed, or a hold
   * that has not expired). Owner only. One seat number is used on every leg of the booking, so a
   * seat taken on either leg is listed. Only seat numbers are returned, never who holds them.
   */
  async getSeats(userId: string, bookingId: string, now: Date = new Date()) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new BadRequestException('Invalid booking ID');
    }
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }
    const booking = await this.bookingModel.findOne({
      _id: new Types.ObjectId(bookingId),
      user: new Types.ObjectId(userId),
    });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const legIds = [
      booking.outboundFlight,
      ...(booking.returnFlight ? [booking.returnFlight] : []),
    ];
    const others = await this.bookingModel
      .find({
        $or: legIds.map((legId) => activeBookingsOnLeg(booking._id, legId, now)),
      })
      .select('passengers.seatNumber')
      .lean();
    const occupied = new Set<string>();
    for (const other of others as Array<{ passengers?: Array<{ seatNumber?: string }> }>) {
      for (const passenger of other.passengers ?? []) {
        if (passenger.seatNumber) occupied.add(passenger.seatNumber);
      }
    }

    return {
      bookingId: String(booking._id),
      status: booking.status,
      tripType: booking.tripType,
      holdExpiresAt: booking.holdExpiresAt ?? null,
      canSelect:
        booking.status === FlightBookingStatus.PENDING_PAYMENT &&
        !!booking.holdExpiresAt &&
        booking.holdExpiresAt > now,
      passengers: (booking.passengers as Array<any>).map((passenger) => ({
        passengerId: String(passenger._id),
        firstName: passenger.firstName,
        lastName: passenger.lastName,
        type: passenger.type,
        seatNumber: passenger.seatNumber ?? null,
      })),
      occupiedSeats: [...occupied].sort(compareSeats),
    };
  }

  /**
   * FLT-22: reserve seats atomically and create a PENDING_PAYMENT booking
   * that expires after 10 minutes.
   */
  async selectSeats(
    userId: string,
    bookingId: string,
    dto: SelectFlightSeatsDto,
  ) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new BadRequestException('Invalid booking ID');
    }
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const booking = await this.bookingModel.findOne({
      _id: new Types.ObjectId(bookingId),
      user: new Types.ObjectId(userId),
    });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    if (
      booking.status !== FlightBookingStatus.PENDING_PAYMENT ||
      !booking.holdExpiresAt ||
      booking.holdExpiresAt <= new Date()
    ) {
      throw new ConflictException(
        'Seats can only be selected for an active pending-payment booking',
      );
    }

    const seatByPassenger = new Map<string, string>();
    for (const selection of dto.passengers) {
      if (seatByPassenger.has(selection.passengerId)) {
        throw new BadRequestException(
          'Each passenger can receive only one seat selection',
        );
      }
      seatByPassenger.set(selection.passengerId, selection.seatNumber);
    }

    if (new Set(seatByPassenger.values()).size !== seatByPassenger.size) {
      throw new ConflictException('A seat cannot be selected by multiple passengers');
    }

    const passengersById = new Map(
      (booking.passengers as Array<any>).map((passenger) => [
        String(passenger._id),
        passenger,
      ]),
    );

    const seatedPassengerCount = (booking.passengers as Array<any>).filter(
      (passenger) =>
        passenger.type === PassengerType.ADULT ||
        passenger.type === PassengerType.CHILD,
    ).length;
    if (seatByPassenger.size !== seatedPassengerCount) {
      throw new BadRequestException(
        'A seat selection is required for every adult or child passenger',
      );
    }

    for (const [passengerId, seatNumber] of seatByPassenger) {
      const passenger = passengersById.get(passengerId);
      if (!passenger) {
        throw new BadRequestException(
          `Passenger ${passengerId} does not belong to this booking`,
        );
      }
      if (passenger.type === PassengerType.INFANT) {
        throw new BadRequestException(
          'Infants do not occupy a seat and cannot receive one',
        );
      }
      passenger.seatNumber = seatNumber;
    }

    const legIds = [
      booking.outboundFlight,
      ...(booking.returnFlight ? [booking.returnFlight] : []),
    ];
    const seats = [...seatByPassenger.values()];
    const now = new Date();

    for (const legId of legIds) {
      const occupant = await this.bookingModel.findOne({
        ...activeBookingsOnLeg(booking._id, legId, now),
        passengers: {
          $elemMatch: { seatNumber: { $in: seats } },
        },
      });
      if (occupant) {
        throw new ConflictException(
          'One or more selected seats are already occupied',
        );
      }
    }

    await booking.save();

    return {
      bookingId: String(booking._id),
      status: booking.status,
      passengers: booking.passengers.map((passenger: any) => ({
        passengerId: String(passenger._id),
        firstName: passenger.firstName,
        lastName: passenger.lastName,
        seatNumber: passenger.seatNumber ?? null,
      })),
    };
  }

  async createHold(userId: string, dto: HoldFlightBookingDto) {
    const adults = dto.passengers.filter(
      (p) => p.type === PassengerType.ADULT,
    ).length;
    const children = dto.passengers.filter(
      (p) => p.type === PassengerType.CHILD,
    ).length;
    const infants = dto.passengers.filter(
      (p) => p.type === PassengerType.INFANT,
    ).length;
    const seats = adults + children; // infants do not occupy a seat

    if (adults < 1) {
      throw new BadRequestException('At least one adult passenger is required');
    }
    if (infants > adults) {
      throw new BadRequestException('Each infant needs an accompanying adult');
    }
    if (dto.tripType === 'ROUND_TRIP' && !dto.returnFlightId) {
      throw new BadRequestException(
        'returnFlightId is required for ROUND_TRIP',
      );
    }
    if (dto.tripType === 'ONE_WAY' && dto.returnFlightId) {
      throw new BadRequestException(
        'returnFlightId is not allowed for ONE_WAY',
      );
    }

    const legIds = [dto.outboundFlightId];
    if (dto.tripType === 'ROUND_TRIP' && dto.returnFlightId) {
      legIds.push(dto.returnFlightId);
    }

    // Load flights to validate them and to calculate the price.
    const flights: Array<Awaited<ReturnType<typeof this.loadFlight>>> = [];
    let totalPrice = 0;
    let baggageFees = 0;
    for (const flightId of legIds) {
      const flight = await this.loadFlight(flightId);
      flights.push(flight);
      if (
        flight.status !== FlightStatus.SCHEDULED ||
        flight.departureTime <= new Date()
      ) {
        throw new BadRequestException(
          `Flight ${flight.flightNumber} is not available for booking`,
        );
      }
      const cabin = flight.cabins.find(
        (c) => c.cabinClass === (dto.cabinClass as string),
      );
      if (!cabin) {
        throw new BadRequestException(
          `Flight ${flight.flightNumber} has no ${dto.cabinClass} cabin`,
        );
      }
      totalPrice +=
        cabin.price * seats + cabin.price * INFANT_FARE_RATIO * infants;

      // FLT-19: free bags vs the cabin allowance (FLT-04), extra bags vs the
      // airline's baggage policy (FLT-08). Each leg of a round trip is charged.
      const airline = await this.airlineModel.findById(flight.airline).lean();
      // ACC-15: a deactivated airline's flights cannot be booked.
      if (airline?.isActive === false) {
        throw new BadRequestException(
          `Flight ${flight.flightNumber} is not available for booking`,
        );
      }
      try {
        baggageFees += calculateLegBaggageFees(
          dto.passengers,
          cabin,
          airline?.baggagePolicy,
        ).total;
      } catch (error) {
        if (error instanceof BaggageRuleError) {
          throw new BadRequestException(
            `Flight ${flight.flightNumber}: ${error.message}`,
          );
        }
        throw error;
      }
    }

    if (dto.tripType === 'ROUND_TRIP') {
      this.validateRoundTrip(flights[0], flights[1]);
    }

    // FLT-12(b): the type must match the age on the outbound local departure date.
    dto.passengers.forEach((passenger, index) => {
      const mismatch = passengerTypeMismatch(
        passenger,
        flights[0].departureLocalDate,
        index + 1,
      );
      if (mismatch) throw new BadRequestException(mismatch);
    });

    // Atomic holds. If a later step fails we release what we already took.
    const held: string[] = [];
    try {
      for (const flightId of legIds) {
        const ok = await this.holdSeats(flightId, dto.cabinClass, seats);
        if (!ok) {
          throw new ConflictException(
            'Not enough seats available in the selected cabin',
          );
        }
        held.push(flightId);
      }

      return await this.bookingModel.create({
        user: new Types.ObjectId(userId),
        outboundFlight: new Types.ObjectId(dto.outboundFlightId),
        returnFlight: dto.returnFlightId
          ? new Types.ObjectId(dto.returnFlightId)
          : undefined,
        tripType: dto.tripType,
        cabinClass: dto.cabinClass,
        passengers: dto.passengers.map((p) => ({
          ...p,
          dateOfBirth: new Date(p.dateOfBirth),
          baggage: p.baggage ?? [],
        })),
        totalPrice: Math.round(totalPrice * 100) / 100,
        // Kept apart from the seat fares: PAY-01 charges totalPrice + baggageFees.
        baggageFees: Math.round(baggageFees * 100) / 100,
        status: FlightBookingStatus.PENDING_PAYMENT,
        holdExpiresAt: new Date(Date.now() + HOLD_DURATION_MS),
      });
    } catch (err) {
      for (const flightId of held) {
        await this.releaseSeats(flightId, dto.cabinClass, seats);
      }
      throw err;
    }
  }

  private async loadFlight(flightId: string) {
    const flight = await this.flightModel.findById(flightId).lean();
    if (!flight) {
      throw new NotFoundException(`Flight ${flightId} not found`);
    }
    return flight;
  }

  /**
   * Return flight must be a different flight, fly the reverse route and
   * depart after the outbound flight arrives.
   */
  private validateRoundTrip(
    outbound: {
      _id: Types.ObjectId;
      departureAirport: Types.ObjectId;
      arrivalAirport: Types.ObjectId;
      arrivalTime: Date;
    },
    inbound: {
      _id: Types.ObjectId;
      departureAirport: Types.ObjectId;
      arrivalAirport: Types.ObjectId;
      departureTime: Date;
    },
  ) {
    if (outbound._id.equals(inbound._id)) {
      throw new BadRequestException(
        'Return flight must be different from the outbound flight',
      );
    }
    if (
      !outbound.departureAirport.equals(inbound.arrivalAirport) ||
      !outbound.arrivalAirport.equals(inbound.departureAirport)
    ) {
      throw new BadRequestException(
        'Return flight must follow the reverse route of the outbound flight',
      );
    }
    if (inbound.departureTime <= outbound.arrivalTime) {
      throw new BadRequestException(
        'Return flight must depart after the outbound flight arrives',
      );
    }
  }

  /**
   * One single updateOne: the seat check and the increment happen in the
   * same atomic operation, so concurrent requests can never oversell.
   * Returns true only if the seats were really reserved.
   */
  async holdSeats(
    flightId: string,
    cabinClass: string,
    seats: number,
  ): Promise<boolean> {
    const result = await this.flightModel.updateOne(
      {
        _id: new Types.ObjectId(flightId),
        status: FlightStatus.SCHEDULED,
        departureTime: { $gt: new Date() },
        $expr: {
          $gt: [
            {
              $size: {
                $filter: {
                  input: '$cabins',
                  as: 'c',
                  cond: {
                    $and: [
                      { $eq: ['$$c.cabinClass', cabinClass] },
                      {
                        $gte: [
                          {
                            $subtract: [
                              '$$c.totalSeats',
                              { $add: ['$$c.bookedSeats', '$$c.heldSeats'] },
                            ],
                          },
                          seats,
                        ],
                      },
                    ],
                  },
                },
              },
            },
            0,
          ],
        },
      },
      { $inc: { 'cabins.$[c].heldSeats': seats } },
      { arrayFilters: [{ 'c.cabinClass': cabinClass }] },
    );
    return result.modifiedCount === 1;
  }

  /** Gives held seats back (used on failure and when a hold expires). */
  async releaseSeats(
    flightId: string,
    cabinClass: string,
    seats: number,
  ): Promise<void> {
    await this.flightModel.updateOne(
      { _id: new Types.ObjectId(flightId) },
      { $inc: { 'cabins.$[c].heldSeats': -seats } },
      {
        arrayFilters: [
          { 'c.cabinClass': cabinClass, 'c.heldSeats': { $gte: seats } },
        ],
      },
    );
  }
}

/**
 * FLT-28: the other bookings that occupy seats on a flight leg: Confirmed, or a hold that has
 * not expired yet. Shared by the seat check (selectSeats) and the seat list (getSeats).
 */
function activeBookingsOnLeg(
  bookingId: Types.ObjectId,
  legId: Types.ObjectId,
  now: Date,
): QueryFilter<FlightBooking> {
  return {
    _id: { $ne: bookingId },
    $and: [
      {
        $or: [
          { status: FlightBookingStatus.CONFIRMED },
          {
            status: FlightBookingStatus.PENDING_PAYMENT,
            holdExpiresAt: { $gt: now },
          },
        ],
      },
      {
        $or: [{ outboundFlight: legId }, { returnFlight: legId }],
      },
    ],
  };
}

/** "2C" before "10A": by row number, then by letter. */
function compareSeats(a: string, b: string): number {
  const row = (seat: string) => parseInt(seat, 10) || 0;
  return row(a) - row(b) || a.localeCompare(b);
}
