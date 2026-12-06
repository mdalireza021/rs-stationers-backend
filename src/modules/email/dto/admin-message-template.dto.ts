import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { EmailTemplate } from '../email-message.js';

export const MAX_SUBJECT_LENGTH = 200;
export const MAX_TEMPLATE_BODY_LENGTH = 50_000;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** The body of saving a message template. */
export class MessageTemplateFormDto {
  @ApiProperty({
    maxLength: MAX_SUBJECT_LENGTH,
    example: 'Your order %Order.OrderNumber% is confirmed',
    description:
      "Plain text on one line, with the email's tokens. Body-only tokens (tables, secrets such as the recovery link) are not allowed.",
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SUBJECT_LENGTH)
  @Matches(/^[^\r\n]*$/, { message: 'subject must be one line' })
  subject: string;

  @ApiProperty({
    maxLength: MAX_TEMPLATE_BODY_LENGTH,
    example:
      '<h1>Thank you, %Order.CustomerFirstName%</h1>\n<p>We have your order %Order.OrderNumber%.</p>\n%Order.Products%',
    description:
      "HTML with the email's tokens, put inside the store's layout and signature. Saved sanitized: formatting, tables, inline styles, links (http, https, mailto, tel) and https pictures are kept; scripts, style sheets, event handlers, frames and forms are removed. The plain-text part is made from it.",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEMPLATE_BODY_LENGTH)
  body: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Off: the coded email is sent, and the template is kept.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** The body of previewing a message template. */
export class MessageTemplatePreviewFormDto extends PickType(
  MessageTemplateFormDto,
  ['subject', 'body'] as const,
) {}

/** A value a template can show. */
export class MessageTokenDto {
  @ApiProperty({ example: '%Order.OrderNumber%' })
  token: string;

  @ApiProperty({ example: 'The order number customers see.' })
  description: string;

  @ApiProperty({
    example: 'RS-000123',
    description: 'What the preview shows, as plain text.',
  })
  example: string;

  @ApiProperty({
    example: false,
    description:
      'Only for the body: an HTML table, or a secret such as the recovery link.',
  })
  bodyOnly: boolean;

  @ApiProperty({ example: false, description: 'The body must show it.' })
  required: boolean;
}

/** A subject and body with tokens. */
export class MessageTemplateTextDto {
  @ApiProperty({ example: 'Order %Order.OrderNumber% received' })
  subject: string;

  @ApiProperty({
    example:
      '<h1 style="font-size:20px;margin:0 0 16px">Thank you for your order</h1>',
  })
  body: string;
}

/** What an administrator saved for an email. */
export class SavedMessageTemplateDto extends MessageTemplateTextDto {
  @ApiProperty({
    example: true,
    description: 'Off: the coded email is sent.',
  })
  isActive: boolean;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

/** An email in the admin list. */
export class AdminMessageTemplateSummaryDto {
  @ApiProperty({
    enum: EmailTemplate,
    example: EmailTemplate.OrderPlacedCustomer,
  })
  name: EmailTemplate;

  @ApiProperty({ example: 'Sent to the customer when they place an order.' })
  description: string;

  @ApiProperty({
    example: false,
    description: 'Whether a template is saved for the email.',
  })
  customized: boolean;

  @ApiProperty({
    example: false,
    description:
      'Whether the saved template is used. False without one: the coded email is sent.',
  })
  isActive: boolean;

  @ApiProperty({
    example: 'Order %Order.OrderNumber% received',
    description: "The saved template's subject, else the starter's.",
  })
  subject: string;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

/** An email: its saved template, the starter, and the tokens it may show. */
export class AdminMessageTemplateDto {
  @ApiProperty({
    enum: EmailTemplate,
    example: EmailTemplate.OrderPlacedCustomer,
  })
  name: EmailTemplate;

  @ApiProperty({ example: 'Sent to the customer when they place an order.' })
  description: string;

  @ApiProperty({
    type: () => SavedMessageTemplateDto,
    nullable: true,
    description: 'Null when none is saved: the coded email is sent.',
  })
  template: SavedMessageTemplateDto | null;

  @ApiProperty({
    type: () => MessageTemplateTextDto,
    description:
      'The coded email written with tokens, to start a template from.',
  })
  default: MessageTemplateTextDto;

  @ApiProperty({ type: () => [MessageTokenDto] })
  tokens: MessageTokenDto[];
}

/** An email as a template makes it with the tokens' examples. */
export class MessageTemplatePreviewDto {
  @ApiProperty({ example: 'Order RS-000123 received' })
  subject: string;

  @ApiProperty({
    description:
      'The whole HTML email. Show it in a sandboxed frame without scripts.',
  })
  html: string;

  @ApiProperty({ description: 'The plain-text part.' })
  text: string;
}

export class AdminMessageTemplateListResponseDto extends ApiSuccessResponseDto<
  AdminMessageTemplateSummaryDto[]
> {
  @ApiProperty({ example: 'Message templates' })
  declare message: string;

  @ApiProperty({ type: () => [AdminMessageTemplateSummaryDto] })
  data: AdminMessageTemplateSummaryDto[];
}

export class AdminMessageTemplateResponseDto extends ApiSuccessResponseDto<AdminMessageTemplateDto> {
  @ApiProperty({ example: 'Message template' })
  declare message: string;

  @ApiProperty({ type: () => AdminMessageTemplateDto })
  data: AdminMessageTemplateDto;
}

export class MessageTemplatePreviewResponseDto extends ApiSuccessResponseDto<MessageTemplatePreviewDto> {
  @ApiProperty({ example: 'Message template preview' })
  declare message: string;

  @ApiProperty({ type: () => MessageTemplatePreviewDto })
  data: MessageTemplatePreviewDto;
}
