import { ApiProperty } from '@nestjs/swagger';
import { SliderLinkType } from '../home-slider-link.js';

/** A slide the home page shows. */
export class HomeSlideDto {
  @ApiProperty({ example: 1 })
  Id: number;

  @ApiProperty({
    example: 'https://res.cloudinary.com/demo/image/upload/back-to-school.jpg',
  })
  PictureUrl: string;

  @ApiProperty({
    example: 'https://res.cloudinary.com/demo/image/upload/back-to-school.jpg',
    description: 'The picture for phones: `PictureUrl` when there is none.',
  })
  MobilePictureUrl: string;

  @ApiProperty({ type: String, nullable: true, example: 'Back to school' })
  Title: string | null;

  @ApiProperty({ enum: SliderLinkType, example: SliderLinkType.Category })
  LinkType: SliderLinkType;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 4,
    description: 'The product, category, brand or topic id.',
  })
  EntityId: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'stationery',
    description:
      "The item's seName, for the site: a topic's page is `/page/<SeName>`.",
  })
  SeName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The address of a Url link.',
  })
  Url: string | null;
}

export class HomeSlidersDto {
  @ApiProperty({
    example: true,
    description: 'Whether the app shows the slider (an app landing setting).',
  })
  IsEnabled: boolean;

  @ApiProperty({ example: true })
  AutoPlay: boolean;

  @ApiProperty({ example: 5, description: 'Seconds per slide.' })
  AutoPlayTimeout: number;

  @ApiProperty({
    type: () => [HomeSlideDto],
    description:
      'At most 20 published slides showing now, in display order; none while the slider is off. A slide leading to a hidden product, category, brand or topic is left out.',
  })
  Sliders: HomeSlideDto[];
}

/** Body of `GET /home/sliders`, in the mobile app's envelope. */
export class HomeSlidersResponseDto {
  @ApiProperty({ type: () => HomeSlidersDto })
  Data: HomeSlidersDto;

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}
