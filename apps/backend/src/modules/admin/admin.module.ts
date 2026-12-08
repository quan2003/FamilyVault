import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  HealthcareCategory,
  HealthcarePartnerStatus,
  SecurityAlertStatus,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { AuthModule } from '../auth/auth.module';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BlockchainModule } from '../blockchain/blockchain.module';
import { BlockchainService } from '../blockchain/blockchain.service';
import { ReconciliationWorkerService } from '../blockchain/reconciliation.worker';
import { PrismaService } from '../prisma/prisma.module';

@Injectable()
export class SystemAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{ user?: JwtUserPayload }>();
    if (!req.user || req.user.systemRole !== 'SYSTEM_ADMIN') {
      throw new ForbiddenException({
        code: 'SYSTEM_ADMIN_REQUIRED',
        message: 'Chỉ tài khoản System Admin mới có quyền truy cập cổng quản trị.',
      });
    }
    return true;
  }
}

export class CreatePartnerDto {
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  code!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(140)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;
}

export class UpdatePartnerDto {
  @IsOptional()
  @IsString()
  @MaxLength(140)
  name?: string;

  @IsOptional()
  @IsEnum(HealthcarePartnerStatus)
  status?: HealthcarePartnerStatus;

  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;
}

export class CreateProductDto {
  @IsUUID()
  partnerId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(50)
  sku!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  description!: string;

  @IsEnum(HealthcareCategory)
  category!: HealthcareCategory;

  @IsNumberString()
  priceVnd!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  stockQty!: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  elderFriendlyNote?: string;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsNumberString()
  priceVnd?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  stockQty?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  elderFriendlyNote?: string;
}

export class UpdateSecurityAlertDto {
  @IsEnum(SecurityAlertStatus)
  status!: SecurityAlertStatus;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly blockchainService: BlockchainService,
    @Optional() private readonly reconciliationWorker?: ReconciliationWorkerService,
  ) {}

  async getOverview() {
    const [
      userCount,
      vaultCount,
      orderCount,
      productCount,
      openAlertCount,
      pendingReconcileCount,
      confirmedChainCount,
      deployments,
      ordersAgg,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.familyVault.count(),
      this.prisma.marketplaceOrder.count(),
      this.prisma.healthcareProduct.count({ where: { isActive: true } }),
      this.prisma.securityAlert.count({ where: { status: 'OPEN' } }),
      this.prisma.blockchainRecord.count({
        where: { syncStatus: { in: ['PENDING_CONFIRMATION', 'RECONCILIATION_REQUIRED', 'FAILED'] } },
      }),
      this.prisma.blockchainRecord.count({ where: { syncStatus: 'CONFIRMED' } }),
      this.prisma.contractDeployment.findMany({ orderBy: { deployedAt: 'desc' }, take: 5 }),
      this.prisma.marketplaceOrder.aggregate({ _sum: { totalAmountVnd: true } }),
    ]);

    return {
      metrics: {
        totalUsers: userCount,
        totalVaults: vaultCount,
        totalMarketplaceOrders: orderCount,
        totalMarketplaceVolumeVnd: (ordersAgg._sum.totalAmountVnd ?? 0n).toString(),
        activeProducts: productCount,
        openSecurityAlerts: openAlertCount,
        pendingReconciliations: pendingReconcileCount,
        confirmedOnChainRecords: confirmedChainCount,
      },
      deployments,
      workerStats: this.reconciliationWorker?.getWorkerStats() ?? null,
      readOnlyFinancialBoundary: true,
    };
  }

  async listVaultsReadOnly(limit = 30) {
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const vaults = await this.prisma.familyVault.findMany({
      take: safeLimit,
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { members: true, spendRequests: true, marketplaceOrders: true } },
        subFunds: { select: { category: true, balanceVnd: true, lockedPendingVnd: true } },
      },
    });

    return vaults.map((v) => {
      const totalVnd = v.subFunds.reduce((acc, s) => acc + s.balanceVnd, 0n);
      const lockedVnd = v.subFunds.reduce((acc, s) => acc + s.lockedPendingVnd, 0n);
      return {
        id: v.id,
        name: v.name,
        backingType: v.backingType,
        contractVersion: v.contractVersion,
        status: v.status,
        stellarVaultPublicKey: v.stellarVaultPublicKey,
        sorobanContractId: v.sorobanContractId,
        memberCount: v._count.members,
        spendRequestCount: v._count.spendRequests,
        marketplaceOrderCount: v._count.marketplaceOrders,
        totalBalanceVnd: totalVnd.toString(),
        lockedPendingVnd: lockedVnd.toString(),
        createdAt: v.createdAt,
      };
    });
  }

  async listPartners() {
    return this.prisma.healthcarePartner.findMany({
      include: { _count: { select: { products: true, orders: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPartner(adminId: string, dto: CreatePartnerDto) {
    const partner = await this.prisma.healthcarePartner.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        city: dto.city?.trim() || 'TP. Hồ Chí Minh',
        isVerified: dto.isVerified ?? true,
        status: 'ACTIVE',
      },
    });
    await this.auditService.log({
      actorUserId: adminId,
      action: 'ADMIN_PARTNER_CREATED',
      entityType: 'HEALTHCARE_PARTNER',
      entityId: partner.id,
      afterState: { code: partner.code, name: partner.name },
    });
    return partner;
  }

  async updatePartner(adminId: string, partnerId: string, dto: UpdatePartnerDto) {
    const existing = await this.prisma.healthcarePartner.findUnique({ where: { id: partnerId } });
    if (!existing) throw new NotFoundException({ code: 'PARTNER_NOT_FOUND', message: 'Không tìm thấy đối tác.' });

    const updated = await this.prisma.healthcarePartner.update({
      where: { id: partnerId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.isVerified !== undefined ? { isVerified: dto.isVerified } : {}),
      },
    });
    await this.auditService.log({
      actorUserId: adminId,
      action: 'ADMIN_PARTNER_UPDATED',
      entityType: 'HEALTHCARE_PARTNER',
      entityId: partnerId,
      beforeState: { status: existing.status, isVerified: existing.isVerified },
      afterState: { status: updated.status, isVerified: updated.isVerified },
    });
    return updated;
  }

  async listProducts() {
    const rows = await this.prisma.healthcareProduct.findMany({
      include: { partner: { select: { id: true, code: true, name: true } } },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((p) => ({
      ...p,
      priceVnd: p.priceVnd.toString(),
    }));
  }

  async createProduct(adminId: string, dto: CreateProductDto) {
    const priceVnd = BigInt(dto.priceVnd);
    if (priceVnd <= 0n) {
      throw new BadRequestException({ code: 'INVALID_PRICE', message: 'Giá sản phẩm phải lớn hơn 0 VND.' });
    }
    const partner = await this.prisma.healthcarePartner.findUnique({ where: { id: dto.partnerId } });
    if (!partner) {
      throw new NotFoundException({ code: 'PARTNER_NOT_FOUND', message: 'Không tìm thấy đối tác y tế.' });
    }

    const created = await this.prisma.healthcareProduct.create({
      data: {
        partnerId: dto.partnerId,
        sku: dto.sku.trim().toUpperCase(),
        name: dto.name.trim(),
        description: dto.description.trim(),
        category: dto.category,
        priceVnd,
        stockQty: dto.stockQty,
        elderFriendlyNote: dto.elderFriendlyNote?.trim() ?? null,
        isActive: true,
      },
    });

    await this.auditService.log({
      actorUserId: adminId,
      action: 'ADMIN_PRODUCT_CREATED',
      entityType: 'HEALTHCARE_PRODUCT',
      entityId: created.id,
      afterState: { sku: created.sku, priceVnd: priceVnd.toString(), stockQty: created.stockQty },
    });

    return { ...created, priceVnd: created.priceVnd.toString() };
  }

  async updateProduct(adminId: string, productId: string, dto: UpdateProductDto) {
    const existing = await this.prisma.healthcareProduct.findUnique({ where: { id: productId } });
    if (!existing) throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Không tìm thấy sản phẩm.' });

    const nextPrice = dto.priceVnd !== undefined ? BigInt(dto.priceVnd) : undefined;
    if (nextPrice !== undefined && nextPrice <= 0n) {
      throw new BadRequestException({ code: 'INVALID_PRICE', message: 'Giá sản phẩm phải > 0.' });
    }

    const updated = await this.prisma.healthcareProduct.update({
      where: { id: productId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(nextPrice !== undefined ? { priceVnd: nextPrice } : {}),
        ...(dto.stockQty !== undefined ? { stockQty: dto.stockQty } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.elderFriendlyNote !== undefined
          ? { elderFriendlyNote: dto.elderFriendlyNote.trim() }
          : {}),
      },
    });

    await this.auditService.log({
      actorUserId: adminId,
      action: 'ADMIN_PRODUCT_UPDATED',
      entityType: 'HEALTHCARE_PRODUCT',
      entityId: productId,
      beforeState: {
        priceVnd: existing.priceVnd.toString(),
        stockQty: existing.stockQty,
        isActive: existing.isActive,
      },
      afterState: {
        priceVnd: updated.priceVnd.toString(),
        stockQty: updated.stockQty,
        isActive: updated.isActive,
      },
    });

    return { ...updated, priceVnd: updated.priceVnd.toString() };
  }

  async listGlobalAuditLogs(limit = 50, actionFilter?: string) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    return this.prisma.auditLog.findMany({
      where: actionFilter?.trim() ? { action: { contains: actionFilter.trim(), mode: 'insensitive' } } : undefined,
      take: safeLimit,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getReconciliationMonitor(limit = 40) {
    const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
    const [records, deployments] = await Promise.all([
      this.prisma.blockchainRecord.findMany({
        take: safeLimit,
        orderBy: { updatedAt: 'desc' },
        include: { vault: { select: { id: true, name: true, contractVersion: true } } },
      }),
      this.prisma.contractDeployment.findMany({ orderBy: { deployedAt: 'desc' } }),
    ]);

    return {
      deployments,
      records: records.map((r) => ({
        id: r.id,
        vaultId: r.vaultId,
        vaultName: r.vault.name,
        contractVersion: r.vault.contractVersion,
        referenceType: r.referenceType,
        operationName: r.operationName,
        syncStatus: r.syncStatus,
        txHash: r.txHash,
        explorerUrl: this.blockchainService.getExplorerTxUrl(r.txHash),
        retryCount: r.retryCount,
        lastError: r.lastError,
        updatedAt: r.updatedAt,
      })),
    };
  }

  async listSecurityAlerts(status?: SecurityAlertStatus) {
    return this.prisma.securityAlert.findMany({
      where: status ? { status } : undefined,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 80,
    });
  }

  async updateSecurityAlert(adminId: string, alertId: string, dto: UpdateSecurityAlertDto) {
    const existing = await this.prisma.securityAlert.findUnique({ where: { id: alertId } });
    if (!existing) {
      throw new NotFoundException({ code: 'ALERT_NOT_FOUND', message: 'Không tìm thấy cảnh báo bảo mật.' });
    }
    const updated = await this.prisma.securityAlert.update({
      where: { id: alertId },
      data: {
        status: dto.status,
        resolvedByUserId: dto.status === 'OPEN' ? null : adminId,
        resolvedAt: dto.status === 'OPEN' ? null : new Date(),
      },
    });
    await this.auditService.log({
      actorUserId: adminId,
      action: 'ADMIN_SECURITY_ALERT_UPDATED',
      entityType: 'SECURITY_ALERT',
      entityId: alertId,
      beforeState: { status: existing.status },
      afterState: { status: updated.status },
    });
    return updated;
  }
}

@ApiTags('Web Administration (SCR-35)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SystemAdminGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('overview')
  @ApiOperation({ summary: 'System Admin overview metrics (read-only financial telemetry)' })
  getOverview() {
    return this.adminService.getOverview();
  }

  @Get('vaults')
  @ApiQuery({ name: 'limit', required: false })
  @ApiOperation({ summary: 'Read-only monitoring list of all family vaults (no financial mutation)' })
  listVaults(@Query('limit') limit?: string) {
    return this.adminService.listVaultsReadOnly(Number(limit));
  }

  @Get('partners')
  @ApiOperation({ summary: 'List healthcare partners for Admin catalog' })
  listPartners() {
    return this.adminService.listPartners();
  }

  @Post('partners')
  @ApiOperation({ summary: 'Create simulated healthcare partner' })
  createPartner(@CurrentUser() user: JwtUserPayload, @Body() dto: CreatePartnerDto) {
    return this.adminService.createPartner(user.sub, dto);
  }

  @Patch('partners/:partnerId')
  @ApiOperation({ summary: 'Update healthcare partner verification or status' })
  updatePartner(
    @CurrentUser() user: JwtUserPayload,
    @Param('partnerId', ParseUUIDPipe) partnerId: string,
    @Body() dto: UpdatePartnerDto,
  ) {
    return this.adminService.updatePartner(user.sub, partnerId, dto);
  }

  @Get('products')
  @ApiOperation({ summary: 'List all healthcare marketplace products' })
  listProducts() {
    return this.adminService.listProducts();
  }

  @Post('products')
  @ApiOperation({ summary: 'Create healthcare product in Marketplace catalog' })
  createProduct(@CurrentUser() user: JwtUserPayload, @Body() dto: CreateProductDto) {
    return this.adminService.createProduct(user.sub, dto);
  }

  @Patch('products/:productId')
  @ApiOperation({ summary: 'Update healthcare product price, stock, or active flag' })
  updateProduct(
    @CurrentUser() user: JwtUserPayload,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.adminService.updateProduct(user.sub, productId, dto);
  }

  @Get('audit-logs')
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'action', required: false })
  @ApiOperation({ summary: 'Global immutable audit log monitor' })
  listAuditLogs(@Query('limit') limit?: string, @Query('action') action?: string) {
    return this.adminService.listGlobalAuditLogs(Number(limit), action);
  }

  @Get('reconciliation')
  @ApiQuery({ name: 'limit', required: false })
  @ApiOperation({ summary: 'Global Stellar/Soroban reconciliation monitor (read-only)' })
  getReconciliation(@Query('limit') limit?: string) {
    return this.adminService.getReconciliationMonitor(Number(limit));
  }

  @Get('security-alerts')
  @ApiQuery({ name: 'status', required: false, enum: SecurityAlertStatus })
  @ApiOperation({ summary: 'List security monitoring alerts (token reuse, recovery brute-force)' })
  listSecurityAlerts(@Query('status') status?: SecurityAlertStatus) {
    return this.adminService.listSecurityAlerts(status);
  }

  @Patch('security-alerts/:alertId')
  @ApiOperation({ summary: 'Acknowledge or resolve security alert' })
  updateSecurityAlert(
    @CurrentUser() user: JwtUserPayload,
    @Param('alertId', ParseUUIDPipe) alertId: string,
    @Body() dto: UpdateSecurityAlertDto,
  ) {
    return this.adminService.updateSecurityAlert(user.sub, alertId, dto);
  }
}

@Module({
  imports: [AuthModule, BlockchainModule],
  controllers: [AdminController],
  providers: [AdminService, SystemAdminGuard],
  exports: [AdminService],
})
export class AdminModule {}
