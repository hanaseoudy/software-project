import { Types } from 'mongoose';
import { AdminProviderListsService } from './admin-provider-lists.service';

describe('AdminProviderListsService (BE-5: ACC-13 / ACC-15)', () => {
  const makeQuery = () => ({
    sort: jest.fn(),
    skip: jest.fn(),
    limit: jest.fn(),
    select: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn(),
  });
  const airlineQuery = makeQuery();
  const hotelQuery = makeQuery();
  const airlineCount = { exec: jest.fn() };
  const hotelCount = { exec: jest.fn() };
  const airlineModel = { find: jest.fn(), countDocuments: jest.fn() };
  const hotelModel = { find: jest.fn(), countDocuments: jest.fn() };
  const assignmentQuery = makeQuery();
  const userQuery = makeQuery();
  const assignmentModel = { find: jest.fn() };
  const userModel = { find: jest.fn() };
  const service = new AdminProviderListsService(
    hotelModel as any,
    airlineModel as any,
    assignmentModel as any,
    userModel as any,
  );

  const airlineId = new Types.ObjectId();
  const hotelId = new Types.ObjectId();

  beforeEach(() => {
    jest.resetAllMocks();
    for (const query of [airlineQuery, hotelQuery, assignmentQuery, userQuery]) {
      for (const step of ['sort', 'skip', 'limit', 'select', 'lean'] as const) {
        query[step].mockReturnValue(query);
      }
    }
    airlineModel.find.mockReturnValue(airlineQuery);
    airlineModel.countDocuments.mockReturnValue(airlineCount);
    hotelModel.find.mockReturnValue(hotelQuery);
    hotelModel.countDocuments.mockReturnValue(hotelCount);
    assignmentModel.find.mockReturnValue(assignmentQuery);
    userModel.find.mockReturnValue(userQuery);
    assignmentQuery.exec.mockResolvedValue([]);
    userQuery.exec.mockResolvedValue([]);
  });

  it('lists airlines sorted by name, 10 per page, including deactivated ones', async () => {
    airlineQuery.exec.mockResolvedValue([
      { _id: airlineId, name: 'EgyptAir', code: 'MS', isActive: false },
    ]);
    airlineCount.exec.mockResolvedValue(1);

    const result = await service.listAirlines();

    expect(airlineModel.find).toHaveBeenCalledWith();
    expect(airlineQuery.sort).toHaveBeenCalledWith({ name: 1, _id: 1 });
    expect(airlineQuery.skip).toHaveBeenCalledWith(0);
    expect(airlineQuery.limit).toHaveBeenCalledWith(10);
    expect(airlineQuery.select).toHaveBeenCalledWith('name code isActive');
    expect(result).toEqual({
      items: [{ id: airlineId.toString(), name: 'EgyptAir', code: 'MS', isActive: false, moderators: [] }],
      total: 1,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    });
  });

  it('skips earlier pages and treats a missing isActive as active', async () => {
    airlineQuery.exec.mockResolvedValue([{ _id: airlineId, name: 'Zeta Air', code: 'ZT' }]);
    airlineCount.exec.mockResolvedValue(11);

    const result = await service.listAirlines(2);

    expect(airlineQuery.skip).toHaveBeenCalledWith(10);
    expect(result.items[0].isActive).toBe(true);
    expect(result).toMatchObject({ total: 11, page: 2, pageSize: 10, totalPages: 2 });
  });

  it('lists hotels sorted by name, 10 per page, including deactivated ones', async () => {
    hotelQuery.exec.mockResolvedValue([
      { _id: hotelId, name: 'HTL Test Hotel', isActive: true },
    ]);
    hotelCount.exec.mockResolvedValue(1);

    const result = await service.listHotels();

    expect(hotelModel.find).toHaveBeenCalledWith();
    expect(hotelQuery.sort).toHaveBeenCalledWith({ name: 1, _id: 1 });
    expect(hotelQuery.skip).toHaveBeenCalledWith(0);
    expect(hotelQuery.limit).toHaveBeenCalledWith(10);
    expect(hotelQuery.select).toHaveBeenCalledWith('name isActive');
    expect(result).toEqual({
      items: [{ id: hotelId.toString(), name: 'HTL Test Hotel', isActive: true, moderators: [] }],
      total: 1,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    });
  });

  it('returns an empty page when there are no hotels', async () => {
    hotelQuery.exec.mockResolvedValue([]);
    hotelCount.exec.mockResolvedValue(0);

    const result = await service.listHotels();

    expect(result).toEqual({ items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 });
    expect(assignmentModel.find).not.toHaveBeenCalled();
  });

  it("lists each provider's assigned moderators, without other users or private fields", async () => {
    const otherHotelId = new Types.ObjectId();
    const mona = new Types.ObjectId();
    const omar = new Types.ObjectId();
    hotelQuery.exec.mockResolvedValue([
      { _id: hotelId, name: 'Nile Palace', isActive: true },
      { _id: otherHotelId, name: 'Sea View', isActive: true },
    ]);
    hotelCount.exec.mockResolvedValue(2);
    assignmentQuery.exec.mockResolvedValue([
      { moderatorId: mona, providerId: hotelId },
      { moderatorId: omar, providerId: hotelId },
    ]);
    userQuery.exec.mockResolvedValue([
      { _id: mona, firstName: 'Mona', lastName: 'Adel', email: 'mona@example.com', status: 'active' },
      { _id: omar, firstName: 'Omar', lastName: 'Ali', email: 'omar@example.com', status: 'suspended' },
    ]);

    const result = await service.listHotels();

    // One query for the page's assignments and one for their users, whatever the page size.
    expect(assignmentModel.find).toHaveBeenCalledWith({ providerType: 'hotel', providerId: { $in: [hotelId, otherHotelId] } });
    expect(userModel.find).toHaveBeenCalledWith({ _id: { $in: [mona, omar] } });
    expect(userQuery.select).toHaveBeenCalledWith('firstName lastName email status');
    expect(result.items[0].moderators).toEqual([
      { id: mona.toString(), name: 'Mona Adel', email: 'mona@example.com', status: 'active' },
      { id: omar.toString(), name: 'Omar Ali', email: 'omar@example.com', status: 'suspended' },
    ]);
    expect(result.items[1].moderators).toEqual([]);
  });

  it('looks up airline moderators by the airline provider type', async () => {
    airlineQuery.exec.mockResolvedValue([{ _id: airlineId, name: 'Test Air', code: 'TA', isActive: true }]);
    airlineCount.exec.mockResolvedValue(1);

    const result = await service.listAirlines();

    expect(assignmentModel.find).toHaveBeenCalledWith({ providerType: 'airline', providerId: { $in: [airlineId] } });
    expect(userModel.find).not.toHaveBeenCalled(); // nobody assigned
    expect(result.items[0].moderators).toEqual([]);
  });
});