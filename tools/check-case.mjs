// Fails when two tracked modules or folders differ only in letter case once the extension is dropped, such as
// Tile.tsx and tile.ts: on a case-insensitive file system (macOS, Windows) an import of one resolves to the other.
import {execFileSync} from 'node:child_process';

const git = args => execFileSync('git', args, {encoding: 'utf8'});
const root = git(['rev-parse', '--show-toplevel']).trim();
const module = /\.(?:[cm]?[jt]s|[jt]sx)$/;
// Folders are compared with folders and modules with modules: an import tries a file before a folder of that name.
const folders = new Set();
const modules = new Set();
for (const file of git(['-C', root, 'ls-files', '-z']).split('\0').filter(Boolean)) {
  const parts = file.split('/');
  for (let depth = 1; depth < parts.length; depth++) folders.add(parts.slice(0, depth).join('/'));
  if (module.test(file)) modules.add(file.replace(module, ''));
}
const clashes = [];
for (const paths of [folders, modules]) {
  const seen = new Map();
  for (const path of paths) {
    const other = seen.get(path.toLowerCase());
    if (other === undefined) seen.set(path.toLowerCase(), path);
    else if (other !== path) clashes.push(`${other} and ${path}`);
  }
}
if (clashes.length > 0) {
  console.error(`Paths that differ only in case:\n${clashes.map(pair => `  ${pair}`).join('\n')}`);
  process.exit(1);
}
