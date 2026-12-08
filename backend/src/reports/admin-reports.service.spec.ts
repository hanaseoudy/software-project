import 'reflect-metadata';
import { Types } from 'mongoose';
import { AdminReportsService } from './admin-reports.service';
import { ReportContentType, ReportStatus } from './enums/report.enums';

// The @nestjs/* packages are ES modules that jest cannot load here, and the
// service only needs them for decorators and exceptions, so they are stubbed.
jest.mock('@nestjs/common', () => {
  class HttpException extends Error {}
  return {
    Injectable: () => () => undefined,
    Logger: class Logger {
      error() {}
      warn() {}
    },
    HttpException,
    BadRequestException: class BadRequestException extends HttpException {},
    ConflictException: class ConflictException extends HttpException {},
    InternalServerErrorException: class InternalServerErrorException extends HttpException {},
    NotFoundException: class NotFoundException extends HttpException {},
    UnauthorizedException: class UnauthorizedException extends HttpException {},
  };
});
jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));
jest.mock('@nestjs/mongoose', () => ({ InjectModel: () => () => undefined }));
jest.mock('../audit-logs/audit-logs.service', () => ({ AuditLogsService: class AuditLogsService {} }));
jest.mock('./dto/admin-report-request.dto', () => ({}));
jest.mock('./dto/admin-report-response.dto', () => ({}));
jest.mock('../itineraries/schemas/itinerary-booking-link.schema', () => ({ ItineraryBookingLink: { name: 'ItineraryBookingLink' } }));
jest.mock('../blog/schemas/comment.schema', () => ({ Comment: { name: 'Comment' } }));
jest.mock('../blog/schemas/like.schema', () => ({ Like: { name: 'Like' } }));
jest.mock('../blog/schemas/post.schema', () => ({ Post: { name: 'Post' } }));
jest.mock('../hotel-bookings/schemas/review.schema', () => ({ Review: { name: 'Review' } }));
jest.mock('../itineraries/schemas/activity.schema', () => ({ Activity: { name: 'Activity' } }));
jest.mock('../itineraries/schemas/budget-entry.schema', () => ({ BudgetEntry: { name: 'BudgetEntry' } }));
jest.mock('../itineraries/schemas/itinerary-day.schema', () => ({ ItineraryDay: { name: 'ItineraryDay' } }));
jest.mock('../itineraries/schemas/itinerary.schema', () => ({ Itinerary: { name: 'Itinerary' } }));
jest.mock('../itineraries/schemas/transport-cost.schema', () => ({ TransportCost: { name: 'TransportCost' } }));
jest.mock('../users/schemas/user.schema', () => ({ User: { name: 'User' } }));
jest.mock('./schemas/report.schema', () => ({ Report: { name: 'Report' } }));

const ADMIN_ID = new Types.ObjectId().toString();
const id = () => new Types.ObjectId();

/** A chainable stand-in for a mongoose query that resolves to `result` on .exec(). */
function query(result: unknown) {
  const q: Record<string, jest.Mock> = {};
  for (const method of ['select', 'sort', 'skip', 'limit', 'lean']) q[method] = jest.fn().mockReturnValue(q);
  q.exec = jest.fn().mockResolvedValue(result);
  return q;
}

/** A model whose find({ _id: { $in } }) returns the rows with those ids. */
function contentModel(rows: { _id: Types.ObjectId }[]) {
  return {
    find: jest.fn((filter: { _id: { $in: Types.ObjectId[] } }) => {
      const wanted = filter._id.$in.map(String);
      return query(rows.filter((row) => wanted.includes(row._id.toString())));
    }),
  };
}

const reporterId = id();
const post = { _id: id(), title: 'Best street food in Cairo' };
const comment = { _id: id(), text: 'Spam link here', post: id() };
const review = { _id: id(), comment: 'Rude staff', rating: 1, hotel: id() };
const itinerary = { _id: id(), title: 'A week in Luxor' };
const deletedComment = id();

const report = (contentType: ReportContentType, contentId: Types.ObjectId) => ({
  _id: id(),
  reporter: reporterId,
  contentType,
  contentId,
  reason: 'Spam',
  status: ReportStatus.OPEN,
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
});

const reports = [
  report(ReportContentType.POST, post._id),
  report(ReportContentType.COMMENT, comment._id),
  report(ReportContentType.REVIEW, review._id),
  report(ReportContentType.ITINERARY, itinerary._id),
  report(ReportContentType.COMMENT, deletedComment),
];

function makeService() {
  const reportModel = {
    find: jest.fn(() => query(reports)),
    countDocuments: jest.fn(() => query(reports.length)),
  };
  const postModel = contentModel([post]);
  const commentModel = contentModel([comment]);
  const reviewModel = contentModel([review]);
  const itineraryModel = contentModel([itinerary]);
  const userModel = contentModel([{ _id: reporterId, firstName: 'Sara', lastName: 'Ali' } as never]);
  const unused = {};
  const service = new AdminReportsService(
    reportModel as never,
    postModel as never,
    commentModel as never,
    unused as never,
    reviewModel as never,
    itineraryModel as never,
    unused as never,
    unused as never,
    unused as never,
    unused as never,
    userModel as never,
    unused as never,
    unused as never,
  );
  return { service, commentModel, reviewModel };
}

describe('AdminReportsService.list (GEN-10: link to the reported content)', () => {
  it('GEN-10: a reported comment links to its post and a reported review to its hotel', async () => {
    const { service } = makeService();

    const page = await service.list(ADMIN_ID, { status: ReportStatus.OPEN, page: 1 } as never);

    const byContent = new Map(page.items.map((item) => [item.contentId, item]));
    expect(byContent.get(comment._id.toString())).toMatchObject({
      contentType: 'comment',
      contentPreview: 'Spam link here',
      parentId: comment.post.toString(),
    });
    expect(byContent.get(review._id.toString())).toMatchObject({
      contentType: 'review',
      contentPreview: 'Rude staff',
      parentId: review.hotel.toString(),
    });
  });

  it('GEN-10: posts and itineraries have no parent, their own id is the link', async () => {
    const { service } = makeService();

    const page = await service.list(ADMIN_ID, { status: ReportStatus.OPEN, page: 1 } as never);

    const byContent = new Map(page.items.map((item) => [item.contentId, item]));
    expect(byContent.get(post._id.toString())).toMatchObject({ contentPreview: post.title, parentId: null });
    expect(byContent.get(itinerary._id.toString())).toMatchObject({ contentPreview: itinerary.title, parentId: null });
  });

  it('GEN-10: content that no longer exists has no preview and no parent', async () => {
    const { service } = makeService();

    const page = await service.list(ADMIN_ID, { status: ReportStatus.OPEN, page: 1 } as never);

    expect(page.items.find((item) => item.contentId === deletedComment.toString())).toMatchObject({
      contentPreview: null,
      parentId: null,
    });
    expect(page).toMatchObject({ total: 5, page: 1, pageSize: 10, totalPages: 1 });
  });

  it('GEN-10: reads the parent with the same one query per content type', async () => {
    const { service, commentModel, reviewModel } = makeService();

    await service.list(ADMIN_ID, { status: ReportStatus.OPEN, page: 1 } as never);

    expect(commentModel.find).toHaveBeenCalledTimes(1);
    expect(reviewModel.find).toHaveBeenCalledTimes(1);
  });
});
