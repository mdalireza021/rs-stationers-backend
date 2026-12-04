import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsObject, ValidateNested } from 'class-validator';
import { CustomerInfoDto } from './customer-info.dto.js';

/**
 * Body of `GET` and `POST /customer/info`: the signed-in customer's profile
 * in the mobile app's `Data` / `Message` / `ErrorList` envelope. The routes
 * skip `ResponseTransformInterceptor`.
 */
export class CustomerInfoResponseDto {
  @ApiProperty({ type: () => CustomerInfoDto, nullable: true })
  Data: CustomerInfoDto | null;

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

/** Body of `POST /customer/info`: the edited profile under `Data`. */
export class CustomerInfoRequestDto {
  @ApiProperty({ type: () => CustomerInfoDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerInfoDto)
  Data: CustomerInfoDto;
}
