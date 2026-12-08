import { Controller, Get, Module, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import { CryptoModule } from '../crypto/custodial-kms.service';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { BlockchainService } from './blockchain.service';
import { ReconciliationService } from './reconciliation.service';
import { ReconciliationWorkerService } from './reconciliation.worker';

@ApiTags('Blockchain')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, VaultMemberGuard)
@Controller('vaults/:vaultId/blockchain')
export class BlockchainController {
  constructor(
    private readonly reconciliationService: ReconciliationService,
    private readonly blockchainService: BlockchainService,
    private readonly reconciliationWorker: ReconciliationWorkerService,
  ) {}

  @Get('status')
  @ApiOperation({ summary: 'Get Stellar Testnet, Soroban state, Vault Multisig 2/3 & 3-way reconciliation status' })
  async getStatus(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    const status = await this.reconciliationService.getVaultBlockchainStatus(vaultId);
    if (!status) return null;
    return {
      ...status,
      workerStatus: this.reconciliationWorker.getWorkerStats(),
    };
  }

  @Post('reconcile')
  @ApiOperation({ summary: 'Trigger reconciliation & 24h expiry settlement for Testnet transactions' })
  async reconcile(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @CurrentUser() user: JwtUserPayload,
  ) {
    const rec = await this.reconciliationService.reconcileVaultPendingRecords(vaultId, user.sub);
    const expired = await this.reconciliationService.settleExpiredProposalsForVault(vaultId);
    return { ...rec, ...expired };
  }

  @Post('sync-multisig')
  @ApiOperation({ summary: 'Synchronize Stellar Vault Account 2/3 native multisig signers & thresholds on Horizon' })
  syncMultisig(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    return this.blockchainService.configureVaultMultisigOnChain(vaultId);
  }
}

@Module({
  imports: [CryptoModule],
  controllers: [BlockchainController],
  providers: [BlockchainService, ReconciliationService, ReconciliationWorkerService],
  exports: [BlockchainService, ReconciliationService, ReconciliationWorkerService],
})
export class BlockchainModule {}
