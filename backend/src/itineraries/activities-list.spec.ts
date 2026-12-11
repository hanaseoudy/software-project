import { Types } from 'mongoose';
import { ActivitiesService } from './activities.service';

describe('ITN-5 owner activity list', () => {
  const owner = new Types.ObjectId().toString(), id = new Types.ObjectId().toString(), dayId = new Types.ObjectId().toString();
  let service: ActivitiesService;
  let parent: object | null, day: object | null;
  let session: { endSession: jest.Mock };
  let rows: object[];
  const q = (value: unknown) => {
    const chain = Object.assign(Promise.resolve(value), {
      session: jest.fn(() => chain), read: jest.fn(() => chain), maxTimeMS: jest.fn(() => chain),
      lean: jest.fn(async () => value),
    });
    return chain;
  };
  let activities: { countDocuments: jest.Mock; aggregate: jest.Mock };
  beforeEach(() => {
    parent = { _id: id }; day = { _id: dayId };
    session = { endSession: jest.fn().mockResolvedValue(undefined) };
    rows = [{ _id: new Types.ObjectId(), dayId: new Types.ObjectId(dayId), name: 'Museum', description: 'Visit', images: [], __v: 2 }];
    const aggregate = { session: jest.fn(() => aggregate), read: jest.fn(() => aggregate), option: jest.fn(async () => rows) };
    activities = { countDocuments: jest.fn(() => q(12)), aggregate: jest.fn(() => aggregate) };
    service = new ActivitiesService(
      { findOne: () => q(parent) } as never,
      { exists: () => q(day) } as never, activities as never, {} as never,
      { startSession: async () => session } as never, {} as never,
    );
  });
  it('scopes day query, serializes DTOs and returns ten-row page metadata', async () => {
    const result = await service.list(owner, id, dayId, 2);
    expect(result).toMatchObject({ total: 12, page: 2, pageSize: 10, totalPages: 2 });
    expect(result.items[0]).toEqual({ id: String((rows[0] as { _id: Types.ObjectId })._id), dayId, name: 'Museum', description: 'Visit', images: [] });
    expect(activities.countDocuments).toHaveBeenCalledWith({ dayId: new Types.ObjectId(dayId) });
    expect(activities.aggregate.mock.calls[0][0]).toEqual(expect.arrayContaining([
      { $match: { dayId: new Types.ObjectId(dayId) } }, { $sort: { hasTime: -1, time: 1, _id: 1 } }, { $skip: 10 }, { $limit: 10 },
    ]));
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });
  it('returns owner-scoped 404 before any activity query for another owner', async () => {
    parent = null;
    await expect(service.list(owner, id, dayId)).rejects.toMatchObject({ status: 404 });
    expect(activities.aggregate).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalled();
  });
  it('rejects a day not belonging to the specified parent', async () => {
    day = null;
    await expect(service.list(owner, id, dayId)).rejects.toMatchObject({ status: 404 });
    expect(activities.aggregate).not.toHaveBeenCalled();
  });
  it.each([['bad', dayId], [id, 'bad']])('rejects malformed IDs %s %s', async (parent, child) => {
    await expect(service.list(owner, parent, child)).rejects.toMatchObject({ status: 400 });
  });
  it('closes the snapshot after database failure', async () => {
    activities.aggregate.mockImplementation(() => { throw new Error('Database failed'); });
    await expect(service.list(owner, id, dayId)).rejects.toThrow('Database failed');
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });
});
