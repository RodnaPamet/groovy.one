/**
 * Verify the pinned Inflect sources offline. Pass --upstream <checkout>
 * to compare against a clean upstream checkout and audit the host inventory.
 * Read-only. Never accepts changed hashes on the caller's behalf.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--upstream')) {
  console.error('Usage: node scripts/check-inflect-ui.mjs [--upstream <checkout>]');
  process.exit(2);
}
const upstream = args[1];
const lock = JSON.parse(readFileSync(join(root, 'docs/inflect/ui.lock.json'), 'utf8'));
const errors = [];
const localPaths = new Set();
const hostFolders = ['src/components/ui', 'src/components/layout', 'src/lib/hooks'];
const isHost = path => hostFolders.some(dir => path.startsWith(dir + '/')) && /\.tsx?$/.test(path);

function verify(base, path, expected, label) {
  if (!path || /^(?:\/|.*\\)/.test(path) || path.split('/').includes('..')) {
    errors.push('Invalid manifest path ' + path);
    return;
  }
  try {
    const file = join(base, path);
    if (!lstatSync(file).isFile()) throw new Error('expected regular file');
    const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
    if (actual !== expected) errors.push(label + ' changed ' + path + ' (SHA-256 ' + actual + ')');
  } catch (error) {
    errors.push(label + ' ' + path + ' — ' + error.message);
  }
}

// Include files that have not yet been added to Git. Ignore build artifacts.
function checkPackage(path) {
  for (const entry of readdirSync(join(root, path), { withFileTypes: true })) {
    const relative = path + '/' + entry.name;
    if (entry.name === 'node_modules' || entry.name.endsWith('.tsbuildinfo')) continue;
    if (entry.isDirectory()) checkPackage(relative);
    else if (!localPaths.has(relative)) errors.push('Untracked package file ' + relative);
  }
}

const upstreamPaths = new Set();
for (const file of lock.files) {
  const source = file.upstream ?? file.path;
  if (localPaths.has(file.path) || upstreamPaths.has(source)) errors.push('Duplicate path ' + file.path);
  localPaths.add(file.path);
  upstreamPaths.add(source);
  if (Object.hasOwn(lock.omitted, source)) errors.push('Also marked omitted ' + source);
  if (source.startsWith('packages/ui/') && (source !== file.path || file.upstreamSha256)) {
    errors.push('The neutral workspace must mirror the donor exactly ' + file.path);
  }
  if (file.upstreamSha256 && !file.adaptation) errors.push('Missing adaptation note ' + file.path);
  verify(root, file.path, file.sha256, 'Local');
  if (upstream) verify(upstream, source, file.upstreamSha256 ?? file.sha256, 'Upstream');
}
checkPackage('packages/ui');

if (upstream) {
  const git = (...argv) => execFileSync('git', ['-C', upstream, ...argv], { encoding: 'utf8' });
  const sha = git('rev-parse', 'HEAD').trim();
  if (sha !== lock.revision) errors.push('Upstream revision ' + sha + ' differs from ' + lock.revision);
  const candidates = new Set(
    git('ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', 'packages/ui', ...hostFolders)
      .split('\0').filter(path => path.startsWith('packages/ui/') || isHost(path))
  );
  for (const path of candidates) {
    if (!upstreamPaths.has(path) && !lock.omitted[path]) errors.push('Unclassified upstream file ' + path);
  }
  for (const path of Object.keys(lock.omitted)) {
    if (!isHost(path) || !candidates.has(path)) errors.push('Stale omission ' + path);
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  const count = [...upstreamPaths].filter(path => path.startsWith('packages/ui/')).length;
  const hosts = [...upstreamPaths].filter(isHost).length;
  console.log('Verified ' + localPaths.size + ' local files including ' + count + ' package files and ' +
    hosts + ' host sources' + (upstream ? ' against upstream' : '') + ' at ' + lock.revision + '.');
}
