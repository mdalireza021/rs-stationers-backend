import { Injectable, Logger } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import { redactCredentials } from '../../common/utils/redact.util.js';

/**
 * Work started by a request that need not finish before its response, such
 * as sending emails: the customer does not wait for it, and its failure does
 * not fail the request.
 */
export abstract class BackgroundWork {
  /**
   * Starts `work` without waiting for it. A failure is logged under `name`,
   * never thrown.
   */
  abstract run(name: string, work: () => Promise<unknown>): void;
}

/**
 * Runs the work alongside the request. On Vercel, `waitUntil` keeps the
 * function running after the response until the work settles, within the
 * function's time limit. Elsewhere `waitUntil` does nothing and the process,
 * which keeps running, finishes the work.
 */
@Injectable()
export class DetachedBackgroundWork extends BackgroundWork {
  private readonly logger = new Logger(BackgroundWork.name);

  run(name: string, work: () => Promise<unknown>): void {
    const settled = Promise.resolve()
      .then(work)
      .then(
        () => undefined,
        (error: unknown) => {
          const reason = error instanceof Error ? error.message : String(error);
          this.logger.error(`${name} failed: ${redactCredentials(reason)}`);
        },
      );
    waitUntil(settled);
  }
}
