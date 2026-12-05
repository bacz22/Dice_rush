import { describe, expect, it } from 'vitest';
import { hashPassword, normalizeEmail, verifyPassword } from '../src/account/credentials';

describe('account credentials', () => {
  it('canonicalizes the address before looking up an account', () => {
    expect(normalizeEmail('  PERSON+RAIL@Example.Com  ')).toBe('person+rail@example.com');
    expect(() => normalizeEmail('name@invalid')).toThrow();
  });

  it('salts identical passwords and verifies only the original password', async () => {
    const password = 'mật khẩu riêng 42';
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    expect(first).not.toEqual(second);
    expect(first).not.toContain(password);
    expect(await verifyPassword(password, first)).toBe(true);
    expect(await verifyPassword(`${password}z`, first)).toBe(false);
    expect(await verifyPassword(password, 'invalid')).toBe(false);
  });
});
