import { ConfigService } from '@nestjs/config';
import { CustodialKmsService } from './custodial-kms.service';

describe('CustodialKmsService', () => {
  const validMasterHex = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

  const makeConfigService = (value: string | undefined) =>
    ({
      get: jest.fn((key: string) => (key === 'MASTER_KEY_ENCRYPTION_KEY' ? value : undefined)),
    }) as unknown as ConfigService;

  it('rejects missing or malformed MASTER_KEY_ENCRYPTION_KEY', () => {
    expect(() => new CustodialKmsService(makeConfigService(undefined))).toThrow();
    expect(() => new CustodialKmsService(makeConfigService('short_key'))).toThrow();
  });

  it('encrypts Stellar secret with AES-256-GCM envelope and round-trips to matching public key', () => {
    const kms = new CustodialKmsService(makeConfigService(validMasterHex));
    const encrypted = kms.generateEncryptedTestnetKeypair();

    expect(encrypted.stellarPublicKey).toMatch(/^G[A-Z2-7]{55}$/);
    expect(encrypted.encryptedSecretKey).not.toContain('S');
    expect(encrypted.encryptedDek.split(':')).toHaveLength(3);

    const decryptedKeypair = kms.decryptToKeypair({
      encryptedSecretKey: encrypted.encryptedSecretKey,
      encryptedDek: encrypted.encryptedDek,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
    });

    expect(decryptedKeypair.publicKey()).toBe(encrypted.stellarPublicKey);
  });

  it('throws when ciphertext or authTag is tampered with', () => {
    const kms = new CustodialKmsService(makeConfigService(validMasterHex));
    const encrypted = kms.generateEncryptedTestnetKeypair();
    const tamperedTag = encrypted.authTag.replace(/^[0-9a-f]/, (c) => (c === '0' ? '1' : '0'));

    expect(() =>
      kms.decryptToKeypair({
        encryptedSecretKey: encrypted.encryptedSecretKey,
        encryptedDek: encrypted.encryptedDek,
        iv: encrypted.iv,
        authTag: tamperedTag,
      }),
    ).toThrow();
  });
});

