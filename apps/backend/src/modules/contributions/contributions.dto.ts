import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AllocationMode, CurrencyCode } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateFxQuoteDto {
  @ApiProperty({ enum: CurrencyCode, example: CurrencyCode.JPY })
  @IsEnum(CurrencyCode)
  sourceCurrency!: CurrencyCode;

  @ApiProperty({
    example: '25000',
    description: 'Số tiền gốc bằng số nguyên (JPY/VND nguyên hoặc USD cents/nguyên tùy đơn vị)',
  })
  @IsString()
  @Matches(/^[1-9][0-9]*$/, { message: 'Số tiền đóng góp phải là số nguyên dương.' })
  sourceAmount!: string;
}

export class AllocationItemDto {
  @ApiProperty()
  @IsUUID()
  subFundId!: string;

  @ApiPropertyOptional({ example: 25 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  pct?: number;

  @ApiPropertyOptional({ example: '1050000' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/)
  vndAmount?: string;
}

export class CreateContributionDto {
  @ApiProperty()
  @IsUUID()
  @IsNotEmpty()
  fxQuoteId!: string;

  @ApiProperty({ example: '25000' })
  @IsString()
  @Matches(/^[1-9][0-9]*$/)
  sourceAmount!: string;

  @ApiProperty({ enum: AllocationMode, example: AllocationMode.DEFAULT_RATIO })
  @IsEnum(AllocationMode)
  allocationMode!: AllocationMode;

  @ApiPropertyOptional({ type: [AllocationItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AllocationItemDto)
  allocations?: AllocationItemDto[];
}

