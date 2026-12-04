import { ApiProperty } from '@nestjs/swagger';

/**
 * Body of `GET /customer/logout`: the mobile app's `Message` / `ErrorList`
 * envelope without `Data`. The route skips `ResponseTransformInterceptor`.
 */
export class CustomerLogoutResponseDto {
  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({
    type: String,
    isArray: true,
    nullable: true,
    example: [''],
  })
  ErrorList: string[] | null;
}
