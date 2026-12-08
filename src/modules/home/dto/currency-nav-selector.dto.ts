import { ApiProperty } from '@nestjs/swagger';
import {
  CUSTOM_PROPERTIES_API_OPTIONS,
  type CustomProperties,
} from './custom-properties.js';

export class CurrencyDto {
  @ApiProperty({ type: String, nullable: true, example: 'Taka' })
  Name: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'tk' })
  CurrencySymbol: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 6 })
  Id: number | null;

  @ApiProperty(CUSTOM_PROPERTIES_API_OPTIONS)
  CustomProperties: CustomProperties | null;
}

export class CurrencyNavSelectorDto {
  @ApiProperty({ type: () => [CurrencyDto], nullable: true })
  AvailableCurrencies: CurrencyDto[] | null;

  @ApiProperty({ type: Number, nullable: true, example: 6 })
  CurrentCurrencyId: number | null;

  @ApiProperty(CUSTOM_PROPERTIES_API_OPTIONS)
  CustomProperties: CustomProperties | null;
}
