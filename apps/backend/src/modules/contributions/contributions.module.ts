import { Module } from '@nestjs/common';
import { BlockchainModule } from '../blockchain/blockchain.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { ContributionsController } from './contributions.controller';
import { ContributionsService } from './contributions.service';

@Module({
  imports: [BlockchainModule, NotificationsModule],
  controllers: [ContributionsController],
  providers: [ContributionsService, VaultMemberGuard],
  exports: [ContributionsService],
})
export class ContributionsModule {}

