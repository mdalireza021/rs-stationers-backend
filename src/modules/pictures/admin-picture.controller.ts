import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  AdminPictureDto,
  AdminPictureResponseDto,
} from './dto/admin-picture.dto.js';
import {
  MAX_PICTURE_BYTES,
  PictureService,
  type UploadedPictureFile,
} from './picture.service.js';

@ApiTags(API_TAGS.ADMIN_PICTURES)
@RequirePermission(Permission.ManageCatalog)
@Controller('admin/pictures')
export class AdminPictureController {
  constructor(private readonly pictures: PictureService) {}

  @Post()
  @ResponseMessage('Picture uploaded')
  // Read into memory after the permission check; one file, at most 4 MB.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PICTURE_BYTES, files: 1, fields: 0 },
    }),
  )
  @ApiOperation({
    summary: 'Upload a picture',
    description:
      'Requires the `deviceId` header and the `Token` of a customer with the `ManageCatalog` permission. Send one JPEG, PNG, WebP or GIF picture of at most 4 MB as the multipart field `file`; its content decides the type, not its name. Stores it in Cloudinary and returns its URLs: put them on a product picture (`imageUrl`, `thumbImageUrl`, `fullSizeImageUrl`) or as a category or manufacturer `pictureUrl`.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ type: AdminPictureResponseDto })
  @ApiBadRequestResponse({
    description:
      'No file, another field, or a file that is not a JPEG, PNG, WebP or GIF picture, or that Cloudinary could not read.',
    type: ApiErrorResponseDto,
  })
  @ApiPayloadTooLargeResponse({
    description: 'The file is larger than 4 MB.',
    type: ApiErrorResponseDto,
  })
  @ApiBadGatewayResponse({
    description: 'Cloudinary did not answer, or refused the credentials.',
    type: ApiErrorResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'CLOUDINARY_URL is not set.',
    type: ApiErrorResponseDto,
  })
  upload(
    @UploadedFile() file: UploadedPictureFile | undefined,
  ): Promise<AdminPictureDto> {
    return this.pictures.upload(file);
  }
}
