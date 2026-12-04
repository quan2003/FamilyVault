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

  @ApiPropertyOptional({ example: '0905123456' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+]{9,15}$/, { message: 'Số điện thoại không hợp lệ.' })
  phoneNumber?: string;

  @ApiPropertyOptional({ example: 'nam@example.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  email?: string;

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
}

export class LoginDto {
  @ApiProperty({ example: '0905123456', description: 'Số điện thoại hoặc email' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập số điện thoại hoặc email.' })
  identifier!: string;

  @ApiProperty({ example: 'Secret@123' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu.' })
  password!: string;

  @ApiPropertyOptional({ example: 'Android Emulator API 36' })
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

