import {
  createHash,
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(nodeScrypt);
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_SALT_BYTES = 16;

export async function hashPassword(plainPassword: string): Promise<string> {
  const salt = randomBytes(SCRYPT_SALT_BYTES).toString("hex");
  const derived = (await scryptAsync(
    plainPassword,
    salt,
    SCRYPT_KEY_LENGTH,
  )) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  plainPassword: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  if (!storedHash || !storedHash.startsWith("scrypt$")) {
    return false;
  }
  const parts = storedHash.split("$");
  if (parts.length !== 3) {
    return false;
  }
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex || !/^[a-f0-9]{32}$/i.test(salt) || !/^[a-f0-9]{128}$/i.test(expectedHex)) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const derivedBuf = (await scryptAsync(
    plainPassword,
    salt,
    expectedBuf.length,
  )) as Buffer;
  if (derivedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(derivedBuf, expectedBuf);
}

export function generateOpaqueRefreshToken(sessionId: string): string {
  const secret = randomBytes(40).toString("base64url");
  return `${sessionId}.${secret}`;
}

export function extractSessionIdFromRefreshToken(
  refreshToken: string,
): string | null {
  const dotIdx = refreshToken.indexOf(".");
  if (dotIdx <= 0) return null;
  return refreshToken.slice(0, dotIdx);
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
