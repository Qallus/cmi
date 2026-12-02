// Encryption for Yellow Bus passwords and secure notes: AES-256-GCM, a fresh
// IV each time, stored as v1:<iv>:<tag>:<ciphertext> (base64). Each value is
// tied to its tool and field (`context`), so ciphertext copied onto another
// row won't decrypt. Pure: the caller passes the key.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** YELLOW_BUS_KEY (32 bytes, base64) as a key, or null if missing or wrong size. */
export function parseKey(raw: string | undefined | null): Buffer | null {
  const s = (raw ?? "").trim();
  if (!/^[A-Za-z0-9+/]{43}=$/.test(s)) return null;
  const key = Buffer.from(s, "base64");
  return key.length === 32 ? key : null;
}

export function encryptSecret(plain: string, key: Buffer, context: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(context, "utf8"));
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), body.toString("base64")].join(":");
}

/** Throws if the key is wrong, the value was changed, or it belongs to another field. */
export function decryptSecret(stored: string, key: Buffer, context: string): string {
  const [v, iv, tag, body] = stored.split(":");
  const ivBuf = Buffer.from(iv ?? "", "base64");
  const tagBuf = Buffer.from(tag ?? "", "base64");
  if (v !== "v1" || ivBuf.length !== 12 || tagBuf.length !== 16 || body === undefined) throw new Error("Unreadable secret.");
  const d = createDecipheriv("aes-256-gcm", key, ivBuf, { authTagLength: 16 });
  d.setAAD(Buffer.from(context, "utf8"));
  d.setAuthTag(tagBuf);
  return Buffer.concat([d.update(Buffer.from(body, "base64")), d.final()]).toString("utf8");
}
