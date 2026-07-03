import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OrderStatus } from '@prisma/client';
import { OrdersService } from './orders.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * These specs exercise the ordering business rules with an in-memory Prisma
 * transaction double, so they run without a database.
 */
describe('OrdersService.create', () => {
  let service: OrdersService;
  let tx: {
    product: { findMany: jest.Mock; update: jest.Mock };
    order: { create: jest.Mock };
  };

  const buildProduct = (over: Partial<Record<string, unknown>> = {}) => ({
    id: 'p1',
    name: 'Coffee',
    sku: 'COF-1',
    priceCents: 1000,
    stock: 10,
    isActive: true,
    ...over,
  });

  beforeEach(async () => {
    tx = {
      product: {
        findMany: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      order: {
        create: jest
          .fn()
          .mockImplementation(({ data }) => ({ id: 'o1', ...data })),
      },
    };

    const prismaMock = {
      // Callback transaction form: run the callback against the tx double.
      $transaction: jest.fn().mockImplementation((cb: any) => cb(tx)),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = moduleRef.get(OrdersService);
  });

  it('computes the total, decrements stock and creates the order', async () => {
    tx.product.findMany.mockResolvedValue([
      buildProduct({ id: 'p1', priceCents: 1000, stock: 10 }),
    ]);

    const order = await service.create('u1', {
      items: [{ productId: 'p1', quantity: 3 }],
    });

    expect(order.totalCents).toBe(3000);
    expect(order.status).toBe(OrderStatus.PENDING);
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { stock: { decrement: 3 } },
    });
  });

  it('merges duplicate lines before checking stock', async () => {
    tx.product.findMany.mockResolvedValue([
      buildProduct({ id: 'p1', priceCents: 500, stock: 4 }),
    ]);

    await expect(
      service.create('u1', {
        items: [
          { productId: 'p1', quantity: 3 },
          { productId: 'p1', quantity: 3 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException); // 6 > 4 in stock
  });

  it('rejects when stock is insufficient', async () => {
    tx.product.findMany.mockResolvedValue([buildProduct({ stock: 1 })]);

    await expect(
      service.create('u1', { items: [{ productId: 'p1', quantity: 5 }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('rejects inactive products', async () => {
    tx.product.findMany.mockResolvedValue([buildProduct({ isActive: false })]);

    await expect(
      service.create('u1', { items: [{ productId: 'p1', quantity: 1 }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unknown products', async () => {
    tx.product.findMany.mockResolvedValue([]); // nothing found

    await expect(
      service.create('u1', { items: [{ productId: 'missing', quantity: 1 }] }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
