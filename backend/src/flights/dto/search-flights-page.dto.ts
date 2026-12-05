import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';
import { SearchFlightsDto } from './search-flights.dto';

// GEN-05 for GET /api/flights/search only. Paging is opt-in: when page or
// returnPage is sent, each list comes back as one page of 10
// ({ items, total, page, pageSize, totalPages }); without them the lists come
// back whole, as before (FLT-16 change flight and ITN-26 rely on that).
export class SearchFlightsPageDto extends SearchFlightsDto {
  @ApiPropertyOptional({
    minimum: 1,
    example: 1,
    description:
      'GEN-05: page of the outbound list (10 per page). Sending page or returnPage returns both lists paginated.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page must be a whole number' })
  @Min(1, { message: 'page must be at least 1' })
  page?: number;

  @ApiPropertyOptional({
    minimum: 1,
    example: 1,
    description:
      'GEN-05: page of the return list on a round trip (10 per page). Sending page or returnPage returns both lists paginated.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'returnPage must be a whole number' })
  @Min(1, { message: 'returnPage must be at least 1' })
  returnPage?: number;
}
