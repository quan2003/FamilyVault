import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SubFundCategory } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export enum CreatorRolePreset {
  CONTRIBUTOR = 'CONTRIBUTOR',
  MEMBER = 'MEMBER',
}

export class SubFundInitConfigDto {
  @ApiProperty({ enum: SubFundCategory })
  @IsEnum(SubFundCategory)
  category!: SubFundCategory;

  @ApiProperty({ default: true })
  @IsBoolean()
  isActive!: boolean;

  @ApiPropertyOptional({ example: '15000000' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/, { message: 'Mục tiêu tài chính phải là số nguyên VND >= 0.' })
  targetAmountVnd?: string;

  @ApiPropertyOptional({ example: 25 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  defaultAllocationPct?: number;
}

export class CreateVaultDto {
  @ApiProperty({ example: 'Nhà Lan' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên quỹ gia đình.' })
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ example: 'Quỹ chăm sóc bố mẹ và chi tiêu gia đình' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @ApiProperty({ enum: CreatorRolePreset, example: CreatorRolePreset.CONTRIBUTOR })
  @IsEnum(CreatorRolePreset)
  creatorRolePreset!: CreatorRolePreset;

  @ApiPropertyOptional({ example: 'Anh Minh' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  creatorDisplayRole?: string;

  @ApiProperty({ type: [SubFundInitConfigDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SubFundInitConfigDto)
  subFunds!: SubFundInitConfigDto[];

  @ApiPropertyOptional({ example: '500000' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/)
  perTxLimitVnd?: string;

  @ApiPropertyOptional({ example: '10000000' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/)
  familyMonthlyLimitVnd?: string;

  @ApiPropertyOptional({ example: '10000000' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/)
  emergencyPerTxLimitVnd?: string;

  @ApiPropertyOptional({ example: '10000000' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/)
  emergencyMonthlyLimitVnd?: string;

  @ApiPropertyOptional({ example: '5000000' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/)
  largeSpendThresholdVnd?: string;
}

export class UpdateSubFundDto {
  @ApiPropertyOptional({ example: '15000000' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/, { message: 'Mục tiêu tài chính phải là số nguyên VND >= 0.' })
  targetAmountVnd?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ProposedMemberPermissionsDto {
  @ApiPropertyOptional({ example: 'Thành viên gia đình' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  displayRole?: string;

  @ApiProperty({ default: false })
  @IsBoolean()
  canContribute!: boolean;

  @ApiProperty({ default: true })
  @IsBoolean()
  canRequestSpend!: boolean;

  @ApiProperty({ default: true })
  @IsBoolean()
  canApprove!: boolean;

  @ApiProperty({ default: false })
  @IsBoolean()
  canEmergencySpend!: boolean;

  @ApiProperty({ default: false })
  @IsBoolean()
  canManageMembers!: boolean;
}

export class CreateInvitationDto {
  @ApiPropertyOptional({ example: 72, description: 'Thời hạn hiệu lực tính bằng giờ (1..720)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  expiresInHours?: number;

  @ApiProperty({ type: ProposedMemberPermissionsDto })
  @ValidateNested()
  @Type(() => ProposedMemberPermissionsDto)
  proposedPermissions!: ProposedMemberPermissionsDto;
}

export class JoinVaultDto {
  @ApiProperty({ example: 'NHALAN-4821' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mã mời.' })
  @MaxLength(24)
  inviteCode!: string;
}

export class UpdateMemberPermissionsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canContribute?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canRequestSpend?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canApprove?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canEmergencySpend?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canManageMembers?: boolean;
}

