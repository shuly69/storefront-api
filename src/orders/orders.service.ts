import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Order, OrderStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult, paginate } from '../common/dto/paginated-result';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateOrderDto } from './dto/create-order.dto';

const orderInclude = {
  items: {
    include: { product: { select: { id: true, name: true, sku: true } } },
  },
} satisfies Prisma.OrderInclude;

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Place an order. Runs in a single transaction so stock validation, the order
   * write and the stock decrement either all succeed or all roll back.
   */
  async create(userId: string, dto: CreateOrderDto): Promise<Order> {
    // Collapse duplicate product lines so a product can't dodge the stock check.
    const quantityByProduct = new Map<string, number>();
    for (const item of dto.items) {
      quantityByProduct.set(
        item.productId,
        (quantityByProduct.get(item.productId) ?? 0) + item.quantity,
      );
    }
    const productIds = [...quantityByProduct.keys()];

    return this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
      });

      if (products.length !== productIds.length) {
        throw new NotFoundException('One or more products do not exist');
      }

      let totalCents = 0;
      const itemData: Prisma.OrderItemCreateManyOrderInput[] = [];

      for (const product of products) {
        const quantity = quantityByProduct.get(product.id)!;

        if (!product.isActive) {
          throw new BadRequestException(
            `Product "${product.name}" is not available for purchase`,
          );
        }
        if (product.stock < quantity) {
          throw new BadRequestException(
            `Insufficient stock for "${product.name}": requested ${quantity}, available ${product.stock}`,
          );
        }

        totalCents += product.priceCents * quantity;
        itemData.push({
          productId: product.id,
          quantity,
          unitPriceCents: product.priceCents,
        });

        await tx.product.update({
          where: { id: product.id },
          data: { stock: { decrement: quantity } },
        });
      }

      return tx.order.create({
        data: {
          userId,
          totalCents,
          status: OrderStatus.PENDING,
          items: { createMany: { data: itemData } },
        },
        include: orderInclude,
      });
    });
  }

  async findAllForUser(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<Order>> {
    return this.list({ userId }, query);
  }

  async findAll(query: PaginationQueryDto): Promise<PaginatedResult<Order>> {
    return this.list({}, query);
  }

  private async list(
    where: Prisma.OrderWhereInput,
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<Order>> {
    const [data, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: orderInclude,
        skip: query.skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.order.count({ where }),
    ]);
    return paginate(data, total, query.page, query.limit);
  }

  /** Fetch a single order, enforcing that customers can only read their own. */
  async findOne(
    id: string,
    requester: { id: string; role: string },
  ): Promise<Order> {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: orderInclude,
    });
    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }
    if (requester.role !== Role.ADMIN && order.userId !== requester.id) {
      throw new ForbiddenException('You can only access your own orders');
    }
    return order;
  }

  /**
   * Admin status update. Cancelling an order that hasn't shipped returns its
   * stock to inventory (also transactional).
   */
  async updateStatus(id: string, status: OrderStatus): Promise<Order> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!order) {
        throw new NotFoundException(`Order ${id} not found`);
      }

      const cancelling =
        status === OrderStatus.CANCELLED &&
        order.status !== OrderStatus.CANCELLED;

      if (cancelling) {
        if (order.status === OrderStatus.SHIPPED) {
          throw new BadRequestException('A shipped order cannot be cancelled');
        }
        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }

      return tx.order.update({
        where: { id },
        data: { status },
        include: orderInclude,
      });
    });
  }
}
