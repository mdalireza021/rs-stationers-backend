import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { EmailTemplate } from '../email-message.js';
import { QueuedEmailStatus } from '../queued-email.repository.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Query of `GET /admin/emails`. */
export class AdminEmailListQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({
    enum: QueuedEmailStatus,
    enumName: 'QueuedEmailStatus',
  })
  @IsOptional()
  @IsEnum(QueuedEmailStatus)
  status?: QueuedEmailStatus;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_ID, example: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  orderId?: number;

  @ApiPropertyOptional({
    example: 'jane@',
    description: 'Part of the recipient or the subject.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

/** An email in the outbox, without its body. */
export class AdminEmailSummaryDto {
  @ApiProperty({ example: 12 })
  queuedEmailId: number;

  @ApiProperty({ enum: EmailTemplate, enumName: 'EmailTemplate' })
  template: EmailTemplate;

  @ApiProperty({ enum: QueuedEmailStatus, enumName: 'QueuedEmailStatus' })
  status: QueuedEmailStatus;

  @ApiProperty({ example: 'jane@example.com' })
  to: string;

  @ApiProperty({ type: String, nullable: true, example: 'Jane Doe' })
  toName: string | null;

  @ApiProperty({ example: 'Order RS-000007 received' })
  subject: string;

  @ApiProperty({ type: Number, nullable: true, example: 7 })
  orderId: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 5 })
  customerId: number | null;

  @ApiProperty({ example: 1, description: 'Attempts so far (at most 3).' })
  sentTries: number;

  @ApiProperty({ type: Date, nullable: true })
  sentAt: Date | null;

  @ApiProperty({
    type: Date,
    description: 'When it may be sent, or tried again.',
  })
  nextAttemptAt: Date;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'Why the last attempt failed.',
  })
  lastError: string | null;

  @ApiProperty({
    type: Boolean,
    example: false,
    description:
      'True when the body was never stored because it held a password recovery link: the body shown is a placeholder. Such an email is sent once, at once, and cannot be sent again; failed after one attempt.',
  })
  redacted: boolean;

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;
}

/** An email with its body. */
export class AdminEmailDto extends AdminEmailSummaryDto {
  @ApiProperty({ example: '<!DOCTYPE html><html>...</html>' })
  html: string;

  @ApiProperty({ example: 'Thank you for your order...' })
  text: string;
}

export class AdminEmailPageDto {
  @ApiProperty({ type: () => [AdminEmailSummaryDto] })
  items: AdminEmailSummaryDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminEmailPageResponseDto extends ApiSuccessResponseDto<AdminEmailPageDto> {
  @ApiProperty({ example: 'Emails' })
  declare message: string;

  @ApiProperty({ type: () => AdminEmailPageDto })
  data: AdminEmailPageDto;
}

export class AdminEmailResponseDto extends ApiSuccessResponseDto<AdminEmailDto> {
  @ApiProperty({ example: 'Email' })
  declare message: string;

  @ApiProperty({ type: () => AdminEmailDto })
  data: AdminEmailDto;
}

/** What a send-emails run did. */
export class SendEmailsResultDto {
  @ApiProperty({ example: 3 })
  sent: number;

  @ApiProperty({ example: 0, description: 'Attempts that failed this run.' })
  failed: number;

  @ApiProperty({
    example: false,
    description:
      'True when the run stopped at its limit (25 emails, about 20 seconds): more may be due.',
  })
  more: boolean;
}

export class SendEmailsResponseDto extends ApiSuccessResponseDto<SendEmailsResultDto> {
  @ApiProperty({ example: 'Emails sent' })
  declare message: string;

  @ApiProperty({ type: () => SendEmailsResultDto })
  data: SendEmailsResultDto;
}
