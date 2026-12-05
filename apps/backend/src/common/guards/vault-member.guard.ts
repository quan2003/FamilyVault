import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { VaultMember } from '@prisma/client';
import { Request } from 'express';
import { PrismaService } from '../../modules/prisma/prisma.module';
import { JwtUserPayload } from '../../modules/auth/current-user.decorator';

export type VaultPermissionFlag =
  | 'canContribute'
  | 'canRequestSpend'
  | 'canApprove'
  | 'canEmergencySpend'
  | 'canManageMembers';

export const VAULT_PERMISSIONS_KEY = 'vault_required_permissions';
export const RequireVaultPermissions = (...permissions: VaultPermissionFlag[]) =>
  SetMetadata(VAULT_PERMISSIONS_KEY, permissions);

export interface RequestWithVaultMember extends Request {
  user: JwtUserPayload;
  vaultMember?: VaultMember;
}

export const CurrentVaultMember = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): VaultMember => {
    const req = ctx.switchToHttp().getRequest<RequestWithVaultMember>();
    if (!req.vaultMember) {
      throw new ForbiddenException({
        code: 'NOT_VAULT_MEMBER',
        message: 'Bạn không thuộc quỹ gia đình này.',
      });
    }
    return req.vaultMember;
  },
);

@Injectable()
export class VaultMemberGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithVaultMember>();
    const userId = req.user?.sub;
    const rawVaultId = req.params?.vaultId;
    const vaultId = Array.isArray(rawVaultId) ? rawVaultId[0] : rawVaultId;

    if (!userId || !vaultId) {
      throw new ForbiddenException({
        code: 'VAULT_ACCESS_DENIED',
        message: 'Không có quyền truy cập quỹ gia đình này.',
      });
    }

    const member = await this.prisma.vaultMember.findUnique({
      where: { vaultId_userId: { vaultId, userId } },
    });

    if (!member || member.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'NOT_VAULT_MEMBER',
        message: 'Bạn không phải thành viên đang hoạt động của quỹ gia đình này.',
      });
    }

    const requiredPermissions =
      this.reflector.getAllAndOverride<VaultPermissionFlag[]>(VAULT_PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    for (const perm of requiredPermissions) {
      if (!member[perm]) {
        throw new ForbiddenException({
          code: 'INSUFFICIENT_VAULT_PERMISSION',
          message: `Bạn chưa được cấp quyền (${perm}) trong quỹ gia đình này.`,
        });
      }
    }

    req.vaultMember = member;
    return true;
  }
}
