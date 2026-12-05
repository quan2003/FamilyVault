import { ConflictException, HttpException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { LocationRegion } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.module';
import { CustodialKmsService } from '../crypto/custodial-kms.service';
import { AuditService } from '../audit/audit.service';
import { AppLoggerService } from '../../common/logger/app-logger.service';

describe('AuthService (Email + Recovery Codes + Session Rotation)', () => {
  let service: AuthService;
  let prisma: {
    user: { findFirst: jest.Mock; findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
    custodialKey: { findUnique: jest.Mock; create: jest.Mock };
    recoveryCode: {
      createMany: jest.Mock;
      findMany: jest.Mock;
      updateMany: jest.Mock;
      count: jest.Mock;
    };
    refreshToken: { create: jest.Mock; findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let jwtService: { signAsync: jest.Mock; verifyAsync: jest.Mock };
  let kmsService: { generateEncryptedTestnetKeypair: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: { findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
      custodialKey: { findUnique: jest.fn(), create: jest.fn() },
      recoveryCode: {
        createMany: jest.fn(),
        findMany: jest.fn(),
        updateMany: jest.fn(),
        count: jest.fn(),
      },
      refreshToken: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          user: prisma.user,
          custodialKey: prisma.custodialKey,
          recoveryCode: prisma.recoveryCode,
          refreshToken: prisma.refreshToken,
        }),
      ),
    };

    jwtService = {
      signAsync: jest.fn().mockResolvedValueOnce('mock_access').mockResolvedValueOnce('mock_refresh'),
      verifyAsync: jest.fn(),
    };

    kmsService = {
      generateEncryptedTestnetKeypair: jest.fn().mockReturnValue({
        stellarPublicKey: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
        encryptedSecretKey: 'enc_secret',
        encryptedDek: 'iv:dek:tag',
        iv: 'iv',
        authTag: 'tag',
        keyVersion: 1,
      }),
    };

    auditService = { log: jest.fn().mockResolvedValue(undefined) };

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'JWT_ACCESS_SECRET') return 'access_secret_test';
        if (key === 'JWT_REFRESH_SECRET') return 'refresh_secret_test';
        return undefined;
      }),
    } as unknown as ConfigService;

    const logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as AppLoggerService;

    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService as unknown as JwtService,
      configService,
      kmsService as unknown as CustodialKmsService,
      auditService as unknown as AuditService,
      logger,
    );
  });

  it('registers with email + password, creates 8 hashed recovery codes, and does not expose secrets', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      fullName: 'Nguyễn Văn Nam',
      email: 'nam@familyvault.local',
      phoneNumber: null,
      locationRegion: LocationRegion.OVERSEAS,
      elderLargeFont: false,
      status: 'ACTIVE',
      createdAt: new Date(),
    });

    const result = await service.register(
      {
        fullName: 'Nguyễn Văn Nam',
        email: 'nam@familyvault.local',
        password: 'Password@123',
        locationRegion: LocationRegion.OVERSEAS,
        acceptedTerms: true,
      },
      { ipAddress: '127.0.0.1' },
    );

    expect(result.accessToken).toBe('mock_access');
    expect(result.refreshToken).toBe('mock_refresh');
    expect(result.recoveryCodes).toHaveLength(8);
    expect(result.recoveryCodes[0]).toMatch(/^[23456789A-Z]{4}-[23456789A-Z]{4}-[23456789A-Z]{4}$/);
    expect(prisma.recoveryCode.createMany).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain('enc_secret');
  });

  it('throws ConflictException when email already exists', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'existing-id' });

    await expect(
      service.register(
        {
          fullName: 'Dup',
          email: 'nam@familyvault.local',
          password: 'Password@123',
          locationRegion: LocationRegion.VN,
          acceptedTerms: true,
        },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('recovers account with valid single-use recovery code and revokes all old sessions', async () => {
    const rawCode = 'ABCD2345EFGH';
    const salt = '00112233445566778899aabbccddeeff';
    const hash = crypto.createHash('sha256').update(`${salt}:${rawCode}`).digest('hex');

    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'nam@familyvault.local',
      status: 'ACTIVE',
      recoveryFailedAttempts: 0,
      recoveryLockedUntil: null,
    });
    prisma.recoveryCode.findMany.mockResolvedValue([
      { id: 'rc-1', userId: 'user-1', codeHash: `${salt}:${hash}`, usedAt: null, revokedAt: null },
    ]);
    prisma.recoveryCode.updateMany.mockResolvedValue({ count: 1 });
    prisma.recoveryCode.count.mockResolvedValue(7);

    const res = await service.recoverAccount(
      {
        email: 'nam@familyvault.local',
        recoveryCode: 'abcd-2345-efgh',
        newPassword: 'NewPassword@2026',
      },
      {},
    );

    expect(res.recovered).toBe(true);
    expect(res.remainingRecoveryCodes).toBe(7);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ACCOUNT_RECOVERED' }),
      expect.anything(),
    );
  });

  it('locks recovery after 5 failed attempts', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'nam@familyvault.local',
      status: 'ACTIVE',
      recoveryFailedAttempts: 4,
      recoveryLockedUntil: null,
    });
    prisma.recoveryCode.findMany.mockResolvedValue([]);

    await expect(
      service.recoverAccount(
        {
          email: 'nam@familyvault.local',
          recoveryCode: 'ZZZZ-ZZZZ-ZZZZ',
          newPassword: 'NewPassword@2026',
        },
        {},
      ),
    ).rejects.toThrow(HttpException);

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        recoveryFailedAttempts: 5,
        recoveryLockedUntil: expect.any(Date),
      },
    });
  });

  it('detects refresh token reuse and revokes all user tokens', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', jti: 'jti-1' });
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: 'user-1',
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 10000),
      user: { id: 'user-1', status: 'ACTIVE' },
    });

    await expect(service.refresh({ refreshToken: 'reused-token' }, {})).rejects.toThrow(
      UnauthorizedException,
    );
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('rejects wrong password on login and logs LOGIN_FAILED', async () => {
    const hash = await bcrypt.hash('Correct@123', 10);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'nam@familyvault.local',
      passwordHash: hash,
      status: 'ACTIVE',
    });

    await expect(
      service.login({ email: 'nam@familyvault.local', password: 'WrongPassword' }, {}),
    ).rejects.toThrow(UnauthorizedException);

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'LOGIN_FAILED' }),
    );
  });
});
