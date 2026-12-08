import { Product } from '../../src/modules/catalog/schemas/product.schema.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { pdfText } from '../fixtures/pdf.js';
import { ok, TestApp } from './support/test-app.js';

/** Invoice downloads over HTTP: the file, who gets it, and the errors. */
describe('Order invoices', () => {
  let store: TestApp;

  const download = (path: string, token: string) =>
    store
      .call('get', path, { token })
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
  });

  it('sends the customer and an administrator the PDF', async () => {
    await store
      .model<Product>(Product.name)
      .create(eraser({ stockQuantity: 10 }));
    const admin = await store.admin(9);
    const token = await store.customer(1);
    await store.addToCart(token, 1003, 2).expect(ok);
    const placed = await store.confirm(token, 'order-key-1').expect(ok);
    const { OrderId } = (placed.body as { Data: { OrderId: number } }).Data;

    for (const [path, who] of [
      [`/order/${OrderId}/invoice`, token],
      [`/admin/orders/${OrderId}/invoice`, admin],
    ]) {
      const res = await download(path, who).expect(ok);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="invoice-.+\.pdf"$/,
      );
      expect(pdfText(res.body as Buffer)).toContain('Dust-Free Eraser');
    }

    const other = await store.customer(2);
    const refused = await store
      .call('get', `/order/${OrderId}/invoice`, { token: other })
      .expect(404);
    expect(refused.body).toMatchObject({ Data: null });
    await store
      .call('get', `/admin/orders/${OrderId}/invoice`, { token: other })
      .expect(403);

    await store.call('post', `/order/${OrderId}/cancel`, { token }).expect(ok);
    const cancelled = await store
      .call('get', `/order/${OrderId}/invoice`, { token })
      .expect(400);
    expect(cancelled.body).toMatchObject({
      ErrorList: ['A cancelled order has no invoice'],
    });
  });
});
