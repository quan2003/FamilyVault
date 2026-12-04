import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.module';
import { CustodialKmsService } from '../crypto/custodial-kms.service';
import { AuditService } from '../audit/audit.service';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { LoginDto, RefreshTokenDto, RegisterDto } from './auth.dto';

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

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

    const phone = dto.phoneNumber?.trim() || null;
    const email = dto.email?.trim().toLowerCase() || null;
    if (!phone && !email) {
      throw new BadRequestException({
        code: 'IDENTIFIER_REQUIRED',
        message: 'Vui lòng cung cấp số điện thoại hoặc email.',
      });
    }

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(phone ? [{ phoneNumber: phone }] : []),
          ...(email ? [{ email }] : []),
        ],
      },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException({
        code: 'ACCOUNT_ALREADY_EXISTS',
        message: 'Số điện thoại hoặc email này đã được đăng ký.',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const keyPayload = this.kmsService.generateEncryptedTestnetKeypair();

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: dto.fullName.trim(),
          phoneNumber: phone,
          email,
          passwordHash,
          locationRegion: dto.locationRegion,
        },
        select: {
          id: true,
          fullName: true,
          phoneNumber: true,
          email: true,
          locationRegion: true,
          elderLargeFont: true,
          status: true,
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

      await this.auditService.log(
        {
          actorUserId: user.id,
          action: 'USER_REGISTERED',
          entityType: 'USER',
          entityId: user.id,
          afterState: {
            locationRegion: user.locationRegion,
            stellarPublicKey: keyPayload.stellarPublicKey,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return user;
    });

    const tokens = await this.issueTokenPair(createdUser.id, createdUser.phoneNumber, createdUser.email, meta.userAgent);
    this.logger.info('USER_REGISTERED', { userId: createdUser.id });

    return {
      user: {
        ...createdUser,
        stellarPublicKey: keyPayload.stellarPublicKey,
        walletMode: 'CUSTODIAL_DEMO_TESTNET',
      },
      ...tokens,
    };
  }

  async login(dto: LoginDto, meta: RequestMeta) {
    const normalized = dto.identifier.trim();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ phoneNumber: normalized }, { email: normalized.toLowerCase() }],
      },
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
        message: 'Số điện thoại/email hoặc mật khẩu không đúng.',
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
        message: 'Số điện thoại/email hoặc mật khẩu không đúng.',
      });
    }

    const custodialKey = await this.prisma.custodialKey.findUnique({
      where: { ownerType_ownerId: { ownerType: 'USER', ownerId: user.id } },
      select: { stellarPublicKey: true },
    });

    const tokens = await this.issueTokenPair(
      user.id,
      user.phoneNumber,
      user.email,
      dto.deviceInfo ?? meta.userAgent,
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
        phoneNumber: user.phoneNumber,
        email: user.email,
        locationRegion: user.locationRegion,
        elderLargeFont: user.elderLargeFont,
        status: user.status,
        stellarPublicKey: custodialKey?.stellarPublicKey ?? null,
        walletMode: 'CUSTODIAL_DEMO_TESTNET',
      },
      ...tokens,
    };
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
      data: { revokedAt: new Date() },
    });

    return this.issueTokenPair(
      stored.user.id,
      stored.user.phoneNumber,
      stored.user.email,
      dto.deviceInfo ?? meta.userAgent,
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
    phoneNumber: string | null,
    email: string | null,
    deviceInfo?: string,
  ) {
    const accessSecret = this.configService.get<string>('JWT_ACCESS_SECRET');
    const accessExpiresIn = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m';
    const refreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET');
    const refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d';

    const jti = crypto.randomUUID();
    const accessToken = await this.jwtService.signAsync(
      { sub: userId, phoneNumber, email },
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
}

