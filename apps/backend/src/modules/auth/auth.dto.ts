import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LocationRegion } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'Nguyễn Văn Nam' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập họ và tên.' })
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'nam@familyvault.local' })
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @IsNotEmpty({ message: 'Vui lòng nhập email.' })
  email!: string;

  @ApiPropertyOptional({ example: '0905123456', description: 'Số điện thoại liên hệ tùy chọn' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+]{9,15}$/, { message: 'Số điện thoại liên hệ không hợp lệ.' })
  phoneNumber?: string;

  @ApiProperty({ example: 'Secret@123', minLength: 8 })
  @IsString()
  @MinLength(8, { message: 'Mật khẩu phải có ít nhất 8 ký tự.' })
  @MaxLength(128)
  password!: string;

  @ApiProperty({ enum: LocationRegion, example: LocationRegion.OVERSEAS })
  @IsEnum(LocationRegion, { message: 'Vui lòng chọn khu vực cư trú (VN hoặc OVERSEAS).' })
  locationRegion!: LocationRegion;

  @ApiProperty({ example: true })
  @IsBoolean()
  acceptedTerms!: boolean;

  @ApiPropertyOptional({ example: 'Android Emulator API 35' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  deviceInfo?: string;
}

export class LoginDto {
  @ApiProperty({ example: 'anhminh.demo@familyvault.local', description: 'Email đăng nhập' })
  @IsEmail({}, { message: 'Vui lòng nhập email hợp lệ.' })
  @IsNotEmpty({ message: 'Vui lòng nhập email.' })
  email!: string;

  @ApiProperty({ example: 'FamilyVault@2026' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu.' })
  password!: string;

  @ApiPropertyOptional({ example: 'Android Emulator API 35' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  deviceInfo?: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  deviceInfo?: string;
}

export class LogoutDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class RecoverAccountDto {
  @ApiProperty({ example: 'nam@familyvault.local' })
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  email!: string;

  @ApiProperty({ example: 'ABCD-EFGH-JKLM' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mã khôi phục.' })
  @MaxLength(32)
  recoveryCode!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8, { message: 'Mật khẩu mới phải có ít nhất 8 ký tự.' })
  @MaxLength(128)
  newPassword!: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu hiện tại.' })
  currentPassword!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8, { message: 'Mật khẩu mới phải có ít nhất 8 ký tự.' })
  @MaxLength(128)
  newPassword!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  revokeOtherSessions?: boolean;
}

export class ReauthDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu để xác thực lại.' })
  password!: string;
}

export class RegenerateRecoveryCodesDto {
  @ApiProperty({ description: 'Token từ POST /auth/reauth' })
  @IsString()
  @IsNotEmpty()
  reauthToken!: string;
}
