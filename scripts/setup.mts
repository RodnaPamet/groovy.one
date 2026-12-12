import { mkdir, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { digest, newToken } from "../src/server/credentials";

const directory = resolve(process.env.GROOVY_DATA_DIR || ".data");
await mkdir(directory, { recursive: true, mode: 0o700 });
const code = newToken();
const record = { hash: digest(code), expiresAt: Date.now() + 30 * 60 * 1000 };

// Publish the complete record in one step, including when replacing an older
// code. A new inode preserves private permissions even if the old file lacked them.
const temporary = join(directory, ".setup-" + randomUUID());
await writeFile(temporary, JSON.stringify(record) + "\n", { mode: 0o600, flag: "wx" });
await rename(temporary, join(directory, "setup.json"));

console.log("Open groovy.one on localhost and enter this one-time setup code within 30 minutes.");
console.log(code);
console.log("Keep it private. Running setup again replaces this code.");
