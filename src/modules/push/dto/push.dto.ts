import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { NotificationType } from '../notification-type.js';
import { OrderPushEvent } from '../order-push.js';
import { PushKind, PushStatus, PushTarget } from '../schemas/push.schema.js';

const MAX_TITLE = 100;
const MAX_BODY = 500;
const MAX_NAME = 100;
const MAX_URL = 2000;
const MAX_SUBSCRIPTION_ID = 4096;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
const trimToNull = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() || null : value;

const ITEM_RULES =
  'Product, Category, Manufacturer and Order need `itemId`, which must exist; None and Account take none.';

/** The body of creating or replacing a campaign template. */
export class PushTemplateFormDto {
  @ApiProperty({ maxLength: MAX_NAME, example: 'Back to school offer' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME)
  name: string;

  @ApiProperty({ maxLength: MAX_TITLE, example: 'Back to school sale' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TITLE)
  title: string;

  @ApiProperty({ maxLength: MAX_BODY, example: 'Up to 30% off notebooks.' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_BODY)
  body: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_URL,
    description: 'An https picture URL shown in the notification.',
  })
  @IsOptional()
  @Transform(trimToNull)
  @IsUrl(
    { protocols: ['https'], require_protocol: true },
    { message: 'imageUrl must be an https URL' },
  )
  @MaxLength(MAX_URL)
  imageUrl?: string | null;

  @ApiPropertyOptional({
    enum: NotificationType,
    enumName: 'NotificationType',
    default: NotificationType.None,
    description: `What tapping the push opens. ${ITEM_RULES}`,
  })
  @IsOptional()
  @IsEnum(NotificationType)
  itemType?: NotificationType;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MAX_ID,
    example: 1001,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  itemId?: number | null;
}

export class PushTemplateDto {
  @ApiProperty({ example: 1 })
  templateId: number;

  @ApiProperty({ example: 'Back to school offer' })
  name: string;

  @ApiProperty({ example: 'Back to school sale' })
  title: string;

  @ApiProperty({ example: 'Up to 30% off notebooks.' })
  body: string;

  @ApiProperty({ type: String, nullable: true })
  imageUrl: string | null;

  @ApiProperty({ enum: NotificationType, enumName: 'NotificationType' })
  itemType: NotificationType;

  @ApiProperty({ type: Number, nullable: true, example: 1001 })
  itemId: number | null;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

export class PushTemplateResponseDto extends ApiSuccessResponseDto<PushTemplateDto> {
  @ApiProperty({ example: 'Push template' })
  declare message: string;

  @ApiProperty({ type: () => PushTemplateDto })
  data: PushTemplateDto;
}

export class PushTemplateListResponseDto extends ApiSuccessResponseDto<
  PushTemplateDto[]
> {
  @ApiProperty({ example: 'Push templates' })
  declare message: string;

  @ApiProperty({ type: () => [PushTemplateDto] })
  data: PushTemplateDto[];
}

/** The body of rewording an order push. */
export class PushEventTemplateFormDto {
  @ApiProperty({ maxLength: MAX_TITLE, example: 'Order placed' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TITLE)
  title: string;

  @ApiProperty({
    maxLength: MAX_BODY,
    example: "Thanks {{customerName}}! We've received order {{orderNumber}}.",
    description:
      'May use `{{orderNumber}}`, `{{customerName}}` and `{{total}}`. Anything else in braces is sent as written.',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_BODY)
  body: string;

  @ApiProperty({
    example: true,
    description: 'Off, this event sends no push.',
  })
  @IsBoolean()
  enabled: boolean;
}

export class PushEventTemplateDto {
  @ApiProperty({ enum: OrderPushEvent, enumName: 'OrderPushEvent' })
  event: OrderPushEvent;

  @ApiProperty({ example: 'Order placed' })
  title: string;

  @ApiProperty({ example: 'Your order {{orderNumber}} is confirmed.' })
  body: string;

  @ApiProperty({ example: true })
  enabled: boolean;

  @ApiProperty({
    example: false,
    description: 'Whether an administrator reworded it; false is the default.',
  })
  customized: boolean;

  @ApiProperty({
    enum: NotificationType,
    enumName: 'NotificationType',
    example: NotificationType.Order,
    description: 'Always Order: the push carries the order id as `itemId`.',
  })
  itemType: NotificationType;
}

export class PushEventTemplateResponseDto extends ApiSuccessResponseDto<PushEventTemplateDto> {
  @ApiProperty({ example: 'Order push' })
  declare message: string;

  @ApiProperty({ type: () => PushEventTemplateDto })
  data: PushEventTemplateDto;
}

export class PushEventTemplateListResponseDto extends ApiSuccessResponseDto<
  PushEventTemplateDto[]
> {
  @ApiProperty({ example: 'Order pushes' })
  declare message: string;

  @ApiProperty({ type: () => [PushEventTemplateDto] })
  data: PushEventTemplateDto[];
}

export class ItemTypeDto {
  @ApiProperty({ example: 10 })
  value: number;

  @ApiProperty({ example: 'Product' })
  label: string;

  @ApiProperty({
    example: true,
    description: 'Whether the push must carry an `itemId`.',
  })
  needsItemId: boolean;
}

export class ItemTypeListResponseDto extends ApiSuccessResponseDto<
  ItemTypeDto[]
> {
  @ApiProperty({ example: 'Item types' })
  declare message: string;

  @ApiProperty({ type: () => [ItemTypeDto] })
  data: ItemTypeDto[];
}

/** Who a campaign goes to. */
export enum CampaignTarget {
  All = 'all',
  Subscription = 'subscription',
  Customer = 'customer',
}

/** The body of `POST /admin/push/send`. */
export class SendCampaignDto {
  @ApiProperty({
    enum: CampaignTarget,
    enumName: 'CampaignTarget',
    description:
      "`all` Android devices; one device by `subscriptionId`; or all of one customer's devices by `customerId`.",
  })
  @IsEnum(CampaignTarget)
  target: CampaignTarget;

  @ApiPropertyOptional({
    maxLength: MAX_SUBSCRIPTION_ID,
    description: 'The FCM token; required for `subscription`.',
  })
  @ValidateIf((o: SendCampaignDto) => o.target === CampaignTarget.Subscription)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SUBSCRIPTION_ID)
  subscriptionId?: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_ID,
    description: 'The customer; required for `customer`.',
  })
  @ValidateIf((o: SendCampaignDto) => o.target === CampaignTarget.Customer)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  customerId?: number;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_ID,
    description:
      'A saved template to start from. Fields below override it; without one, `title` and `body` are required.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  templateId?: number;

  @ApiPropertyOptional({ maxLength: MAX_TITLE })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TITLE)
  title?: string;

  @ApiPropertyOptional({ maxLength: MAX_BODY })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_BODY)
  body?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: MAX_URL })
  @IsOptional()
  @Transform(trimToNull)
  @IsUrl(
    { protocols: ['https'], require_protocol: true },
    { message: 'imageUrl must be an https URL' },
  )
  @MaxLength(MAX_URL)
  imageUrl?: string | null;

  @ApiPropertyOptional({
    enum: NotificationType,
    enumName: 'NotificationType',
    description: `Overrides the template's type, with \`itemId\`. ${ITEM_RULES}`,
  })
  @IsOptional()
  @IsEnum(NotificationType)
  itemType?: NotificationType;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MAX_ID,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  itemId?: number | null;
}

/** Query of `GET /admin/push/audience`. */
export class PushAudienceQueryDto {
  @ApiProperty({ enum: CampaignTarget, enumName: 'CampaignTarget' })
  @IsEnum(CampaignTarget)
  target: CampaignTarget;

  @ApiPropertyOptional({ maxLength: MAX_SUBSCRIPTION_ID })
  @ValidateIf(
    (o: PushAudienceQueryDto) => o.target === CampaignTarget.Subscription,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SUBSCRIPTION_ID)
  subscriptionId?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_ID })
  @ValidateIf((o: PushAudienceQueryDto) => o.target === CampaignTarget.Customer)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  customerId?: number;
}

export class PushAudienceDto {
  @ApiProperty({ example: 120, description: 'Android devices it would reach.' })
  devices: number;
}

export class PushAudienceResponseDto extends ApiSuccessResponseDto<PushAudienceDto> {
  @ApiProperty({ example: 'Audience' })
  declare message: string;

  @ApiProperty({ type: () => PushAudienceDto })
  data: PushAudienceDto;
}

/** Query of `GET /admin/push/history`. */
export class PushHistoryQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ enum: PushStatus, enumName: 'PushStatus' })
  @IsOptional()
  @IsEnum(PushStatus)
  status?: PushStatus;

  @ApiPropertyOptional({ enum: PushKind, enumName: 'PushKind' })
  @IsOptional()
  @IsEnum(PushKind)
  kind?: PushKind;
}

export class PushNotificationDto {
  @ApiProperty({ example: 12 })
  pushNotificationId: number;

  @ApiProperty({ enum: PushKind, enumName: 'PushKind' })
  kind: PushKind;

  @ApiProperty({ enum: PushTarget, enumName: 'PushTarget' })
  target: PushTarget;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '42',
    description:
      'The customer id, or the first characters of the token; never a whole token.',
  })
  targetValue: string | null;

  @ApiProperty({
    enum: OrderPushEvent,
    enumName: 'OrderPushEvent',
    nullable: true,
  })
  event: OrderPushEvent | null;

  @ApiProperty({ example: 'Back to school sale' })
  title: string;

  @ApiProperty({ example: 'Up to 30% off notebooks.' })
  body: string;

  @ApiProperty({ type: String, nullable: true })
  imageUrl: string | null;

  @ApiProperty({ enum: NotificationType, enumName: 'NotificationType' })
  itemType: NotificationType;

  @ApiProperty({ type: Number, nullable: true })
  itemId: number | null;

  @ApiProperty({
    enum: PushStatus,
    enumName: 'PushStatus',
    description:
      '`sending` means devices are left: call continue until it is not.',
  })
  status: PushStatus;

  @ApiProperty({ example: 118 })
  sentCount: number;

  @ApiProperty({ example: 2 })
  failedCount: number;

  @ApiProperty({ example: 120 })
  totalAudience: number;

  @ApiProperty({ example: 0, description: 'Devices not yet sent to.' })
  remaining: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'UNREGISTERED',
    description: "The first failure's code.",
  })
  error: string | null;

  @ApiProperty({ type: Number, nullable: true })
  createdByCustomerId: number | null;

  @ApiProperty({ type: Date })
  createdAt: Date;
}

export class PushNotificationResponseDto extends ApiSuccessResponseDto<PushNotificationDto> {
  @ApiProperty({ example: 'Push sent' })
  declare message: string;

  @ApiProperty({ type: () => PushNotificationDto })
  data: PushNotificationDto;
}

export class PushNotificationPageDto {
  @ApiProperty({ type: () => [PushNotificationDto] })
  items: PushNotificationDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class PushNotificationPageResponseDto extends ApiSuccessResponseDto<PushNotificationPageDto> {
  @ApiProperty({ example: 'Push history' })
  declare message: string;

  @ApiProperty({ type: () => PushNotificationPageDto })
  data: PushNotificationPageDto;
}
