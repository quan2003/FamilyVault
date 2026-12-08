import { ExecutionContext, ForbiddenException, BadRequestException } from '@nestjs/common';
import { SystemAdminGuard, AdminService } from '../admin/admin.module';
import { MarketplaceService } from './marketplace.module';

function mockExecCtx(systemRole?: string): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user: systemRole ? { sub: 'u1', systemRole } : undefined }),
    }),
  } as unknown as ExecutionContext;
}

describe('Phase 6–7 Marketplace & SystemAdmin Guardrails', () => {
  it('blocks non-SYSTEM_ADMIN users from accessing Web Admin endpoints', () => {
    const guard = new SystemAdminGuard();
    expect(() => guard.canActivate(mockExecCtx('MEMBER'))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(mockExecCtx(undefined))).toThrow(ForbiddenException);
    expect(guard.canActivate(mockExecCtx('SYSTEM_ADMIN'))).toBe(true);
  });

  it('rejects Admin product creation with non-positive BigInt price', async () => {
    const svc = new AdminService({} as never, {} as never, {} as never);
    await expect(
      svc.createProduct('admin-1', {
        partnerId: '11111111-1111-1111-1111-111111111111',
        sku: 'HC-BAD',
        name: 'Bad Price',
        description: 'Invalid zero price',
        category: 'MEDICAL_DEVICE',
        priceVnd: '0',
        stockQty: 5,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks marketplace order fulfillment transition if FVND not paid on-chain', async () => {
    const mockPrisma = {
      marketplaceOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ord-1',
          vaultId: 'v-1',
          status: 'PENDING_APPROVAL',
          spendRequest: { executionStatus: 'RESERVED' },
        }),
      },
    };
    const svc = new MarketplaceService(
      mockPrisma as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      svc.advanceOrderStatus('v-1', 'u-1', 'ord-1', { nextStatus: 'SHIPPING' }),
    ).rejects.toThrow(BadRequestException);
  });
});

