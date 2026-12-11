import { ApiProperty } from '@nestjs/swagger';
import { PAGE_SIZE } from '../../common/pagination/pagination';

/** A moderator assigned to a hotel or airline (ACC-13). */
export class ProviderModeratorDto {
  @ApiProperty({ example: '6aef52048e9d356647b49fdd' })
  id!: string;

  @ApiProperty({ example: 'Mona Adel' })
  name!: string;

  @ApiProperty({ example: 'mona@example.com' })
  email!: string;

  @ApiProperty({ example: 'active', description: 'Account status, e.g. active or suspended (ACC-15)' })
  status!: string;
}

export class AdminAirlineItemDto {
  @ApiProperty({ example: '6aef52048e9d356647b49fdc' })
  id!: string;

  @ApiProperty({ example: 'EgyptAir' })
  name!: string;

  @ApiProperty({ example: 'MS' })
  code!: string;

  @ApiProperty({ example: true, description: 'false when the admin deactivated the airline (ACC-15)' })
  isActive!: boolean;

  @ApiProperty({ type: [ProviderModeratorDto], description: 'Moderators assigned to this airline; empty if none' })
  moderators!: ProviderModeratorDto[];
}

export class AdminHotelItemDto {
  @ApiProperty({ example: '6b003af8c4b40a95248bc519' })
  id!: string;

  @ApiProperty({ example: 'Nile Palace Hotel' })
  name!: string;

  @ApiProperty({ example: true, description: 'false when the admin deactivated the hotel (ACC-15)' })
  isActive!: boolean;

  @ApiProperty({ type: [ProviderModeratorDto], description: 'Moderators assigned to this hotel; empty if none' })
  moderators!: ProviderModeratorDto[];
}

export class AdminAirlinesPageDto {
  @ApiProperty({ type: [AdminAirlineItemDto] })
  items!: AdminAirlineItemDto[];

  @ApiProperty({ example: 12 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: PAGE_SIZE, description: 'Always 10' })
  pageSize!: number;

  @ApiProperty({ example: 2 })
  totalPages!: number;
}

export class AdminHotelsPageDto {
  @ApiProperty({ type: [AdminHotelItemDto] })
  items!: AdminHotelItemDto[];

  @ApiProperty({ example: 12 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: PAGE_SIZE, description: 'Always 10' })
  pageSize!: number;

  @ApiProperty({ example: 2 })
  totalPages!: number;
}