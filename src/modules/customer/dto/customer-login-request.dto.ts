import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsObject, ValidateNested } from 'class-validator';
import { CustomerLoginFormDto } from './customer-login-form.dto.js';

/** Body of `POST /customer/login`: the filled-in login form under `Data`. */
export class CustomerLoginRequestDto {
  @ApiProperty({ type: () => CustomerLoginFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerLoginFormDto)
  Data: CustomerLoginFormDto;
}
