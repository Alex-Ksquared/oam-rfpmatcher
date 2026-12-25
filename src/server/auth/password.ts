import "server-only";
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

const OPTIONS: ScryptOptions = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => scryptCb(password.normalize("NFKC"), salt, 32, OPTIONS, (e, key) => (e ? reject(e) : resolve(key))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await scrypt(password, salt)).toString("base64")}`;
}
/** Takes the same time whether or not the account has a password. */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const [, salt = "", key = ""] = (stored ?? "").split("$");
  const expected = key ? Buffer.from(key, "base64") : Buffer.alloc(32);
  const actual = await scrypt(password, salt ? Buffer.from(salt, "base64") : Buffer.alloc(16));
  return timingSafeEqual(actual, expected) && !!key;
}
