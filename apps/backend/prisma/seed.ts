import {
  PrismaClient,
  LocationRegion,
  SubFundCategory,
  VaultBackingType,
  VaultStatus,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { Keypair } from '@stellar/stellar-sdk';

const prisma = new PrismaClient();

function encryptTestnetSecretForSeed(secretKey: string, masterKeyHex: string) {
  const masterKey = Buffer.from(masterKeyHex, 'hex');
  if (masterKey.length !== 32) {
    throw new Error('MASTER_KEY_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)');
  }
  const dek = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv);
  const encryptedSecret = Buffer.concat([cipher.update(secretKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Wrap DEK with master key (AES-256-GCM)
  const kekIv = crypto.randomBytes(12);
  const kekCipher = crypto.createCipheriv('aes-256-gcm', masterKey, kekIv);
  const wrappedDek = Buffer.concat([kekCipher.update(dek), kekCipher.final()]);
  const kekTag = kekCipher.getAuthTag();

  return {
    encryptedSecretKey: encryptedSecret.toString('hex'),
    encryptedDek: `${kekIv.toString('hex')}:${wrappedDek.toString('hex')}:${kekTag.toString('hex')}`,
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
  };
}

async function ensureCustodialKey(ownerType: 'USER' | 'VAULT', ownerId: string, masterKeyHex: string): Promise<string> {
  const existing = await prisma.custodialKey.findUnique({
    where: { ownerType_ownerId: { ownerType, ownerId } },
  });
  if (existing) {
    return existing.stellarPublicKey;
  }
  const kp = Keypair.random();
  const enc = encryptTestnetSecretForSeed(kp.secret(), masterKeyHex);
  await prisma.custodialKey.create({
    data: {
      ownerType,
      ownerId,
      stellarPublicKey: kp.publicKey(),
      encryptedSecretKey: enc.encryptedSecretKey,
      encryptedDek: enc.encryptedDek,
      iv: enc.iv,
      authTag: enc.authTag,
      keyVersion: 1,
      isFundedTestnet: false,
      trustlineConfigured: false,
    },
  });
  return kp.publicKey();
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'SECURITY GUARD: Refusing to seed synthetic demo credentials when NODE_ENV=production.',
    );
  }

  const masterKeyHex =
    process.env.MASTER_KEY_ENCRYPTION_KEY ??
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  const demoPasswordHash = await bcrypt.hash('FamilyVault@2026', 12);

  // 1. Synthetic Users (Matches Figma personas: Anh Minh, Mẹ, Bố, Em Lan)
  const usersSpec = [
    {
      phoneNumber: '0900000001',
      email: 'anhminh.demo@familyvault.local',
      fullName: 'Anh Minh',
      locationRegion: LocationRegion.OVERSEAS,
      displayRole: 'Người đóng góp chính',
      isPrimaryContributor: true,
      canContribute: true,
      canRequestSpend: false,
      canApprove: true,
      canEmergencySpend: true,
      canManageMembers: true,
    },
    {
      phoneNumber: '0900000002',
      email: 'me.demo@familyvault.local',
      fullName: 'Mẹ',
      locationRegion: LocationRegion.VN,
      displayRole: 'Mẹ',
      isPrimaryContributor: false,
      canContribute: false,
      canRequestSpend: true,
      canApprove: true,
      canEmergencySpend: true,
      canManageMembers: false,
    },
    {
      phoneNumber: '0900000003',
      email: 'bo.demo@familyvault.local',
      fullName: 'Bố',
      locationRegion: LocationRegion.VN,
      displayRole: 'Bố',
      isPrimaryContributor: false,
      canContribute: false,
      canRequestSpend: true,
      canApprove: true,
      canEmergencySpend: false,
      canManageMembers: false,
    },
    {
      phoneNumber: '0900000004',
      email: 'emlan.demo@familyvault.local',
      fullName: 'Em Lan',
      locationRegion: LocationRegion.VN,
      displayRole: 'Em Lan',
      isPrimaryContributor: false,
      canContribute: false,
      canRequestSpend: true,
      canApprove: false,
      canEmergencySpend: false,
      canManageMembers: false,
    },
  ];

  const userMap = new Map<string, string>();
  for (const spec of usersSpec) {
    const user = await prisma.user.upsert({
      where: { email: spec.email },
      update: { fullName: spec.fullName, locationRegion: spec.locationRegion },
      create: {
        phoneNumber: spec.phoneNumber,
        email: spec.email,
        fullName: spec.fullName,
        passwordHash: demoPasswordHash,
        locationRegion: spec.locationRegion,
        elderLargeFont: spec.fullName === 'Mẹ' || spec.fullName === 'Bố',
      },
    });
    await ensureCustodialKey('USER', user.id, masterKeyHex);
    userMap.set(spec.phoneNumber, user.id);
  }

  const creatorId = userMap.get('0900000001')!;

  // 2. Synthetic Family Vault ("Nhà Lan") - idempotent lookup by deterministic invite/name
  let vault = await prisma.familyVault.findFirst({
    where: { name: 'Nhà Lan', createdByUserId: creatorId },
  });

  if (!vault) {
    const vaultId = crypto.randomUUID();
    const vaultPublicKey = await ensureCustodialKey('VAULT', vaultId, masterKeyHex);
    vault = await prisma.familyVault.create({
      data: {
        id: vaultId,
        name: 'Nhà Lan',
        createdByUserId: creatorId,
        stellarVaultPublicKey: vaultPublicKey,
        sorobanContractId: 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER',
        contractVersion: '1.0.0-demo',
        backingType: VaultBackingType.SIMULATED_OFFCHAIN_DEMO,
        status: VaultStatus.ACTIVE,
      },
    });
  }

  // 3. Vault Members (idempotent upsert)
  for (const spec of usersSpec) {
    const userId = userMap.get(spec.phoneNumber)!;
    await prisma.vaultMember.upsert({
      where: { vaultId_userId: { vaultId: vault.id, userId } },
      update: {},
      create: {
        vaultId: vault.id,
        userId,
        displayRole: spec.displayRole,
        isPrimaryContributor: spec.isPrimaryContributor,
        canContribute: spec.canContribute,
        canRequestSpend: spec.canRequestSpend,
        canApprove: spec.canApprove,
        canEmergencySpend: spec.canEmergencySpend,
        canManageMembers: spec.canManageMembers,
      },
    });
  }

  // 4. Vault Rules (OD-03, OD-05, OD-08 confirmed defaults)
  await prisma.vaultRule.upsert({
    where: { vaultId: vault.id },
    update: {},
    create: {
      vaultId: vault.id,
      perTxLimitVnd: 500000n,
      familyMonthlyLimitVnd: 10000000n,
      emergencyPerTxLimitVnd: 10000000n,
      emergencyMonthlyLimitVnd: 10000000n,
      largeSpendThresholdVnd: 5000000n,
      approvalTtlHours: 24,
      accountingTimezone: 'Asia/Ho_Chi_Minh',
      version: 1,
    },
  });

  // 5. 5 Sub-funds (Total = 38.450.000 VND matching Figma Trang chủ)
  const subFundsSpec: Array<{
    category: SubFundCategory;
    name: string;
    balanceVnd: bigint;
    targetAmountVnd: bigint | null;
    monthlyLimitVnd: bigint | null;
    defaultAllocationPct: number;
  }> = [
    {
      category: SubFundCategory.LIVING,
      name: 'Sinh hoạt',
      balanceVnd: 9800000n,
      targetAmountVnd: null,
      monthlyLimitVnd: 10000000n,
      defaultAllocationPct: 25,
    },
    {
      category: SubFundCategory.EDUCATION,
      name: 'Giáo dục',
      balanceVnd: 8200000n,
      targetAmountVnd: null,
      monthlyLimitVnd: null,
      defaultAllocationPct: 25,
    },
    {
      category: SubFundCategory.HEALTHCARE,
      name: 'Chăm sóc sức khỏe',
      balanceVnd: 11500000n,
      targetAmountVnd: 15000000n,
      monthlyLimitVnd: 10000000n,
      defaultAllocationPct: 35,
    },
    {
      category: SubFundCategory.EMERGENCY,
      name: 'Khẩn cấp',
      balanceVnd: 6000000n,
      targetAmountVnd: null,
      monthlyLimitVnd: null,
      defaultAllocationPct: 15,
    },
    {
      category: SubFundCategory.SAVINGS,
      name: 'Tích lũy dài hạn',
      balanceVnd: 2950000n,
      targetAmountVnd: null,
      monthlyLimitVnd: null,
      defaultAllocationPct: 0,
    },
  ];

  for (const sf of subFundsSpec) {
    await prisma.subFund.upsert({
      where: { vaultId_category: { vaultId: vault.id, category: sf.category } },
      update: {},
      create: {
        vaultId: vault.id,
        category: sf.category,
        name: sf.name,
        isActive: true,
        balanceVnd: sf.balanceVnd,
        lockedPendingVnd: 0n,
        targetAmountVnd: sf.targetAmountVnd,
        monthlyLimitVnd: sf.monthlyLimitVnd,
        defaultAllocationPct: sf.defaultAllocationPct,
      },
    });
  }

  // 6. Sample Invite Code (idempotent)
  await prisma.vaultInvitation.upsert({
    where: { inviteCode: 'NHALAN-4821' },
    update: {},
    create: {
      vaultId: vault.id,
      invitedByUserId: creatorId,
      inviteCode: 'NHALAN-4821',
      proposedPermissions: {
        canContribute: false,
        canRequestSpend: true,
        canApprove: true,
        canEmergencySpend: false,
      },
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  });

  // 7. Synthetic Simulated FX Quotes
  const existingQuoteCount = await prisma.fxQuote.count();
  if (existingQuoteCount === 0) {
    const now = new Date();
    const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    await prisma.fxQuote.createMany({
      data: [
        { sourceCurrency: 'JPY', targetCurrency: 'VND', fxRate: '168.000000', feeAmountVnd: 0n, isSimulated: true, quotedAt: now, expiresAt: expires },
        { sourceCurrency: 'USD', targetCurrency: 'VND', fxRate: '25400.000000', feeAmountVnd: 0n, isSimulated: true, quotedAt: now, expiresAt: expires },
        { sourceCurrency: 'VND', targetCurrency: 'VND', fxRate: '1.000000', feeAmountVnd: 0n, isSimulated: true, quotedAt: now, expiresAt: expires },
      ],
    });
  }

  // 8. Sync Stellar Deployment Registry into contract_deployments (v2 + v3 if present in env)
  const assetIssuer = process.env.FVND_ISSUER_PUBLIC_KEY ?? '';
  const sacContractId = process.env.FVND_SAC_CONTRACT_ID ?? '';
  if (assetIssuer && sacContractId) {
    const deployments = [
      {
        version: '2.0.0',
        contractId: process.env.FAMILY_VAULT_V2_CONTRACT_ID,
        deployTxHash: '6b68ab3905d3408ae6b39d39e2b965f99ae66d87bbe482286d685e14b88065be',
        isActive: false,
      },
      {
        version: '3.0.0',
        contractId: process.env.FAMILY_VAULT_V3_CONTRACT_ID || process.env.FAMILY_VAULT_CONTRACT_ID,
        deployTxHash: '874d67f06d76b3e516d13a62068b80337df25df7fe11931fd016551aea45b298',
        isActive: true,
      },
    ];
    for (const d of deployments) {
      if (!d.contractId || !d.contractId.startsWith('C')) continue;
      await prisma.contractDeployment.upsert({
        where: { contractId: d.contractId },
        update: { isActive: d.isActive },
        create: {
          contractName: 'FamilyVaultContract',
          version: d.version,
          contractId: d.contractId,
          assetCode: process.env.FVND_ASSET_CODE ?? 'FVND',
          assetIssuer,
          sacContractId,
          deployTxHash: d.deployTxHash,
          isActive: d.isActive,
        },
      });
    }
  }

  console.log(`Seeded FamilyVault synthetic demo data: Vault="${vault.name}" (${vault.id}), Users=${usersSpec.length}`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

