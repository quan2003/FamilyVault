import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SpendType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateSpendRequestDto {
  @ApiPropertyOptional({ description: 'Sub-fund UUID (auto-selected EMERGENCY if isEmergency=true)' })
  @IsOptional()
  @IsUUID()
  subFundId?: string;

  @ApiProperty({ example: '750000', description: 'Số tiền chi bằng số nguyên VND (> 0)' })
  @IsString()
  @Matches(/^[1-9][0-9]*$/, { message: 'Số tiền chi tiêu phải là số nguyên VND dương.' })
  amountVnd!: string;

  @ApiProperty({ example: 'Thanh toán tiền khám bệnh định kỳ cho Bố' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mục đích chi tiêu.' })
  @MaxLength(255)
  purpose!: string;

  @ApiPropertyOptional({ example: 'Phòng khám Đa khoa Đà Nẵng - hóa đơn số 1029' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ enum: SpendType, default: SpendType.MERCHANT_PAYMENT })
  @IsOptional()
  @IsEnum(SpendType)
  spendType?: SpendType;

  @ApiPropertyOptional({ example: 'Bệnh viện Đa khoa Hải Châu' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  recipientInfo?: string;

  @ApiPropertyOptional({ description: 'Member userId if recipient is a family member custodial wallet' })
  @IsOptional()
  @IsUUID()
  recipientUserId?: string;

  @ApiPropertyOptional({ description: 'Optional Stellar Testnet G... destination address' })
  @IsOptional()
  @IsString()
  @Matches(/^G[A-Z2-7]{55}$/, { message: 'Địa chỉ Stellar Testnet không hợp lệ.' })
  recipientStellarAddress?: string;

  @ApiPropertyOptional({ description: 'Local receipt attachment UUID from POST /attachments' })
  @IsOptional()
  @IsUUID()
  attachmentId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isEmergency?: boolean;

  @ApiPropertyOptional({ description: 'Re-authentication token required for Emergency or Large Spends' })
  @IsOptional()
  @IsString()
  reauthToken?: string;
}

export class VoteSpendDto {
  @ApiPropertyOptional({ example: 'Đồng ý chi đúng mục đích gia đình' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;

  @ApiPropertyOptional({ description: 'Required when approving large/emergency-over-limit spends' })
  @IsOptional()
  @IsString()
  reauthToken?: string;
}

export class RejectSpendDto {
  @ApiProperty({ example: 'Chưa đúng kế hoạch chi tiêu tháng này' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do từ chối yêu cầu.' })
  @MaxLength(500)
  comment!: string;
}

