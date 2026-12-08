import {
  type ArgumentMetadata,
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import {
  COUPON_CODE_PATTERN,
  COUPON_CODE_RULE,
  normalizeCouponCode,
} from './coupon-code.js';

/** Accepts a route parameter only as a coupon code, in upper case. */
@Injectable()
export class ParseCouponCodePipe implements PipeTransform<string, string> {
  transform(value: string, metadata: ArgumentMetadata): string {
    const code = normalizeCouponCode(value);
    if (!COUPON_CODE_PATTERN.test(code)) {
      throw new BadRequestException({
        message: VALIDATION_ERROR_MESSAGE,
        errors: [
          `${metadata.data ?? 'couponCode'} must be ${COUPON_CODE_RULE}`,
        ],
      });
    }
    return code;
  }
}
