import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { LocationRegion } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PrismaService } from '../prisma/prisma.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Nguyễn Văn Nam' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional({ example: '0905123456', description: 'Số điện thoại liên hệ tùy chọn' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+]{9,15}$/, { message: 'Số điện thoại liên hệ không hợp lệ.' })
  phoneNumber?: string;

  @ApiPropertyOptional({ enum: LocationRegion })
  @IsOptional()
  @IsEnum(LocationRegion)
  locationRegion?: LocationRegion;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  elderLargeFont?: boolean;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phoneNumber: true,
        locationRegion: true,
        elderLargeFont: true,
        status: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Không tìm thấy tài khoản người dùng.',
      });
    }

    const custodialKey = await this.prisma.custodialKey.findUnique({
      where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      select: { stellarPublicKey: true, isFundedTestnet: true },
    });

    const activeRecoveryCodesCount = await this.prisma.recoveryCode.count({
      where: { userId, usedAt: null, revokedAt: null },
    });

    return {
      ...user,
      stellarPublicKey: custodialKey?.stellarPublicKey ?? null,
      walletMode: 'CUSTODIAL_DEMO_TESTNET',
      activeRecoveryCodesCount,
    };
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.phoneNumber !== undefined ? { phoneNumber: dto.phoneNumber.trim() } : {}),
        ...(dto.locationRegion !== undefined ? { locationRegion: dto.locationRegion } : {}),
        ...(dto.elderLargeFont !== undefined ? { elderLargeFont: dto.elderLargeFont } : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phoneNumber: true,
        locationRegion: true,
        elderLargeFont: true,
        status: true,
        updatedAt: true,
      },
    });

    return updated;
  }
}

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile and custodial public key' })
  getMe(@CurrentUser() user: JwtUserPayload) {
    return this.usersService.getMe(user.sub);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update authenticated user profile preferences' })
  updateMe(@CurrentUser() user: JwtUserPayload, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateMe(user.sub, dto);
  }
}

@Module({
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
