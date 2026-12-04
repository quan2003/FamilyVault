import { Injectable, InternalServerErrorException, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { Keypair } from '@stellar/stellar-sdk';

export interface EncryptedKeyPayload {
  stellarPublicKey: string;
  encryptedSecretKey: string;
  encryptedDek: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

@Injectable()
export class CustodialKmsService {
  private readonly masterKey: Buffer;

  constructor(private readonly configService: ConfigService) {
    const hex = this.configService.get<string>('MASTER_KEY_ENCRYPTION_KEY');
    if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new InternalServerErrorException(
        'MASTER_KEY_ENCRYPTION_KEY must be configured as a 64-character hex string outside the database.',
      );
    }
    this.masterKey = Buffer.from(hex, 'hex');
  }

  /**
   * Generates a new Stellar Testnet Ed25519 keypair and encrypts its secret seed
   * using AES-256-GCM envelope encryption (per-record DEK wrapped by external Master Key).
   * Note: This is a Custodial Demo KMS; the secret key is never returned to clients.
   */
  generateEncryptedTestnetKeypair(): EncryptedKeyPayload {
    const keypair = Keypair.random();
    const secret = keypair.secret();
    const dek = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const kekIv = crypto.randomBytes(12);

    try {
      const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv);
      const encryptedSecret = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
      const authTag = cipher.getAuthTag();

      const kekCipher = crypto.createCipheriv('aes-256-gcm', this.masterKey, kekIv);
      const wrappedDek = Buffer.concat([kekCipher.update(dek), kekCipher.final()]);
      const kekTag = kekCipher.getAuthTag();

      return {
        stellarPublicKey: keypair.publicKey(),
        encryptedSecretKey: encryptedSecret.toString('hex'),
        encryptedDek: `${kekIv.toString('hex')}:${wrappedDek.toString('hex')}:${kekTag.toString('hex')}`,
        iv: iv.toString('hex'),
        authTag: authTag.toString('hex'),
        keyVersion: 1,
      };
    } finally {
      dek.fill(0);
    }
  }

  /**
   * Decrypts a stored Stellar secret key strictly inside memory for signing.
   * Callers must not log or serialize the returned Keypair secret.
   */
  decryptToKeypair(payload: Omit<EncryptedKeyPayload, 'stellarPublicKey' | 'keyVersion'>): Keypair {
    const parts = payload.encryptedDek.split(':');
    if (parts.length !== 3) {
      throw new InternalServerErrorException('Invalid wrapped DEK format');
    }
    const [kekIvHex, wrappedDekHex, kekTagHex] = parts;
    const kekIv = Buffer.from(kekIvHex, 'hex');
    const wrappedDek = Buffer.from(wrappedDekHex, 'hex');
    const kekTag = Buffer.from(kekTagHex, 'hex');

    const dekDecipher = crypto.createDecipheriv('aes-256-gcm', this.masterKey, kekIv);
    dekDecipher.setAuthTag(kekTag);
    const dek = Buffer.concat([dekDecipher.update(wrappedDek), dekDecipher.final()]);

    try {
      const iv = Buffer.from(payload.iv, 'hex');
      const authTag = Buffer.from(payload.authTag, 'hex');
      const encryptedSecret = Buffer.from(payload.encryptedSecretKey, 'hex');

      const decipher = crypto.createDecipheriv('aes-256-gcm', dek, iv);
      decipher.setAuthTag(authTag);
      const secretBuf = Buffer.concat([decipher.update(encryptedSecret), decipher.final()]);
      const kp = Keypair.fromSecret(secretBuf.toString('utf8'));
      secretBuf.fill(0);
      return kp;
    } finally {
      dek.fill(0);
    }
  }
}

@Module({
  providers: [CustodialKmsService],
  exports: [CustodialKmsService],
})
export class CryptoModule {}

