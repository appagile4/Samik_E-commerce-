import { CryptoSecurityUtil } from './crypto-security.util';

describe('CryptoSecurityUtil', () => {
  it('hashes and verifies passwords with bcrypt without plaintext equality', async () => {
    const hash = await CryptoSecurityUtil.hashPassword('NepalPass@2026');
    expect(hash).not.toContain('NepalPass@2026');
    expect(await CryptoSecurityUtil.verifyPassword('NepalPass@2026', hash)).toBe(true);
    expect(await CryptoSecurityUtil.verifyPassword('WrongPass@2026', hash)).toBe(false);
  });

  it('produces and verifies constant-time HMAC digests for OTPs', () => {
    const secret = 'test-otp-hmac-secret-123456';
    const otp = CryptoSecurityUtil.generateNumericOtp(6);
    expect(otp).toMatch(/^\d{6}$/);
    const digest = CryptoSecurityUtil.hmacHash(`user@example.com:${otp}`, secret);
    expect(CryptoSecurityUtil.verifyHmacHash(`user@example.com:${otp}`, secret, digest)).toBe(true);
    expect(CryptoSecurityUtil.verifyHmacHash(`user@example.com:000000`, secret, digest)).toBe(
      false,
    );
  });

  it('encrypts and decrypts sensitive banking/secret payloads via AES-256-GCM', () => {
    const keySeed = 'example_32_byte_aes_encryption_key_12';
    const cipher = CryptoSecurityUtil.encryptSensitive('01234567890123', keySeed);
    expect(cipher).not.toContain('01234567890123');
    expect(CryptoSecurityUtil.decryptSensitive(cipher, keySeed)).toBe('01234567890123');
  });
});
