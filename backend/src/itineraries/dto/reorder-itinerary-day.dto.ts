import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsMongoId, Max, Min } from 'class-validator';

export class ReorderItineraryDayDto {
  @ApiProperty({ description: 'One-based position, no greater than the current day count', type: 'integer', example: 2, minimum: 1, maximum: 60 })
  @IsInt()
  @Min(1)
  @Max(60)
  newPosition: number;
}

export class ReorderItineraryDayRequestDto extends ReorderItineraryDayDto {
  @ApiProperty({
    description: 'Day MongoDB ObjectId belonging to this itinerary',
    example: '507f1f77bcf86cd799439011',
    pattern: '^[a-fA-F0-9]{24}$',
  })
  @IsMongoId()
  dayId: string;
}
