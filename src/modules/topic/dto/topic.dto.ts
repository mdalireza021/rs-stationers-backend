import { ApiProperty } from '@nestjs/swagger';

/** A topic in the site's footer or top menu. */
export class TopicMenuItemDto {
  @ApiProperty({ example: 1 })
  Id: number;

  @ApiProperty({ example: 'AboutUs' })
  SystemName: string;

  @ApiProperty({ example: 'About us' })
  Title: string;

  @ApiProperty({
    example: 'about-us',
    description: 'The page is `/page/<SeName>`.',
  })
  SeName: string;

  @ApiProperty({ example: true })
  IncludeInFooter: boolean;

  @ApiProperty({ example: false })
  IncludeInTopMenu: boolean;

  @ApiProperty({ example: 1 })
  DisplayOrder: number;
}

/** A topic's page. */
export class TopicDetailsDto {
  @ApiProperty({ example: 1 })
  Id: number;

  @ApiProperty({ example: 'AboutUs' })
  SystemName: string;

  @ApiProperty({ example: 'About us' })
  Title: string;

  @ApiProperty({
    example: '<p>Rs Stationers has sold pens and paper since 1998.</p>',
    description: 'Sanitized HTML.',
  })
  Body: string;

  @ApiProperty({ example: 'about-us' })
  SeName: string;

  @ApiProperty({ type: String, nullable: true })
  MetaTitle: string | null;

  @ApiProperty({ type: String, nullable: true })
  MetaDescription: string | null;

  @ApiProperty({ type: String, nullable: true })
  MetaKeywords: string | null;
}

/** Body of `GET /topics`, in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
export class TopicMenuResponseDto {
  @ApiProperty({ type: () => TopicMenuItemDto, isArray: true })
  Data: TopicMenuItemDto[];

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** Body of a topic's page, in the mobile app's envelope. */
export class TopicDetailsResponseDto {
  @ApiProperty({ type: () => TopicDetailsDto })
  Data: TopicDetailsDto;

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}
