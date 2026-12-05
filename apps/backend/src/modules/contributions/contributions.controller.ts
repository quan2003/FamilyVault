import {
  Body,
  Controller,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import {
  RequireVaultPermissions,
  VaultMemberGuard,
} from '../../common/guards/vault-member.guard';
import { CreateContributionDto, CreateFxQuoteDto } from './contributions.dto';
import { ContributionsService } from './contributions.service';

@ApiTags('Contributions & FX Simulation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, VaultMemberGuard)
@Controller('vaults/:vaultId')
export class ContributionsController {
  constructor(private readonly contributionsService: ContributionsService) {}

  @Post('fx-quote')
  @RequireVaultPermissions('canContribute')
  @ApiOperation({ summary: 'Create a 5-minute simulated FX quote (JPY/USD/VND -> VND / FVND)' })
  createFxQuote(@Body() dto: CreateFxQuoteDto) {
    return this.contributionsService.createFxQuote(dto);
  }

  @Post('contributions')
  @RequireVaultPermissions('canContribute')
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 key' })
  @ApiOperation({
    summary: 'Confirm contribution, transfer FVND SAC on Stellar Testnet & update sub-funds',
  })
  createContribution(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: CreateContributionDto,
  ) {
    return this.contributionsService.createContribution(
      user.sub,
      vaultId,
      idempotencyKey,
      dto,
    );
  }
}

