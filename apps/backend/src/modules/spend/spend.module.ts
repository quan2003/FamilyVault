import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BlockchainModule } from '../blockchain/blockchain.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SpendController } from './spend.controller';
import { SpendService } from './spend.service';

@Module({
  imports: [AuthModule, BlockchainModule, NotificationsModule],
  controllers: [SpendController],
  providers: [SpendService],
  exports: [SpendService],
})
export class SpendModule {}

