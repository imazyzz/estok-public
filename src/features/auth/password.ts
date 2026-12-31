import "server-only";
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// OWASP: scrypt N=2^15, r=8, p=3. Os parâmetros ficam no hash para permitir subir o custo depois.
const N = 2 ** 15;
const R = 8;
const P = 3;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

// Limita scrypt simultâneos (cada um usa muita CPU e memória); excedentes esperam em fila FIFO.
const MAX_CONCURRENT = 2;
let running = 0;
const waiting: Array<() => void> = [];

async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  else running++;
  try {
    return await task();
  } finally {
    // Passa a vaga direto ao próximo da fila, sem decrementar.
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

// Tetos para o hash armazenado, que não deve poder exigir custo arbitrário.
const MAX_N = 2 ** 16;
const MAX_R = 8;
const MAX_P = 4;

function derive(password: string, salt: Buffer, length: number, options: ScryptOptions) {
  return limited(
    () =>
      new Promise<Buffer>((resolve, reject) =>
        scrypt(password.normalize("NFKC"), salt, length, { ...options, maxmem: 128 * options.N! * options.r! * 2 }, (error, key) =>
          error ? reject(error) : resolve(key),
        ),
      ),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, KEY_LENGTH, { N, r: R, p: P });
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join("$");
}

/** Falso para hash malformado; nunca lança por dado ruim. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !key) return false;
  const params = { N: Number(n), r: Number(r), p: Number(p) };
  const validN = Number.isInteger(params.N) && params.N >= 2 && params.N <= MAX_N && (params.N & (params.N - 1)) === 0;
  const validR = Number.isInteger(params.r) && params.r >= 1 && params.r <= MAX_R;
  const validP = Number.isInteger(params.p) && params.p >= 1 && params.p <= MAX_P;
  if (!validN || !validR || !validP) return false;
  const expected = Buffer.from(key, "base64");
  try {
    const actual = await derive(password, Buffer.from(salt, "base64"), expected.length, params);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
