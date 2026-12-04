import { ApiProperty } from '@nestjs/swagger';
import {
  CUSTOM_PROPERTIES_API_OPTIONS,
  type CustomProperties,
} from './custom-properties.js';

export class LanguageDto {
  @ApiProperty({ type: String, nullable: true, example: 'English' })
  Name: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'en.png' })
  FlagImageFileName: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 0 })
  Id: number | null;

  @ApiProperty(CUSTOM_PROPERTIES_API_OPTIONS)
  CustomProperties: CustomProperties | null;
}

export class LanguageNavSelectorDto {
  @ApiProperty({ type: () => [LanguageDto], nullable: true })
  AvailableLanguages: LanguageDto[] | null;

  @ApiProperty({ type: Number, nullable: true, example: 2 })
  CurrentLanguageId: number | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  UseImages: boolean | null;

  @ApiProperty(CUSTOM_PROPERTIES_API_OPTIONS)
  CustomProperties: CustomProperties | null;
}
