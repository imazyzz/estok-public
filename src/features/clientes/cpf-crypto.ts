import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { getCpfKey } from "@/lib/env";

// Uma chave mestra, duas subchaves (cifra e índice) para não reutilizar a mesma chave em dois usos.
const IV_BYTES = 12;
const TAG_BYTES = 16;
const subkey = (info: string) => Buffer.from(hkdfSync("sha256", getCpfKey(), "", info, 32));

/** Índice determinístico (HMAC-SHA256) só para garantir CPF único sem guardar o CPF. */
export const cpfHash = (cpf: string) => createHmac("sha256", subkey("cpf-index")).update(cpf).digest("hex");

/** AES-256-GCM; formato `v1.iv.tag.texto` em base64url. */
export function encryptCpf(cpf: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", subkey("cpf-cipher"), iv);
  const body = Buffer.concat([cipher.update(cpf, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), body].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptCpf(value: string): string {
  const [version, iv, tag, body] = value.split(".");
  if (version !== "v1" || !iv || !tag || !body) throw new Error("Unsupported CPF ciphertext");
  const ivBytes = Buffer.from(iv, "base64url");
  const tagBytes = Buffer.from(tag, "base64url");
  // GCM aceita tags curtas; exigir o tamanho cheio evita autenticação enfraquecida.
  if (ivBytes.length !== IV_BYTES || tagBytes.length !== TAG_BYTES) throw new Error("Unsupported CPF ciphertext");
  const decipher = createDecipheriv("aes-256-gcm", subkey("cpf-cipher"), ivBytes, { authTagLength: TAG_BYTES });
  decipher.setAuthTag(tagBytes);
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}
