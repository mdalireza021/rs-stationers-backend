import { ApiProperty } from '@nestjs/swagger';

/** A district or city in a dropdown list. */
export class DirectoryEntryDto {
  @ApiProperty({ example: 14 })
  Id: number;

  @ApiProperty({ example: 'Dhaka' })
  Name: string;
}

/**
 * Body of `GET /directory/districts` and
 * `GET /directory/districts/:districtId/cities`, in the mobile app's
 * `Data` / `Message` / `ErrorList` envelope.
 */
export class DirectoryListResponseDto {
  @ApiProperty({ type: () => DirectoryEntryDto, isArray: true })
  Data: DirectoryEntryDto[];

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}
