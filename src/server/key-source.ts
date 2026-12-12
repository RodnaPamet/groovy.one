import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

// A dangling symlink is still an existing source. Do not silently replace it.
async function exists(file: string) {
  try {
    await lstat(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return false;
  }
}

function inside(directory: string, file: string) {
  const segment = relative(directory, file);
  return !isAbsolute(segment) && segment.split(sep)[0] !== "..";
}

async function readKey(file: string, external: boolean): Promise<Buffer> {
  // Check and read the same descriptor. Never block waiting on a named pipe.
  const handle = await open(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const metadata = await handle.stat();
    if (!metadata.isFile() || metadata.nlink !== 1) {
      throw new Error(
        "The master key must be a regular file with no other links.",
      );
    }
    if (external && process.platform !== "win32") {
      const mode = metadata.mode & 0o7777;
      if (
        (mode !== 0o400 && mode !== 0o600) ||
        metadata.uid !== process.geteuid!()
      ) {
        throw new Error(
          "GROOVY_MASTER_KEY_FILE must belong to this user with mode 0400 or 0600.",
        );
      }
    }
    const key = Buffer.alloc(32);
    const { bytesRead } = await handle.read(key, 0, key.length, 0);
    if (bytesRead !== key.length || metadata.size !== key.length) {
      throw new Error(
        external
          ? "GROOVY_MASTER_KEY_FILE must contain exactly 32 bytes."
          : "Invalid demo master.key",
      );
    }
    return key;
  } finally {
    await handle.close();
  }
}

export async function loadKey(directory: string): Promise<Buffer> {
  const file = join(directory, "master.key");
  const configured = process.env.GROOVY_MASTER_KEY_FILE;
  const local = await exists(file);
  if (configured !== undefined) {
    if (local)
      throw new Error(
        "Both GROOVY_MASTER_KEY_FILE and a local master.key are present.",
      );
    if (!isAbsolute(configured) || resolve(configured) !== configured) {
      throw new Error(
        "GROOVY_MASTER_KEY_FILE must be an absolute, normalized path.",
      );
    }
    const root = await realpath(process.cwd());
    const data = await realpath(directory);
    if (
      inside(root, configured) ||
      inside(data, configured) ||
      dirname(configured).toLowerCase().split(sep).includes("public")
    ) {
      throw new Error(
        "GROOVY_MASTER_KEY_FILE must be outside the project, data and public directories.",
      );
    }
    if ((await realpath(configured)) !== configured) {
      throw new Error("GROOVY_MASTER_KEY_FILE must not use symbolic links.");
    }
    return readKey(configured, true);
  }

  if (local) return readKey(file, false);
  // Only provision a local demo root on a fresh cluster. A lost key needs recovery.
  if (await exists(join(directory, "pgdata", "PG_VERSION"))) {
    throw new Error(
      "Restore the demo master.key before opening this database.",
    );
  }
  const key = randomBytes(32);
  await writeFile(file, key, { flag: "wx", mode: 0o600 });
  return key;
}
