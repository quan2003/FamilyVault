import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.module';
import { CustodialKmsService } from '../crypto/custodial-kms.service';
import { AuditService } from '../audit/audit.service';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import {
  ChangePasswordDto,
  LoginDto,
  ReauthDto,
  RecoverAccountDto,
  RefreshTokenDto,
  RegenerateRecoveryCodesDto,
  RegisterDto,
} from './auth.dto';

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 chars (5 bits/char, no 0/O/1/I)
const RECOVERY_CODES_COUNT = 8;
const MAX_RECOVERY_ATTEMPTS = 5;
const RECOVERY_LOCK_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly kmsService: CustodialKmsService,
    private readonly auditService: AuditService,
    private readonly logger: AppLoggerService,
  ) {}

  async register(dto: RegisterDto, meta: RequestMeta) {
    if (!dto.acceptedTerms) {
      throw new BadRequestException({
        code: 'TERMS_NOT_ACCEPTED',
        message: 'Bạn cần đồng ý với Điều khoản và Chính sách bảo mật.',
      });
    }

    const email = dto.email.trim().toLowerCase();
    const phone = dto.phoneNumber?.trim() || null;

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ email }, ...(phone ? [{ phoneNumber: phone }] : [])],
      },
      select: { id: true, email: true },
    });

    if (existing) {
      throw new ConflictException({
        code: 'ACCOUNT_ALREADY_EXISTS',
        message: 'Email hoặc số điện thoại này đã được đăng ký.',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const keyPayload = this.kmsService.generateEncryptedTestnetKeypair();
    const { plaintextCodes, codeHashes, batchId } = this.generateRecoveryCodeBatch();

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: dto.fullName.trim(),
          email,
          phoneNumber: phone,
          passwordHash,
          locationRegion: dto.locationRegion,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phoneNumber: true,
          locationRegion: true,
          elderLargeFont: true,
          status: true,
          systemRole: true,
          createdAt: true,
        },
      });

      await tx.custodialKey.create({
        data: {
          ownerType: 'USER',
          ownerId: user.id,
          stellarPublicKey: keyPayload.stellarPublicKey,
          encryptedSecretKey: keyPayload.encryptedSecretKey,
          encryptedDek: keyPayload.encryptedDek,
          iv: keyPayload.iv,
          authTag: keyPayload.authTag,
          keyVersion: keyPayload.keyVersion,
        },
      });

      await tx.recoveryCode.createMany({
        data: codeHashes.map((codeHash) => ({
          userId: user.id,
          codeHash,
          batchId,
        })),
      });

      await this.auditService.log(
        {
          actorUserId: user.id,
          action: 'USER_REGISTERED',
          entityType: 'USER',
          entityId: user.id,
          afterState: {
            locationRegion: user.locationRegion,
            stellarPublicKey: keyPayload.stellarPublicKey,
            recoveryBatchId: batchId,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return user;
    });

    const tokens = await this.issueTokenPair(
      createdUser.id,
      createdUser.email,
      createdUser.phoneNumber,
      dto.deviceInfo ?? meta.userAgent,
      meta.ipAddress,
    );
    this.logger.info('USER_REGISTERED', { userId: createdUser.id });

    return {
      user: {
        ...createdUser,
        stellarPublicKey: keyPayload.stellarPublicKey,
        walletMode: 'CUSTODIAL_DEMO_TESTNET',
      },
      recoveryCodes: plaintextCodes,
      ...tokens,
    };
  }

  async login(dto: LoginDto, meta: RequestMeta) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      await this.auditService.log({
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        afterState: { reason: 'USER_NOT_FOUND' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Email hoặc mật khẩu không đúng.',
      });
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'ACCOUNT_FROZEN',
        message: 'Tài khoản đang tạm khóa để bảo vệ an toàn.',
      });
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      await this.auditService.log({
        actorUserId: user.id,
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        entityId: user.id,
        afterState: { reason: 'WRONG_PASSWORD' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Email hoặc mật khẩu không đúng.',
      });
    }

    const custodialKey = await this.prisma.custodialKey.findUnique({
      where: { ownerType_ownerId: { ownerType: 'USER', ownerId: user.id } },
      select: { stellarPublicKey: true },
    });

    const tokens = await this.issueTokenPair(
      user.id,
      user.email,
      user.phoneNumber,
      dto.deviceInfo ?? meta.userAgent,
      meta.ipAddress,
    );

    await this.auditService.log({
      actorUserId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'USER',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phoneNumber: user.phoneNumber,
        locationRegion: user.locationRegion,
        elderLargeFont: user.elderLargeFont,
        status: user.status,
        systemRole: user.systemRole,
        stellarPublicKey: custodialKey?.stellarPublicKey ?? null,
        walletMode: 'CUSTODIAL_DEMO_TESTNET',
      },
      ...tokens,
    };
  }

  async recoverAccount(dto: RecoverAccountDto, meta: RequestMeta) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user) {
      throw new UnauthorizedException({
        code: 'INVALID_RECOVERY_CODE',
        message: 'Email hoặc mã khôi phục không hợp lệ.',
      });
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'ACCOUNT_FROZEN',
        message: 'Tài khoản đang bị khóa, không thể khôi phục trực tuyến.',
      });
    }

    const now = new Date();
    if (user.recoveryLockedUntil && user.recoveryLockedUntil > now) {
      throw new HttpException(
        {
          code: 'RECOVERY_RATE_LIMITED',
          message: 'Bạn đã nhập sai mã khôi phục quá số lần cho phép. Vui lòng thử lại sau 15 phút.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const normalizedCode = this.normalizeRecoveryCode(dto.recoveryCode);
    const activeCodes = await this.prisma.recoveryCode.findMany({
      where: { userId: user.id, usedAt: null, revokedAt: null },
    });

    const matched = activeCodes.find((c) => this.verifyRecoveryCodeHash(normalizedCode, c.codeHash));

    if (!matched) {
      const nextAttempts = user.recoveryFailedAttempts + 1;
      const shouldLock = nextAttempts >= MAX_RECOVERY_ATTEMPTS;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          recoveryFailedAttempts: nextAttempts,
          recoveryLockedUntil: shouldLock ? new Date(now.getTime() + RECOVERY_LOCK_MS) : null,
        },
      });
      await this.auditService.log({
        actorUserId: user.id,
        action: 'RECOVERY_FAILED',
        entityType: 'USER',
        entityId: user.id,
        afterState: { attempts: nextAttempts, locked: shouldLock },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      if (shouldLock) {
        await this.prisma.securityAlert?.create({
          data: {
            alertType: 'RECOVERY_BRUTE_FORCE',
            severity: 'HIGH',
            status: 'OPEN',
            title: 'Phát hiện thử sai Recovery Code quá 5 lần',
            description: `Tài khoản ${user.email} bị khóa khôi phục tạm thời 15 phút do nhập sai Recovery Code ${nextAttempts} lần liên tiếp.`,
            userId: user.id,
            metadataJson: { attempts: nextAttempts, ipAddress: meta.ipAddress ?? null },
          },
        });
        throw new HttpException(
          {
            code: 'RECOVERY_RATE_LIMITED',
            message: 'Nhập sai mã khôi phục quá 5 lần. Tài khoản tạm khóa khôi phục trong 15 phút.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      throw new UnauthorizedException({
        code: 'INVALID_RECOVERY_CODE',
        message: 'Email hoặc mã khôi phục không hợp lệ.',
      });
    }

    const newPasswordHash = await bcrypt.hash(dto.newPassword, 12);

    await this.prisma.$transaction(async (tx) => {
      // Single-use invalidation with optimistic guard against concurrent reuse
      const marked = await tx.recoveryCode.updateMany({
        where: { id: matched.id, usedAt: null, revokedAt: null },
        data: { usedAt: now },
      });
      if (marked.count !== 1) {
        throw new UnauthorizedException({
          code: 'RECOVERY_CODE_ALREADY_USED',
          message: 'Mã khôi phục đã được sử dụng.',
        });
      }

      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newPasswordHash,
          recoveryFailedAttempts: 0,
          recoveryLockedUntil: null,
        },
      });

      // Revoke ALL existing sessions on account recovery
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });

      await this.auditService.log(
        {
          actorUserId: user.id,
          action: 'ACCOUNT_RECOVERED',
          entityType: 'USER',
          entityId: user.id,
          afterState: { recoveryCodeId: matched.id, sessionsRevoked: true },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    const remainingCodes = await this.prisma.recoveryCode.count({
      where: { userId: user.id, usedAt: null, revokedAt: null },
    });

    return {
      recovered: true,
      remainingRecoveryCodes: remainingCodes,
      message: 'Khôi phục mật khẩu thành công. Tất cả phiên đăng nhập cũ đã bị thu hồi.',
    };
  }

  async changePassword(userId: string, dto: ChangePasswordDto, meta: RequestMeta) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Không tìm thấy tài khoản.' });
    }

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Mật khẩu hiện tại không đúng.',
      });
    }

    const newHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: newHash },
      });
      if (dto.revokeOtherSessions !== false) {
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await this.auditService.log(
        {
          actorUserId: userId,
          action: 'PASSWORD_CHANGED',
          entityType: 'USER',
          entityId: userId,
          afterState: { sessionsRevoked: dto.revokeOtherSessions !== false },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    return { changed: true };
  }

  async reauthenticate(userId: string, dto: ReauthDto, meta: RequestMeta) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Tài khoản không hợp lệ.' });
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      await this.auditService.log({
        actorUserId: userId,
        action: 'REAUTH_FAILED',
        entityType: 'USER',
        entityId: userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Mật khẩu xác thực lại không đúng.',
      });
    }

    const accessSecret = this.configService.get<string>('JWT_ACCESS_SECRET');
    const reauthToken = await this.jwtService.signAsync(
      { sub: userId, purpose: 'reauth' },
      { secret: accessSecret, expiresIn: '5m' },
    );

    return { reauthToken, expiresInSeconds: 300 };
  }

  async verifyReauthToken(userId: string, reauthToken?: string): Promise<void> {
    if (!reauthToken || reauthToken.trim().length === 0) {
      throw new UnauthorizedException({
        code: 'REAUTH_REQUIRED',
        message: 'Thao tác tài chính nhạy cảm yêu cầu xác thực lại mật khẩu.',
      });
    }
    const accessSecret = this.configService.get<string>('JWT_ACCESS_SECRET');
    let payload: { sub?: string; purpose?: string };
    try {
      payload = await this.jwtService.verifyAsync(reauthToken, { secret: accessSecret });
    } catch {
      throw new UnauthorizedException({
        code: 'REAUTH_REQUIRED',
        message: 'Phiên xác thực lại đã hết hạn. Vui lòng nhập lại mật khẩu.',
      });
    }

    if (payload.sub !== userId || payload.purpose !== 'reauth') {
      throw new ForbiddenException({
        code: 'INVALID_REAUTH_TOKEN',
        message: 'Mã xác thực lại không hợp lệ.',
      });
    }
  }

  async regenerateRecoveryCodes(
    userId: string,
    dto: RegenerateRecoveryCodesDto,
    meta: RequestMeta,
  ) {
    await this.verifyReauthToken(userId, dto.reauthToken);

    const { plaintextCodes, codeHashes, batchId } = this.generateRecoveryCodeBatch();
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.recoveryCode.updateMany({
        where: { userId, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.recoveryCode.createMany({
        data: codeHashes.map((codeHash) => ({
          userId,
          codeHash,
          batchId,
        })),
      });

      await this.auditService.log(
        {
          actorUserId: userId,
          action: 'RECOVERY_CODES_REGENERATED',
          entityType: 'USER',
          entityId: userId,
          afterState: { batchId },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    return { recoveryCodes: plaintextCodes, remainingCount: plaintextCodes.length };
  }

  async listSessions(userId: string) {
    const now = new Date();
    const sessions = await this.prisma.refreshToken.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        deviceInfo: true,
        ipAddress: true,
        lastUsedAt: true,
        createdAt: true,
        expiresAt: true,
      },
    });

    const activeRecoveryCodes = await this.prisma.recoveryCode.count({
      where: { userId, usedAt: null, revokedAt: null },
    });

    return { sessions, activeRecoveryCodes };
  }

  async revokeSession(userId: string, sessionId: string, meta: RequestMeta) {
    const session = await this.prisma.refreshToken.findUnique({
      where: { id: sessionId },
      select: { id: true, userId: true, revokedAt: true },
    });

    if (!session || session.userId !== userId) {
      throw new NotFoundException({
        code: 'SESSION_NOT_FOUND',
        message: 'Không tìm thấy phiên đăng nhập.',
      });
    }

    if (!session.revokedAt) {
      await this.prisma.refreshToken.update({
        where: { id: sessionId },
        data: { revokedAt: new Date() },
      });
      await this.auditService.log({
        actorUserId: userId,
        action: 'SESSION_REVOKED',
        entityType: 'REFRESH_TOKEN',
        entityId: sessionId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    return { revoked: true };
  }

  async refresh(dto: RefreshTokenDto, meta: RequestMeta) {
    const refreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET');
    let decoded: { sub: string; jti: string };
    try {
      decoded = await this.jwtService.verifyAsync(dto.refreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token không hợp lệ hoặc đã hết hạn.',
      });
    }

    const tokenHash = this.hashToken(dto.refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored || stored.userId !== decoded.sub) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token không tồn tại.',
      });
    }

    // Refresh token reuse detection -> revoke all sessions of this user
    if (stored.revokedAt !== null) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.auditService.log({
        actorUserId: stored.userId,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        entityType: 'USER',
        entityId: stored.userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      await this.prisma.securityAlert?.create({
        data: {
          alertType: 'REFRESH_TOKEN_REUSE',
          severity: 'CRITICAL',
          status: 'OPEN',
          title: 'Cảnh báo tái sử dụng Refresh Token đã thu hồi',
          description: `Phát hiện hành vi dùng lại refresh token đã thu hồi cho tài khoản ${stored.user.email}. Hệ thống đã tự động thu hồi toàn bộ phiên đang hoạt động.`,
          userId: stored.userId,
          metadataJson: { ipAddress: meta.ipAddress ?? null, userAgent: meta.userAgent ?? null },
        },
      });
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_REUSED',
        message: 'Phát hiện phiên đăng nhập bất thường. Vui lòng đăng nhập lại.',
      });
    }

    if (stored.expiresAt < new Date() || stored.user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_EXPIRED',
        message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      });
    }

    // Rotate: revoke old refresh token, issue a brand new pair
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date(), lastUsedAt: new Date() },
    });

    return this.issueTokenPair(
      stored.user.id,
      stored.user.email,
      stored.user.phoneNumber,
      dto.deviceInfo ?? stored.deviceInfo ?? meta.userAgent,
      meta.ipAddress,
    );
  }

  async logout(userId: string, refreshToken: string | undefined, meta: RequestMeta) {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { userId, tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.auditService.log({
      actorUserId: userId,
      action: 'USER_LOGOUT',
      entityType: 'USER',
      entityId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { loggedOut: true };
  }

  private async issueTokenPair(
    userId: string,
    email: string,
    phoneNumber: string | null,
    deviceInfo?: string,
    ipAddress?: string,
  ) {
    const accessSecret = this.configService.get<string>('JWT_ACCESS_SECRET');
    const accessExpiresIn = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m';
    const refreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET');
    const refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d';

    const jti = crypto.randomUUID();
    const accessToken = await this.jwtService.signAsync(
      { sub: userId, email, phoneNumber },
      { secret: accessSecret, expiresIn: accessExpiresIn },
    );

    const refreshToken = await this.jwtService.signAsync(
      { sub: userId, jti },
      { secret: refreshSecret, expiresIn: refreshExpiresIn },
    );

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hashToken(refreshToken),
        deviceInfo: deviceInfo?.slice(0, 255) ?? null,
        ipAddress: ipAddress?.slice(0, 45) ?? null,
        lastUsedAt: new Date(),
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
    };
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private generateRecoveryCodeBatch(): {
    plaintextCodes: string[];
    codeHashes: string[];
    batchId: string;
  } {
    const batchId = crypto.randomUUID();
    const plaintextCodes: string[] = [];
    const codeHashes: string[] = [];

    for (let i = 0; i < RECOVERY_CODES_COUNT; i++) {
      // 12 chars from 32-char alphabet -> 60 bits CSPRNG entropy, zero modulo bias (256 % 32 == 0)
      const bytes = crypto.randomBytes(12);
      let raw = '';
      for (let j = 0; j < 12; j++) {
        raw += RECOVERY_ALPHABET[bytes[j] % 32];
      }
      const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
      plaintextCodes.push(formatted);
      codeHashes.push(this.hashRecoveryCode(raw));
    }

    return { plaintextCodes, codeHashes, batchId };
  }

  private normalizeRecoveryCode(input: string): string {
    return input.replace(/[-\s]/g, '').trim().toUpperCase();
  }

  private hashRecoveryCode(normalized: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const digest = crypto.createHash('sha256').update(`${salt}:${normalized}`).digest('hex');
    return `${salt}:${digest}`;
  }

  private verifyRecoveryCodeHash(normalized: string, stored: string): boolean {
    const parts = stored.split(':');
    if (parts.length !== 2) return false;
    const [salt, expectedHex] = parts;
    const actualBuf = crypto.createHash('sha256').update(`${salt}:${normalized}`).digest();
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  }
}

export type _PrismaTxClient = Prisma.TransactionClient;
