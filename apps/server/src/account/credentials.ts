import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';

const keyLength = 32;

export function normalizeEmail(value: unknown) {
  if (typeof value !== 'string') throw new BadRequestException('Email không hợp lệ.');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
    throw new BadRequestException('Email không hợp lệ.');
  }
  return email;
}

export function normalizeDisplayName(value: unknown) {
  if (typeof value !== 'string') throw new BadRequestException('Tên hiển thị không hợp lệ.');
  const name = value.normalize('NFC').trim();
  const length = Array.from(name).length;
  if (length < 2 || length > 32 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    throw new BadRequestException('Tên hiển thị phải có từ 2 đến 32 ký tự.');
  }
  return name;
}

export function validatePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
    throw new BadRequestException('Mật khẩu phải có từ 8 đến 128 ký tự.');
  }
  return value;
}

function passwordKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await passwordKey(password, salt);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const match = /^scrypt\$([0-9a-f]{32})\$([0-9a-f]{64})$/.exec(stored);
  if (!match) return false;
  const [, salt, key] = match;
  return timingSafeEqual(await passwordKey(password, Buffer.from(salt, 'hex')), Buffer.from(key, 'hex'));
}

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}
