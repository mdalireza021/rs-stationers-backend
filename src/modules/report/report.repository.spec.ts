import { ServiceUnavailableException } from '@nestjs/common';
import { mongo } from 'mongoose';
import { OrderStatus, ShippingStatus } from '../order/order-status.js';
import { PaymentStatus } from '../payment/payment-status.js';
import {
  isTimeLimitError,
  orderReportFilter,
  ReportRepository,
} from './report.repository.js';

describe('orderReportFilter', () => {
  it('leaves cancelled orders out unless a status is asked for', () => {
    expect(orderReportFilter({})).toEqual({
      orderStatus: { $ne: OrderStatus.Cancelled },
    });
    expect(orderReportFilter({ orderStatus: OrderStatus.Cancelled })).toEqual({
      orderStatus: OrderStatus.Cancelled,
    });
  });

  it('adds the statuses and either end of the range', () => {
    const from = new Date('2026-12-01T00:00:00+06:00');

    expect(
      orderReportFilter({
        createdFrom: from,
        paymentStatus: PaymentStatus.Paid,
        shippingStatus: ShippingStatus.Delivered,
      }),
    ).toEqual({
      orderStatus: { $ne: OrderStatus.Cancelled },
      paymentStatus: PaymentStatus.Paid,
      shippingStatus: ShippingStatus.Delivered,
      createdAt: { $gte: from },
    });
  });
});

describe('ReportRepository time limit', () => {
  const timeLimit = new mongo.MongoServerError({
    message: 'operation exceeded time limit',
    code: 50,
    codeName: 'MaxTimeMSExpired',
  });

  it('knows MongoDB stopping a query for its time limit', () => {
    expect(isTimeLimitError(timeLimit)).toBe(true);
    expect(
      isTimeLimitError(
        new mongo.MongoServerError({ message: 'x', code: 11000 }),
      ),
    ).toBe(false);
    expect(isTimeLimitError(new Error('x'))).toBe(false);
  });

  it('answers 503 when a report runs out of time', async () => {
    const failing = {
      countDocuments: () => ({
        maxTimeMS: () => ({ exec: () => Promise.reject(timeLimit) }),
      }),
    };
    const repository = new ReportRepository(
      {} as never,
      failing as never,
      {} as never,
    );

    await expect(
      repository.countCustomersSince(new Date()),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
