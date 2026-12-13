import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";

const fieldsByPurpose = {
  records:
    /^(?:contact\.(?:name|email|company|phone|source|owner|notes)|opportunity\.title|company\.name|record\.payload|import\.receipt|preference\.payload)$/,
  integration:
    /^integration\.(?:(?:scenario|higgsfield|runway)\.(?:config|credentials\.[1-9]\d*)|runway\.task)$/,
  support: /^support\.reason$/,
};
export type Purpose = keyof typeof fieldsByPurpose;

export function encrypt(key: Buffer, context: Buffer, value: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(context);
  const body = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function decrypt(key: Buffer, context: Buffer, envelope: Uint8Array) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    envelope.subarray(0, 12),
  );
  decipher.setAAD(context);
  decipher.setAuthTag(envelope.subarray(12, 28));
  return Buffer.concat([
    decipher.update(envelope.subarray(28)),
    decipher.final(),
  ]);
}

// Global identity and the offline migration retain the original v1 format.
// Runtime workspace readers are constructed exclusively with a verified DEK.
export function workspaceCrypto(root: Buffer, workspaceId: string) {
  return fields(root, workspaceId, Buffer.from([1]));
}

export function recordCrypto(
  dek: Buffer,
  workspaceId: string,
  purpose: Purpose,
  generation: number,
) {
  if (!Object.hasOwn(fieldsByPurpose, purpose))
    throw Error("Unknown key purpose");
  if (
    !Number.isInteger(generation) ||
    generation < 1 ||
    generation > 2147483647
  )
    throw Error("Invalid key generation");
  const header = Buffer.alloc(5);
  header[0] = 2;
  header.writeUInt32BE(generation, 1);
  return fields(dek, workspaceId, header, purpose);
}

function fields(
  root: Buffer,
  workspaceId: string,
  header: Buffer,
  purpose?: Purpose,
) {
  if (root.length !== 32 || !workspaceId)
    throw new Error("Missing encryption context");
  const domain = purpose
    ? "groovy.one/v2/" + purpose + "/" + header.readUInt32BE(1) + "/"
    : "groovy.one/v1/";
  const derive = (label: string) =>
    Buffer.from(hkdfSync("sha256", root, workspaceId, domain + label, 32));
  const dataKey = derive("private-fields");
  const indexKey = derive("email-index");
  const aad = (row: string, field: string) => {
    if (!row || !field) throw new Error("Missing field context");
    if (purpose && !fieldsByPurpose[purpose].test(field))
      throw Error("Invalid field for key purpose");
    return Buffer.from(
      JSON.stringify(
        purpose
          ? [
              "groovy.one",
              2,
              workspaceId,
              purpose,
              header.readUInt32BE(1),
              row,
              field,
            ]
          : ["groovy.one", 1, workspaceId, row, field],
      ),
    );
  };

  return {
    seal(row: string, field: string, value: string) {
      return Buffer.concat([
        header,
        encrypt(dataKey, aad(row, field), Buffer.from(value)),
      ]);
    },
    open(row: string, field: string, envelope: Uint8Array) {
      if (
        envelope.length < header.length + 28 ||
        !header.equals(envelope.subarray(0, header.length))
      )
        throw new Error("Invalid encrypted field");
      return decrypt(
        dataKey,
        aad(row, field),
        envelope.subarray(header.length),
      ).toString("utf8");
    },
    scoped: purpose === "records",
    exactIndex(...parts: (string | boolean | number)[]) {
      if (purpose !== "records") throw Error("Invalid lookup purpose");
      return Buffer.concat([
        header,
        createHmac("sha256", derive("record-index"))
          .update(JSON.stringify(parts))
          .digest(),
      ]);
    },
    emailIndex(email: string) {
      if (purpose && purpose !== "records")
        throw Error("Invalid lookup purpose");
      const normalized = email.trim().toLowerCase();
      if (!normalized) return null;
      const digest = createHmac("sha256", indexKey).update(normalized).digest();
      return purpose ? Buffer.concat([header, digest]) : digest;
    },
  };
}

export type WorkspaceCrypto = ReturnType<typeof workspaceCrypto>;

export function verifyEmailIndex(
  crypto: WorkspaceCrypto,
  email: string,
  stored: Uint8Array | null,
) {
  const expected = crypto.emailIndex(email);
  if (expected ? !stored || !expected.equals(stored) : stored !== null)
    throw Error("Invalid contact index");
}
