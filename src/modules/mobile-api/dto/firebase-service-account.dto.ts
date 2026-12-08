import { ApiProperty } from '@nestjs/swagger';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';

/** What the admin sees of the service account: never the key. */
export class FirebaseServiceAccountStatusDto {
  @ApiProperty({ example: true })
  configured: boolean;

  @ApiProperty({
    example: true,
    description: 'False until `CREDENTIALS_ENCRYPTION_KEY` is set.',
  })
  encryptionAvailable: boolean;

  @ApiProperty({ type: String, nullable: true, example: 'rs-stationers' })
  projectId: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'firebase-adminsdk@rs-stationers.iam.gserviceaccount.com',
  })
  clientEmail: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '1a2b3c4d5e6f',
    description: 'Names the key in Google Cloud; it is not the key.',
  })
  privateKeyId: string | null;

  @ApiProperty({ type: Date, nullable: true })
  uploadedAt: Date | null;

  @ApiProperty({ type: Number, nullable: true, example: 1 })
  uploadedByCustomerId: number | null;
}

export class FirebaseServiceAccountStatusResponseDto extends ApiSuccessResponseDto<FirebaseServiceAccountStatusDto> {
  @ApiProperty({ example: 'Firebase service account' })
  declare message: string;

  @ApiProperty({ type: () => FirebaseServiceAccountStatusDto })
  data: FirebaseServiceAccountStatusDto;
}
