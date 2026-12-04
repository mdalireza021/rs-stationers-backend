import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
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
}
