import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import * as path from 'path';
import { LoggerModule } from './common/logger/app-logger.service';
import { PrismaModule } from './modules/prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { CryptoModule } from './modules/crypto/custodial-kms.service';
import { AuditModule } from './modules/audit/audit.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { BlockchainModule } from './modules/blockchain/blockchain.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { VaultsModule } from './modules/vaults/vaults.module';
import { ContributionsModule } from './modules/contributions/contributions.module';
import { AttachmentsModule } from './modules/attachments/attachments.module';
import { SpendModule } from './modules/spend/spend.module';
import { TransfersModule } from './modules/transfers/transfers.module';
import { GovernanceModule } from './modules/governance/governance.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { MarketplaceModule } from './modules/marketplace/marketplace.module';
import { AdminModule } from './modules/admin/admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), '..', '..', '.env'),
      ],
    }),
    LoggerModule,
    PrismaModule,
    AuditModule,
    CryptoModule,
    HealthModule,
    AuthModule,
    UsersModule,
    BlockchainModule,
    NotificationsModule,
    VaultsModule,
    ContributionsModule,
    AttachmentsModule,
    SpendModule,
    TransfersModule,
    GovernanceModule,
    TransactionsModule,
    MarketplaceModule,
    AdminModule,
  ],
})
export class AppModule {}
