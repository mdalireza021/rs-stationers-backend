import { applyDecorators } from '@nestjs/common';
import { ApiOkResponse, ApiProduces } from '@nestjs/swagger';
import { SkipResponseWrap } from '../../../common/decorators/response.decorators.js';

/** A route that answers with a PDF file, not the JSON envelope. */
export const InvoiceRoute = () =>
  applyDecorators(
    SkipResponseWrap(),
    ApiProduces('application/pdf'),
    ApiOkResponse({
      description: 'The invoice, as `invoice-<order number>.pdf`.',
      content: {
        'application/pdf': { schema: { type: 'string', format: 'binary' } },
      },
    }),
  );
