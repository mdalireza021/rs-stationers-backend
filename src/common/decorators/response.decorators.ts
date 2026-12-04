import { SetMetadata } from '@nestjs/common';

export const RESPONSE_MESSAGE_KEY = 'response:message';
export const SKIP_RESPONSE_WRAP_KEY = 'response:skip-wrap';

/** Sets the `message` of the success envelope for a route or controller. */
export const ResponseMessage = (message: string) =>
  SetMetadata(RESPONSE_MESSAGE_KEY, message);

/**
 * Returns the handler result as-is, without the success envelope. Use for
 * streams, file downloads, redirects or third-party callbacks (e.g. payment
 * webhooks) that expect a specific body.
 */
export const SkipResponseWrap = () => SetMetadata(SKIP_RESPONSE_WRAP_KEY, true);
