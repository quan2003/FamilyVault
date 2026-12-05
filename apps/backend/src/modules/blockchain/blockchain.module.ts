import { Controller, Get, Module, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import { CryptoModule } from '../crypto/custodial-kms.service';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { BlockchainService } from './blockchain.service';
import { ReconciliationService } from './reconciliation.service';

@ApiTags('Blockchain')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, VaultMemberGuard)
@Controller('vaults/:vaultId/blockchain')
export class BlockchainController {
  constructor(private readonly reconciliationService: ReconciliationService) {}

  @Get('status')
  @ApiOperation({ summary: 'Get Stellar Testnet, Soroban state & 3-way reconciliation status' })
  getStatus(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    return this.reconciliationService.getVaultBlockchainStatus(vaultId);
  }

  @Post('reconcile')
  @ApiOperation({ summary: 'Trigger reconciliation for pending or interrupted Testnet transactions' })
  reconcile(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @CurrentUser() user: JwtUserPayload,
  ) {
    return this.reconciliationService.reconcileVaultPendingRecords(vaultId, user.sub);
  }
}

@Module({
  imports: [CryptoModule],
  controllers: [BlockchainController],
  providers: [BlockchainService, ReconciliationService],
  exports: [BlockchainService, ReconciliationService],
})
export class BlockchainModule {}
