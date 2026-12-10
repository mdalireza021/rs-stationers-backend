import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  MobileErrorResponse,
} from '../interfaces/api-response.interface.js';

/**
 * Swagger shape of the success envelope. Endpoint response DTOs extend this
 * and add a typed `data` property.
 */
export abstract class ApiSuccessResponseDto<
  T,
> implements ApiSuccessResponse<T> {
  @ApiProperty({ example: true })
  success: true;

  @ApiProperty({ example: 'Request completed successfully' })
  message: string;

  abstract data: T;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  timestamp: string;
}

export class ApiErrorResponseDto implements ApiErrorResponse {
  @ApiProperty({ example: false })
  success: false;

  @ApiProperty({ example: 'Something went wrong' })
  message: string;

  @ApiProperty({ example: 400 })
  statusCode: number;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  timestamp: string;

  @ApiProperty({ example: '/api/v1/products' })
  path: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['name should not be empty'],
  })
  errors?: string[];

  @ApiPropertyOptional({ example: 'SHIPPING_METHOD_IN_USE' })
  code?: string;
}

/** Swagger shape of an error on the mobile app's routes. */
export class MobileErrorResponseDto implements MobileErrorResponse {
  @ApiProperty({
    type: 'object',
    additionalProperties: false,
    nullable: true,
    example: null,
    description: 'Always null on errors.',
  })
  Data: null;

  @ApiProperty({ example: 'Validation failed' })
  Message: string;

  @ApiProperty({
    type: [String],
    example: ['Data.Email must be an email'],
    description: 'Field-level details, or the message when there are none.',
  })
  ErrorList: string[];

  @ApiPropertyOptional({
    example: 'SHIPPING_NOT_CONFIGURED',
    description: 'Only on failures the app branches on, such as shipping.',
  })
  ErrorCode?: string;
}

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
