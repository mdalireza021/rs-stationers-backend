import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';

/** Query of `GET /district/getareasbydistrictid`. */
export class AreasByDistrictQueryDto {
  @ApiProperty({
    minimum: 0,
    maximum: MAX_ID,
    example: 14,
    description: 'The chosen district; 0 gives only "Select Area".',
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ID)
  districtId: number;
}
