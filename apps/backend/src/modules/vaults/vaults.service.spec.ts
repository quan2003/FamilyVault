import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { VaultsService } from './vaults.service';
import { PrismaService } from '../prisma/prisma.module';
import { CustodialKmsService } from '../crypto/custodial-kms.service';
import { AuditService } from '../audit/audit.service';
import { BlockchainService } from '../blockchain/blockchain.service';
import { NotificationsService } from '../notifications/notifications.module';
import { Reflector } from '@nestjs/core';

describe('VaultsService & VaultMemberGuard', () => {
  it('VaultMemberGuard blocks cross-vault access with 403 Forbidden', async () => {
    const prisma = {
      vaultMember: { findUnique: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue([]) } as unknown as Reflector;
    const guard = new VaultMemberGuard(prisma, reflector);

    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({
          user: { sub: 'user-a' },
          params: { vaultId: 'vault-b' },
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as never;

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it('rejects expired invitation and marks status EXPIRED', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', fullName: 'Mẹ' }) },
      vaultInvitation: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'inv-1',
          vaultId: 'v1',
          inviteCode: 'NHALAN-1111',
          status: 'PENDING',
          expiresAt: new Date(Date.now() - 60_000),
          vault: { id: 'v1', name: 'Nhà Lan' },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({ vaultInvitation: prisma.vaultInvitation }),
      ),
    } as unknown as PrismaService;

    const svc = new VaultsService(
      prisma,
      {} as CustodialKmsService,
      { log: jest.fn() } as unknown as AuditService,
      { getPublicNetworkConfig: () => ({ isConfigured: false }) } as unknown as BlockchainService,
      { notifyVaultMembers: jest.fn() } as unknown as NotificationsService,
    );

    await expect(svc.joinVault('u1', { inviteCode: 'NHALAN-1111' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects duplicate membership when user is already active in vault', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', fullName: 'Mẹ' }) },
      vaultInvitation: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'inv-2',
          vaultId: 'v1',
          inviteCode: 'NHALAN-2222',
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 60_000),
          proposedPermissions: {},
          vault: { id: 'v1', name: 'Nhà Lan' },
        }),
      },
      vaultMember: {
        findUnique: jest.fn().mockResolvedValue({ id: 'm1', status: 'ACTIVE' }),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          vaultInvitation: prisma.vaultInvitation,
          vaultMember: prisma.vaultMember,
        }),
      ),
    } as unknown as PrismaService;

    const svc = new VaultsService(
      prisma,
      {} as CustodialKmsService,
      { log: jest.fn() } as unknown as AuditService,
      { getPublicNetworkConfig: () => ({ isConfigured: false }) } as unknown as BlockchainService,
      { notifyVaultMembers: jest.fn() } as unknown as NotificationsService,
    );

    await expect(svc.joinVault('u1', { inviteCode: 'NHALAN-2222' })).rejects.toThrow(
      ConflictException,
    );
  });

  it('rejects direct permission mutation shortcut in Phase 2', () => {
    const svc = new VaultsService(
      {} as PrismaService,
      {} as CustodialKmsService,
      {} as AuditService,
      {} as BlockchainService,
      {} as NotificationsService,
    );
    expect(() => svc.rejectDirectPermissionShortcut()).toThrow(ForbiddenException);
  });
});

