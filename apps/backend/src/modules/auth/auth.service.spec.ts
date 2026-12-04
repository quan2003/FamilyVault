import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { LocationRegion } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.module';
import { CustodialKmsService } from '../crypto/custodial-kms.service';
import { AuditService } from '../audit/audit.service';
import { AppLoggerService } from '../../common/logger/app-logger.service';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: { findFirst: jest.Mock; create: jest.Mock };
    custodialKey: { findUnique: jest.Mock; create: jest.Mock };
    refreshToken: { create: jest.Mock; findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let jwtService: { signAsync: jest.Mock; verifyAsync: jest.Mock };
  let kmsService: { generateEncryptedTestnetKeypair: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: { findFirst: jest.fn(), create: jest.fn() },
      custodialKey: { findUnique: jest.fn(), create: jest.fn() },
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

  it('registers user with encrypted custodial key and does not expose secret key', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      fullName: 'Nguyễn Văn Nam',
      phoneNumber: '0905123456',
      email: null,
      locationRegion: LocationRegion.OVERSEAS,
      elderLargeFont: false,
      status: 'ACTIVE',
      createdAt: new Date(),
    });

    const result = await service.register(
      {
        fullName: 'Nguyễn Văn Nam',
        phoneNumber: '0905123456',
        password: 'Password@123',
        locationRegion: LocationRegion.OVERSEAS,
        acceptedTerms: true,
      },
      { ipAddress: '127.0.0.1' },
    );

    expect(result.accessToken).toBe('mock_access');
    expect(result.refreshToken).toBe('mock_refresh');
    expect(result.user.stellarPublicKey).toBe('GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF');
    expect(JSON.stringify(result)).not.toContain('enc_secret');
  });

  it('throws ConflictException when phone or email already exists', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'existing-id' });

    await expect(
      service.register(
        {
          fullName: 'Dup',
          phoneNumber: '0905123456',
          password: 'Password@123',
          locationRegion: LocationRegion.VN,
          acceptedTerms: true,
        },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('detects refresh token reuse and revokes all user tokens', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', jti: 'jti-1' });
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: 'user-1',
      revokedAt: new Date(), // already revoked!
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
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'REFRESH_TOKEN_REUSE_DETECTED' }),
    );
  });

  it('rejects wrong password on login and logs LOGIN_FAILED', async () => {
    const hash = await bcrypt.hash('Correct@123', 10);
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-1',
      passwordHash: hash,
      status: 'ACTIVE',
    });

    await expect(
      service.login({ identifier: '0905123456', password: 'WrongPassword' }, {}),
    ).rejects.toThrow(UnauthorizedException);

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'LOGIN_FAILED' }),
    );
  });
});

