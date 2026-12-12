import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Module,
  NotFoundException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { HealthcareCategory, MarketplaceOrderStatus, SpendType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import * as crypto from 'crypto';
import { AuditService } from '../audit/audit.service';
import { AuthModule } from '../auth/auth.module';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BlockchainModule } from '../blockchain/blockchain.module';
import { BlockchainService } from '../blockchain/blockchain.service';
import { PrismaService } from '../prisma/prisma.module';
import { SpendModule } from '../spend/spend.module';
import { SpendService } from '../spend/spend.service';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';

export class UpsertCartItemDto {
  @IsUUID()
  productId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  quantity!: number;
}

export class CheckoutMarketplaceDto {
  @IsOptional()
  @IsUUID()
  subFundId?: string;

  @IsString()
  @MinLength(5)
  @MaxLength(255)
  shippingAddress!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  recipientPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}

export class AdvanceOrderStatusDto {
  @IsEnum(['SHIPPING', 'DELIVERED'])
  nextStatus!: 'SHIPPING' | 'DELIVERED';
}

@Injectable()
export class MarketplaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spendService: SpendService,
    private readonly auditService: AuditService,
    private readonly blockchainService: BlockchainService,
  ) {}

  async listPartners() {
    return this.prisma.healthcarePartner.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
    });
  }

  async listProducts(category?: HealthcareCategory, search?: string) {
    const q = search?.trim();
    const rows = await this.prisma.healthcareProduct.findMany({
      where: {
        isActive: true,
        partner: { status: 'ACTIVE' },
        ...(category ? { category } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { description: { contains: q, mode: 'insensitive' } },
                { sku: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        partner: { select: { id: true, code: true, name: true, city: true, isVerified: true } },
      },
      orderBy: [{ category: 'asc' }, { priceVnd: 'asc' }],
    });

    return rows.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      description: p.description,
      category: p.category,
      priceVnd: p.priceVnd.toString(),
      stockQty: p.stockQty,
      elderFriendlyNote: p.elderFriendlyNote,
      partner: p.partner,
    }));
  }

  async getCart(vaultId: string, userId: string) {
    const [items, healthcareSubFund] = await Promise.all([
      this.prisma.cartItem.findMany({
        where: { vaultId, userId },
        include: {
          product: {
            include: {
              partner: { select: { id: true, name: true, status: true } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.subFund.findUnique({
        where: { vaultId_category: { vaultId, category: 'HEALTHCARE' } },
      }),
    ]);

    let totalVnd = 0n;
    const mapped = items.map((item) => {
      const subtotal = item.product.priceVnd * BigInt(item.quantity);
      totalVnd += subtotal;
      return {
        id: item.id,
        productId: item.productId,
        quantity: item.quantity,
        unitPriceVnd: item.product.priceVnd.toString(),
        subtotalVnd: subtotal.toString(),
        productName: item.product.name,
        sku: item.product.sku,
        category: item.product.category,
        stockQty: item.product.stockQty,
        partnerName: item.product.partner.name,
      };
    });

    const availableVnd = healthcareSubFund
      ? healthcareSubFund.balanceVnd - healthcareSubFund.lockedPendingVnd
      : 0n;

    return {
      items: mapped,
      totalVnd: totalVnd.toString(),
      itemCount: items.reduce((acc, i) => acc + i.quantity, 0),
      healthcareSubFund: healthcareSubFund
        ? {
            id: healthcareSubFund.id,
            name: healthcareSubFund.name,
            isActive: healthcareSubFund.isActive,
            availableVnd: availableVnd.toString(),
          }
        : null,
    };
  }

  async upsertCartItem(vaultId: string, userId: string, dto: UpsertCartItemDto) {
    const product = await this.prisma.healthcareProduct.findUnique({
      where: { id: dto.productId },
      include: { partner: true },
    });
    if (!product || !product.isActive || product.partner.status !== 'ACTIVE') {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_AVAILABLE',
        message: 'Sản phẩm chăm sóc sức khỏe hiện không khả dụng.',
      });
    }
    if (product.stockQty < dto.quantity) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_STOCK',
        message: `Tồn kho sản phẩm chỉ còn ${product.stockQty} đơn vị.`,
      });
    }

    await this.prisma.cartItem.upsert({
      where: {
        vaultId_userId_productId: { vaultId, userId, productId: dto.productId },
      },
      update: { quantity: dto.quantity },
      create: { vaultId, userId, productId: dto.productId, quantity: dto.quantity },
    });

    return this.getCart(vaultId, userId);
  }

  async removeCartItem(vaultId: string, userId: string, productId: string) {
    await this.prisma.cartItem.deleteMany({
      where: { vaultId, userId, productId },
    });
    return this.getCart(vaultId, userId);
  }

  async createPurchaseRequest(
    vaultId: string,
    userId: string,
    dto: CheckoutMarketplaceDto,
    idempotencyKey: string | undefined,
    reauthToken?: string,
  ) {
    if (!idempotencyKey || !/^[0-9a-f-]{36}$/i.test(idempotencyKey)) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Thiếu header Idempotency-Key (UUID v4) hợp lệ cho đơn hàng Marketplace.',
      });
    }

    // Idempotency replay shortcut if SpendRequest + MarketplaceOrder already exist
    const existingSpend = await this.prisma.spendRequest.findUnique({
      where: { idempotencyKey },
      include: { marketplaceOrder: true },
    });
    if (existingSpend?.marketplaceOrder) {
      if (existingSpend.vaultId !== vaultId || existingSpend.requesterUserId !== userId) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          message: 'Idempotency-Key đã được dùng cho đơn hàng khác.',
        });
      }
      return this.formatOrderDetail(existingSpend.marketplaceOrder.id);
    }

    const member = await this.prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId } },
    });
    if (!member || member.status !== 'ACTIVE' || (!member.canRequestSpend && !member.canContribute)) {
      throw new ForbiddenException({
        code: 'CAN_REQUEST_SPEND_REQUIRED',
        message: 'Chỉ thành viên được cấp quyền yêu cầu chi tiêu mới được đặt mua sản phẩm y tế.',
      });
    }

    const cartItems = await this.prisma.cartItem.findMany({
      where: { vaultId, userId },
      include: {
        product: { include: { partner: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (cartItems.length === 0) {
      throw new BadRequestException({
        code: 'CART_EMPTY',
        message: 'Giỏ hàng chăm sóc sức khỏe đang trống.',
      });
    }

    let totalAmountVnd = 0n;
    const snapshotItems: Array<{
      productId: string;
      sku: string;
      name: string;
      quantity: number;
      unitPriceVnd: string;
      subtotalVnd: string;
    }> = [];

    for (const ci of cartItems) {
      if (!ci.product.isActive || ci.product.partner.status !== 'ACTIVE') {
        throw new BadRequestException({
          code: 'PRODUCT_INACTIVE',
          message: `Sản phẩm "${ci.product.name}" đã ngừng cung cấp.`,
        });
      }
      if (ci.product.stockQty < ci.quantity) {
        throw new BadRequestException({
          code: 'INSUFFICIENT_STOCK',
          message: `Sản phẩm "${ci.product.name}" không đủ tồn kho (còn ${ci.product.stockQty}).`,
        });
      }
      const subtotal = ci.product.priceVnd * BigInt(ci.quantity);
      totalAmountVnd += subtotal;
      snapshotItems.push({
        productId: ci.productId,
        sku: ci.product.sku,
        name: ci.product.name,
        quantity: ci.quantity,
        unitPriceVnd: ci.product.priceVnd.toString(),
        subtotalVnd: subtotal.toString(),
      });
    }

    const targetSubFund = dto.subFundId
      ? await this.prisma.subFund.findUnique({ where: { id: dto.subFundId } })
      : await this.prisma.subFund.findUnique({
          where: { vaultId_category: { vaultId, category: 'HEALTHCARE' } },
        });
    if (!targetSubFund || targetSubFund.vaultId !== vaultId || !targetSubFund.isActive) {
      throw new BadRequestException({
        code: 'SUB_FUND_UNAVAILABLE',
        message: 'Quỹ Chăm sóc sức khỏe (hoặc quỹ đã chọn) hiện không khả dụng.',
      });
    }

    const primaryPartner = cartItems[0].product.partner;
    const itemSummary = snapshotItems.map((i) => `${i.name} x${i.quantity}`).join(', ');
    const purpose = `Đơn y tế: ${itemSummary}`.slice(0, 140);

    // Delegate financial rules, 4-tier approval, reservation, and Soroban settlement to SpendService
    const spendRes = await this.spendService.createSpendRequest(
      userId,
      vaultId,
      idempotencyKey,
      {
        subFundId: targetSubFund.id,
        amountVnd: totalAmountVnd.toString(),
        purpose,
        description: dto.note?.trim()
          ? `Giao tới: ${dto.shippingAddress.trim()} | Ghi chú: ${dto.note.trim()}`
          : `Giao tới: ${dto.shippingAddress.trim()}`,
        spendType: SpendType.MERCHANT_PAYMENT,
        recipientInfo: `${primaryPartner.name} (${primaryPartner.city})`,
        recipientStellarAddress: primaryPartner.stellarDestinationAddress ?? undefined,
        isEmergency: false,
      },
      reauthToken,
    );

    const spendId = spendRes.id as string;
    const spendExecStatus = spendRes.executionStatus as string;
    const spendStatus = spendRes.status as string;

    const initialOrderStatus: MarketplaceOrderStatus =
      spendExecStatus === 'CONFIRMED'
        ? 'PAID_FVND_TESTNET'
        : spendStatus === 'REJECTED' || spendStatus === 'BLOCKED' || spendStatus === 'FAILED'
          ? 'FAILED'
          : 'PENDING_APPROVAL';

    const orderCode = `FVHC-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const createdOrder = await this.prisma.$transaction(async (tx) => {
      for (const ci of cartItems) {
        const dec = await tx.healthcareProduct.updateMany({
          where: { id: ci.productId, stockQty: { gte: ci.quantity } },
          data: { stockQty: { decrement: ci.quantity } },
        });
        if (dec.count !== 1) {
          throw new ConflictException({
            code: 'STOCK_RACE_CONFLICT',
            message: `Tồn kho sản phẩm "${ci.product.name}" vừa thay đổi, vui lòng thử lại.`,
          });
        }
      }

      const order = await tx.marketplaceOrder.create({
        data: {
          orderCode,
          vaultId,
          subFundId: targetSubFund.id,
          requesterUserId: userId,
          partnerId: primaryPartner.id,
          spendRequestId: spendId,
          totalAmountVnd,
          shippingAddress: dto.shippingAddress.trim(),
          recipientPhone: dto.recipientPhone?.trim() || null,
          note: dto.note?.trim() || null,
          status: initialOrderStatus,
          itemsSnapshotJson: snapshotItems,
          stellarTxHash: (spendRes.stellarTxHash as string | null | undefined) ?? null,
        },
      });

      await tx.cartItem.deleteMany({ where: { vaultId, userId } });

      await this.auditService.log(
        {
          vaultId,
          actorUserId: userId,
          action: 'MARKETPLACE_PURCHASE_REQUEST_CREATED',
          entityType: 'MARKETPLACE_ORDER',
          entityId: order.id,
          txHash: order.stellarTxHash ?? undefined,
          afterState: {
            orderCode: order.orderCode,
            spendRequestId: spendId,
            totalAmountVnd: totalAmountVnd.toString(),
            status: order.status,
          },
        },
        tx,
      );

      return order;
    });

    return this.formatOrderDetail(createdOrder.id);
  }

  async listOrders(vaultId: string) {
    const orders = await this.prisma.marketplaceOrder.findMany({
      where: { vaultId },
      include: {
        partner: { select: { id: true, name: true, city: true } },
        subFund: { select: { id: true, name: true, category: true } },
        requester: { select: { id: true, fullName: true } },
        spendRequest: {
          select: {
            id: true,
            status: true,
            executionStatus: true,
            approvalTier: true,
            requiredApprovals: true,
            requiresContributorApproval: true,
            stellarTxHash: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return orders.map((o) => ({
      id: o.id,
      orderCode: o.orderCode,
      vaultId: o.vaultId,
      status: o.status,
      totalAmountVnd: o.totalAmountVnd.toString(),
      shippingAddress: o.shippingAddress,
      recipientPhone: o.recipientPhone,
      note: o.note,
      partner: o.partner,
      subFund: o.subFund,
      requester: o.requester,
      items: o.itemsSnapshotJson,
      spendRequest: o.spendRequest,
      stellarTxHash: o.stellarTxHash ?? o.spendRequest.stellarTxHash,
      explorerUrl: this.blockchainService.getExplorerTxUrl(
        o.stellarTxHash ?? o.spendRequest.stellarTxHash,
      ),
      isSimulatedFulfillment: true,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    }));
  }

  async formatOrderDetail(orderId: string) {
    const o = await this.prisma.marketplaceOrder.findUnique({
      where: { id: orderId },
      include: {
        partner: { select: { id: true, name: true, city: true } },
        subFund: { select: { id: true, name: true, category: true } },
        requester: { select: { id: true, fullName: true } },
        spendRequest: {
          select: {
            id: true,
            status: true,
            executionStatus: true,
            approvalTier: true,
            requiredApprovals: true,
            requiresContributorApproval: true,
            stellarTxHash: true,
          },
        },
      },
    });
    if (!o) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy đơn hàng.' });
    }
    return {
      id: o.id,
      orderCode: o.orderCode,
      vaultId: o.vaultId,
      status: o.status,
      totalAmountVnd: o.totalAmountVnd.toString(),
      shippingAddress: o.shippingAddress,
      recipientPhone: o.recipientPhone,
      note: o.note,
      partner: o.partner,
      subFund: o.subFund,
      requester: o.requester,
      items: o.itemsSnapshotJson,
      spendRequest: o.spendRequest,
      stellarTxHash: o.stellarTxHash ?? o.spendRequest.stellarTxHash,
      explorerUrl: this.blockchainService.getExplorerTxUrl(
        o.stellarTxHash ?? o.spendRequest.stellarTxHash,
      ),
      isSimulatedFulfillment: true,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    };
  }

  async advanceOrderStatus(
    vaultId: string,
    userId: string,
    orderId: string,
    dto: AdvanceOrderStatusDto,
  ) {
    const order = await this.prisma.marketplaceOrder.findUnique({
      where: { id: orderId },
      include: { spendRequest: true },
    });
    if (!order || order.vaultId !== vaultId) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy đơn hàng.' });
    }

    // Strict financial guardrail: fulfillment ONLY advances after FVND settlement on Soroban
    if (order.spendRequest.executionStatus !== 'CONFIRMED') {
      throw new BadRequestException({
        code: 'ORDER_NOT_PAID_ONCHAIN',
        message: 'Đơn hàng chưa được phê duyệt & giải ngân FVND on-chain, không thể giao hàng.',
      });
    }

    if (
      (dto.nextStatus === 'SHIPPING' && order.status !== 'PAID_FVND_TESTNET') ||
      (dto.nextStatus === 'DELIVERED' &&
        order.status !== 'SHIPPING' &&
        order.status !== 'PAID_FVND_TESTNET')
    ) {
      throw new BadRequestException({
        code: 'INVALID_ORDER_TRANSITION',
        message: `Không thể chuyển trạng thái đơn hàng từ ${order.status} sang ${dto.nextStatus}.`,
      });
    }

    await this.prisma.marketplaceOrder.update({
      where: { id: orderId },
      data: { status: dto.nextStatus },
    });
    await this.auditService.log({
      vaultId,
      actorUserId: userId,
      action: 'MARKETPLACE_ORDER_STATUS_UPDATED',
      entityType: 'MARKETPLACE_ORDER',
      entityId: orderId,
      afterState: { from: order.status, to: dto.nextStatus },
    });

    return this.formatOrderDetail(orderId);
  }
}

@ApiTags('Healthcare Marketplace')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class MarketplaceController {
  constructor(private readonly marketplaceService: MarketplaceService) {}

  @Get('marketplace/partners')
  @ApiOperation({ summary: 'List verified simulated healthcare partners (SCR-31)' })
  listPartners() {
    return this.marketplaceService.listPartners();
  }

  @Get('marketplace/products')
  @ApiQuery({ name: 'category', required: false, enum: HealthcareCategory })
  @ApiQuery({ name: 'search', required: false })
  @ApiOperation({ summary: 'List healthcare marketplace catalog products (SCR-31 / API-MKT-01)' })
  listProducts(
    @Query('category') category?: HealthcareCategory,
    @Query('search') search?: string,
  ) {
    return this.marketplaceService.listProducts(category, search);
  }

  @Get('vaults/:vaultId/cart')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({ summary: 'Get active healthcare shopping cart for vault member (SCR-32)' })
  getCart(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
  ) {
    return this.marketplaceService.getCart(vaultId, user.sub);
  }

  @Post('vaults/:vaultId/cart')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({ summary: 'Add or update healthcare product quantity in vault cart (SCR-32)' })
  upsertCart(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Body() dto: UpsertCartItemDto,
  ) {
    return this.marketplaceService.upsertCartItem(vaultId, user.sub, dto);
  }

  @Delete('vaults/:vaultId/cart/:productId')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({ summary: 'Remove product from vault cart (SCR-32)' })
  removeCartItem(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.marketplaceService.removeCartItem(vaultId, user.sub, productId);
  }

  @Post('vaults/:vaultId/purchase-requests')
  @UseGuards(VaultMemberGuard)
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 key' })
  @ApiHeader({ name: 'X-Reauth-Token', required: false, description: 'Required for orders >= largeSpendThresholdVnd' })
  @ApiOperation({
    summary:
      'Checkout cart into SpendRequest (MERCHANT_PAYMENT, 4-tier approval + Soroban FVND settlement)',
  })
  checkout(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Headers('x-reauth-token') reauthToken: string | undefined,
    @Body() dto: CheckoutMarketplaceDto,
  ) {
    return this.marketplaceService.createPurchaseRequest(
      vaultId,
      user.sub,
      dto,
      idempotencyKey,
      reauthToken,
    );
  }

  @Get('vaults/:vaultId/orders')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({ summary: 'List healthcare marketplace orders & approval status for vault (SCR-33)' })
  listOrders(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    return this.marketplaceService.listOrders(vaultId);
  }

  @Post('vaults/:vaultId/orders/:orderId/advance-status')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({ summary: 'Advance paid healthcare order delivery status (SIMULATED logistics)' })
  advanceStatus(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: AdvanceOrderStatusDto,
  ) {
    return this.marketplaceService.advanceOrderStatus(vaultId, user.sub, orderId, dto);
  }
}

@Module({
  imports: [AuthModule, SpendModule, BlockchainModule],
  controllers: [MarketplaceController],
  providers: [MarketplaceService],
  exports: [MarketplaceService],
})
export class MarketplaceModule {}
