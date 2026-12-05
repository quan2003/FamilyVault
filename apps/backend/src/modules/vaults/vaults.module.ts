import { Module } from '@nestjs/common';
import { CryptoModule } from '../crypto/custodial-kms.service';
import { BlockchainModule } from '../blockchain/blockchain.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { VaultsController } from './vaults.controller';
import { VaultsService } from './vaults.service';

@Module({
  imports: [CryptoModule, BlockchainModule, NotificationsModule],
  controllers: [VaultsController],
  providers: [VaultsService, VaultMemberGuard],
  exports: [VaultsService],
})
export class VaultsModule {}

