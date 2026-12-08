import { ApiProperty } from '@nestjs/swagger';
import { CustomerInfoDto } from './customer-info.dto.js';

/** `Data` of the login response: the customer and their session token. */
export class CustomerLoginDataDto {
  @ApiProperty({ type: () => CustomerInfoDto, nullable: true })
  CustomerInfo: CustomerInfoDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example:
      'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJDdXN0b21lcklkIjo2MDM5NzU0LCJleHAiOjE4MTE5MzQ0NzIuMH0.OeIxj7icfL6fZcgU7F_t40oJLrquBdeSvkjZPF9VuHM',
    description:
      'Customer JWT to send in the `Token` header on later requests.',
  })
  Token: string | null;
}

/**
 * Body of `POST /customer/login`. The mobile app expects this
 * `Data` / `Message` / `ErrorList` envelope instead of the API's standard
 * success envelope, so the route skips `ResponseTransformInterceptor`.
 */
export class CustomerLoginResponseDto {
  @ApiProperty({ type: () => CustomerLoginDataDto, nullable: true })
  Data: CustomerLoginDataDto | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({
    type: String,
    isArray: true,
    nullable: true,
    example: [''],
  })
  ErrorList: (string | null)[] | null;
}
