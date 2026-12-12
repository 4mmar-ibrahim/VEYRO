import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const CIPHER_ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function deriveKey32Bytes(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

export function maskVin(rawVin: string): string {
  const clean = rawVin.trim().toUpperCase();
  if (!clean) return "";
  if (clean.includes("*")) {
    return clean;
  }
  if (clean.length <= 8) {
    const tail = clean.slice(-4);
    return `****-${tail}`;
  }
  const head = clean.slice(0, 4);
  const tail = clean.slice(-4);
  return `${head}-****-${tail}`;
}

export function encryptVin(rawVin: string, encryptionSecret: string): string {
  return encryptPrivateText(rawVin.trim().toUpperCase(), encryptionSecret);
}

export function encryptPrivateText(value: string, encryptionSecret: string): string {
  const key = deriveKey32Bytes(encryptionSecret);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(CIPHER_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptVin(
  payload: string,
  encryptionSecret: string,
): string {
  return decryptPrivateText(payload, encryptionSecret);
}

export function decryptPrivateText(payload: string, encryptionSecret: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Unsupported encrypted VIN envelope format.");
  }
  const [, ivHex, tagHex, dataHex] = parts;
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error("Malformed encrypted VIN payload.");
  }
  const key = deriveKey32Bytes(encryptionSecret);
  const decipher = createDecipheriv(
    CIPHER_ALGORITHM,
    key,
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function processVinInput(
  rawInput: string | undefined,
  encryptionSecret: string,
  existingMasked?: string | null,
  existingEncrypted?: string | null,
): {
  vinMasked: string | null;
  vinEncrypted: string | null;
} {
  const trimmed = rawInput?.trim().toUpperCase() ?? "";
  if (!trimmed) {
    return { vinMasked: null, vinEncrypted: null };
  }
  // If client sends back the unchanged masked VIN during an edit without replacing it,
  // preserve existing encrypted ciphertext without losing it.
  if (trimmed.includes("*")) {
    return {
      vinMasked: trimmed,
      vinEncrypted:
        existingMasked === trimmed ? (existingEncrypted ?? null) : null,
    };
  }

  return {
    vinMasked: maskVin(trimmed),
    vinEncrypted: encryptVin(trimmed, encryptionSecret),
  };
}
