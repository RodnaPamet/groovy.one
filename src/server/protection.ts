import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

// Local-only key hierarchy. A production deployment needs an external key store.
export function workspaceCrypto(root: Buffer, workspaceId: string) {
  if (root.length !== 32 || !workspaceId) throw new Error("Missing encryption context");
  const derive = (purpose: string) =>
    Buffer.from(hkdfSync("sha256", root, workspaceId, "groovy.one/v1/" + purpose, 32));
  const dataKey = derive("private-fields");
  const indexKey = derive("email-index");
  const aad = (row: string, field: string) => {
    if (!row || !field) throw new Error("Missing field context");
    return Buffer.from(JSON.stringify(["groovy.one", 1, workspaceId, row, field]));
  };

  return {
    seal(row: string, field: string, value: string) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", dataKey, iv);
      cipher.setAAD(aad(row, field));
      const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
      return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), body]);
    },

    open(row: string, field: string, envelope: Uint8Array) {
      if (envelope.length < 29 || envelope[0] !== 1) throw new Error("Invalid encrypted field");
      const decipher = createDecipheriv("aes-256-gcm", dataKey, envelope.subarray(1, 13));
      decipher.setAAD(aad(row, field));
      decipher.setAuthTag(envelope.subarray(13, 29));
      return Buffer.concat([decipher.update(envelope.subarray(29)), decipher.final()]).toString("utf8");
    },

    emailIndex(email: string) {
      const normalized = email.trim().toLowerCase();
      return normalized ? createHmac("sha256", indexKey).update(normalized).digest() : null;
    },
  };
}

export type WorkspaceCrypto = ReturnType<typeof workspaceCrypto>;
