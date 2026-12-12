import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

export const setupFiles = {
  initial: "setup.json",
  support: "support-setup.json",
  agency: "agency-setup.json",
} as const;
export const setupLifetimeMs = 30 * 60_000;

const sha256 = /^[0-9a-f]{64}$/;
const record = z.strictObject({
  hash: z.string().regex(sha256),
  expiresAt: z.int(),
});

// Re-read at both preparation and registration so an operator can rotate
// either code immediately. The enrollment transaction enforces single use.
export async function setupKind(
  directory: string,
  hash: string,
): Promise<keyof typeof setupFiles | null> {
  if (!sha256.test(hash)) return null;
  for (const kind of ["initial", "agency", "support"] as const) {
    let input: unknown;
    try {
      input = JSON.parse(
        await readFile(join(directory, setupFiles[kind]), "utf8"),
      );
    } catch {
      // Missing, unreadable or damaged files grant no access.
      continue;
    }
    const { data } = record.safeParse(input);
    const now = Date.now();
    if (
      data &&
      data.expiresAt > now &&
      data.expiresAt <= now + setupLifetimeMs &&
      timingSafeEqual(Buffer.from(data.hash), Buffer.from(hash))
    )
      return kind;
  }
  return null;
}
