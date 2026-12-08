import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { ReviewsService } from './reviews.service';
import { HotelBooking } from './schemas/hotel-booking.schema';
import { Review } from './schemas/review.schema';

// HTL-8 / HTL-23: the reservation details page reads the guest's own review of the reservation.
describe('ReviewsService.findMineForReservation (HTL-23)', () => {
  let service: ReviewsService;
  const reviewModel = { findOne: jest.fn() };
  const userId = new Types.ObjectId();
  const reservationId = new Types.ObjectId();
  const hotelId = new Types.ObjectId();

  const returns = (value: unknown) =>
    reviewModel.findOne.mockReturnValue({ lean: () => ({ exec: () => Promise.resolve(value) }) });

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ReviewsService,
        { provide: getModelToken(Review.name), useValue: reviewModel },
        { provide: getModelToken(HotelBooking.name), useValue: {} },
        { provide: getModelToken(Hotel.name), useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(ReviewsService);
  });

  it("returns the caller's review of that reservation, looked up by reservation and author", async () => {
    const createdAt = new Date('2026-12-24T09:00:00.000Z');
    const id = new Types.ObjectId();
    returns({ _id: id, booking: reservationId, hotel: hotelId, user: userId, rating: 4, comment: 'Clean', createdAt, updatedAt: createdAt });

    const review = await service.findMineForReservation(userId.toString(), reservationId);

    expect(reviewModel.findOne).toHaveBeenCalledWith({ booking: reservationId, user: userId });
    expect(review).toEqual({
      id: id.toString(),
      reservationId: reservationId.toString(),
      hotelId: hotelId.toString(),
      rating: 4,
      comment: 'Clean',
      createdAt,
      updatedAt: createdAt,
    });
  });

  it('returns null when the caller has not reviewed it (another guest\'s review is never matched)', async () => {
    returns(null);
    await expect(service.findMineForReservation(userId, reservationId)).resolves.toBeNull();
  });
});
