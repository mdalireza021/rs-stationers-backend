import { ApiProperty } from '@nestjs/swagger';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { Environment } from '../../../config/validation.schema.js';
import type { DatabaseStatus } from '../../../database/database.constants.js';

export class HealthDataDto {
  @ApiProperty({ example: 'Rs Stationers' })
  application: string;

  @ApiProperty({ enum: Environment, example: Environment.Development })
  environment: Environment;

  @ApiProperty({
    enum: ['connected', 'disconnected', 'connecting', 'disconnecting'],
    example: 'connected',
  })
  database: DatabaseStatus;
}

export class HealthResponseDto extends ApiSuccessResponseDto<HealthDataDto> {
  @ApiProperty({ example: 'Rs Stationers API is running' })
  declare message: string;

  @ApiProperty({ type: HealthDataDto })
  data: HealthDataDto;
}
