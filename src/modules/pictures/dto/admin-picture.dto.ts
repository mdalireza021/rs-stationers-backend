import { ApiProperty } from '@nestjs/swagger';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { PictureType } from '../picture-type.js';

const CLOUDINARY_EXAMPLE =
  'https://res.cloudinary.com/rs-stationers/image/upload';

/** An uploaded picture: put its URLs on a product picture or a category. */
export class AdminPictureDto {
  @ApiProperty({
    example: 'rs-stationers/k3j9xq2mbl1vzt0hy7ra',
    description: 'The picture in Cloudinary.',
  })
  publicId: string;

  @ApiProperty({
    example: `${CLOUDINARY_EXAMPLE}/c_limit,w_600,h_600,f_auto,q_auto/v1764936000/rs-stationers/k3j9xq2mbl1vzt0hy7ra.jpg`,
    description: 'At most 600 × 600, for the product page.',
  })
  imageUrl: string;

  @ApiProperty({
    example: `${CLOUDINARY_EXAMPLE}/c_limit,w_150,h_150,f_auto,q_auto/v1764936000/rs-stationers/k3j9xq2mbl1vzt0hy7ra.jpg`,
    description: 'At most 150 × 150, for lists and the cart.',
  })
  thumbImageUrl: string;

  @ApiProperty({
    example: `${CLOUDINARY_EXAMPLE}/v1764936000/rs-stationers/k3j9xq2mbl1vzt0hy7ra.jpg`,
    description: 'As uploaded.',
  })
  fullSizeImageUrl: string;

  @ApiProperty({ example: 1200 })
  width: number;

  @ApiProperty({ example: 900 })
  height: number;

  @ApiProperty({ enum: PictureType, enumName: 'PictureType' })
  contentType: PictureType;

  @ApiProperty({ example: 284133, description: 'Bytes uploaded.' })
  size: number;
}

export class AdminPictureResponseDto extends ApiSuccessResponseDto<AdminPictureDto> {
  @ApiProperty({ example: 'Picture uploaded' })
  declare message: string;

  @ApiProperty({ type: () => AdminPictureDto })
  data: AdminPictureDto;
}
