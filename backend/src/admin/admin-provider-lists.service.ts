import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { ModeratorAssignment, ProviderType } from '../users/schemas/moderatorassignment.schema';
import { User } from '../users/schemas/user.schema';
import { PAGE_SIZE, paginate, skipFor } from '../common/pagination/pagination';
import { AdminAirlinesPageDto, AdminHotelsPageDto, ProviderModeratorDto } from './dto/provider-list.dto';

type ProviderRow = { _id: Types.ObjectId; name: string; code?: string; isActive?: boolean };
type AssignmentRow = { moderatorId: Types.ObjectId; providerId: Types.ObjectId };
type ModeratorRow = { _id: Types.ObjectId; firstName: string; lastName: string; email: string; status: string };

/**
 * ACC-13 / ACC-15: admin lists of all airlines and hotels, active and deactivated,
 * so the admin can link a new moderator to one and deactivate or reactivate them.
 * Each row also lists the moderators assigned to it, so the admin can see who runs it.
 */
@Injectable()
export class AdminProviderListsService {
  constructor(
    @InjectModel(Hotel.name) private hotelModel: Model<Hotel>,
    @InjectModel(Airline.name) private airlineModel: Model<Airline>,
    @InjectModel(ModeratorAssignment.name) private assignmentModel: Model<ModeratorAssignment>,
    @InjectModel(User.name) private userModel: Model<User>,
  ) {}

  /** The moderators assigned to each provider on the page, keyed by provider ID (two queries per page). */
  private async moderatorsFor(
    providerType: ProviderType,
    providerIds: Types.ObjectId[],
  ): Promise<Map<string, ProviderModeratorDto[]>> {
    const byProvider = new Map<string, ProviderModeratorDto[]>();
    if (providerIds.length === 0) return byProvider;
    const assignments = await this.assignmentModel
      .find({ providerType, providerId: { $in: providerIds } })
      .select('moderatorId providerId')
      .lean<AssignmentRow[]>()
      .exec();
    if (assignments.length === 0) return byProvider;
    const moderators = await this.userModel
      .find({ _id: { $in: assignments.map((a) => a.moderatorId) } })
      .select('firstName lastName email status')
      .sort({ firstName: 1, lastName: 1, _id: 1 })
      .lean<ModeratorRow[]>()
      .exec();
    const providerOf = new Map(assignments.map((a) => [a.moderatorId.toString(), a.providerId.toString()]));
    for (const moderator of moderators) {
      const providerId = providerOf.get(moderator._id.toString());
      if (!providerId) continue;
      const list = byProvider.get(providerId) ?? [];
      list.push({
        id: moderator._id.toString(),
        name: `${moderator.firstName} ${moderator.lastName}`.trim(),
        email: moderator.email,
        status: moderator.status,
      });
      byProvider.set(providerId, list);
    }
    return byProvider;
  }

  async listAirlines(page = 1): Promise<AdminAirlinesPageDto> {
    const [rows, total] = await Promise.all([
      this.airlineModel
        .find()
        .sort({ name: 1, _id: 1 })
        .skip(skipFor(page))
        .limit(PAGE_SIZE)
        .select('name code isActive')
        .lean<ProviderRow[]>()
        .exec(),
      this.airlineModel.countDocuments().exec(),
    ]);

    const moderators = await this.moderatorsFor(ProviderType.AIRLINE, rows.map((row) => row._id));
    const items = rows.map((row) => ({
      id: row._id.toString(),
      name: row.name,
      code: row.code ?? '',
      // older documents may not have the field yet; they count as active
      isActive: row.isActive !== false,
      moderators: moderators.get(row._id.toString()) ?? [],
    }));
    return paginate(items, total, page);
  }

  async listHotels(page = 1): Promise<AdminHotelsPageDto> {
    const [rows, total] = await Promise.all([
      this.hotelModel
        .find()
        .sort({ name: 1, _id: 1 })
        .skip(skipFor(page))
        .limit(PAGE_SIZE)
        .select('name isActive')
        .lean<ProviderRow[]>()
        .exec(),
      this.hotelModel.countDocuments().exec(),
    ]);

    const moderators = await this.moderatorsFor(ProviderType.HOTEL, rows.map((row) => row._id));
    const items = rows.map((row) => ({
      id: row._id.toString(),
      name: row.name,
      isActive: row.isActive !== false,
      moderators: moderators.get(row._id.toString()) ?? [],
    }));
    return paginate(items, total, page);
  }
}