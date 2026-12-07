import {
  Controller,
  Get,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  FirebaseServiceAccountStatusDto,
  FirebaseServiceAccountStatusResponseDto,
} from './dto/firebase-service-account.dto.js';
import {
  FirebaseServiceAccountService,
  MAX_SERVICE_ACCOUNT_BYTES,
  type UploadedServiceAccountFile,
} from './firebase-service-account.service.js';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageFirebaseServiceAccount` permission.';

@ApiTags(API_TAGS.ADMIN_MOBILE_API)
@RequirePermission(Permission.ManageFirebaseServiceAccount)
@Controller('admin/firebase-service-account')
export class AdminFirebaseServiceAccountController {
  constructor(private readonly accounts: FirebaseServiceAccountService) {}

  @Get()
  @ResponseMessage('Firebase service account')
  @ApiOperation({
    summary: 'Get the Firebase service account status',
    description: `${ADMIN_NOTE} Whether a key file is stored, for which project, and who uploaded it when. The key itself is never returned.`,
  })
  @ApiOkResponse({ type: FirebaseServiceAccountStatusResponseDto })
  status(): Promise<FirebaseServiceAccountStatusDto> {
    return this.accounts.status();
  }

  @Put()
  @ResponseMessage('Firebase service account saved')
  // Read into memory after the permission check; one small file.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_SERVICE_ACCOUNT_BYTES, files: 1, fields: 0 },
    }),
  )
  @ApiOperation({
    summary: 'Upload the Firebase service account',
    description: `${ADMIN_NOTE} Send the JSON key file from Firebase Console → Project settings → Service accounts → Generate new private key, as the multipart field \`file\` (at most 32 KB). It replaces the one stored, and is kept encrypted. Returns the status.`,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOkResponse({ type: FirebaseServiceAccountStatusResponseDto })
  @ApiBadRequestResponse({
    description:
      'No file, another field, or not a service account key file. `errors` names each problem without quoting the file.',
    type: ApiErrorResponseDto,
  })
  @ApiPayloadTooLargeResponse({
    description: 'The file is larger than 32 KB.',
    type: ApiErrorResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'CREDENTIALS_ENCRYPTION_KEY is not set.',
    type: ApiErrorResponseDto,
  })
  upload(
    @UploadedFile() file: UploadedServiceAccountFile | undefined,
    @CurrentUser() user: AuthenticatedCustomer,
  ): Promise<FirebaseServiceAccountStatusDto> {
    return this.accounts.upload(file, user.customerId);
  }
}
