import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import type { PushSettings } from '../setting-groups.js';

/**
 * Whether push notifications are on: the body of
 * `PUT /admin/settings/push` and the data of both routes.
 */
export class PushSettingsDto implements PushSettings {
  @ApiProperty({
    example: true,
    description:
      'Off, the store sends no push at all: not order updates, not campaigns. Campaign sends are refused with 409 while it is off.',
  })
  @IsBoolean()
  pushEnabled: boolean;
}

export class PushSettingsResponseDto extends ApiSuccessResponseDto<PushSettingsDto> {
  @ApiProperty({ example: 'Push settings' })
  declare message: string;

  @ApiProperty({ type: () => PushSettingsDto })
  data: PushSettingsDto;
}
