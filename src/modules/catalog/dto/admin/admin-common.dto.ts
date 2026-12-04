import { ApiProperty } from '@nestjs/swagger';
import { ApiSuccessResponseDto } from '../../../../common/dto/api-response.dto.js';

/** Longest name accepted for a category, brand or product. */
export const MAX_NAME_LENGTH = 400;
/** Longest HTML description accepted. */
export const MAX_DESCRIPTION_LENGTH = 100_000;
export const MAX_URL_LENGTH = 2000;
/** Largest price or amount accepted, in Taka. */
export const MAX_AMOUNT = 10_000_000;
/** Range of `displayOrder`. */
export const MAX_DISPLAY_ORDER = 1_000_000;
/** Largest stock quantity accepted. */
export const MAX_STOCK = 1_000_000_000;
export const AMOUNT = {
  allowNaN: false,
  allowInfinity: false,
  maxDecimalPlaces: 2,
} as const;
export const URL = { require_protocol: true } as const;

/** Body of an admin route that returns nothing, such as a delete. */
export class AdminEmptyResponseDto extends ApiSuccessResponseDto<null> {
  @ApiProperty({ example: 'Deleted' })
  declare message: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: false,
    nullable: true,
    example: null,
    description: 'Always null.',
  })
  data: null;
}
