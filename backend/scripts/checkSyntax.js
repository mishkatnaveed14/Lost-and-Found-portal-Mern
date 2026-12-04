import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

function walk(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, results);
    } else {
      results.push(full);
    }
  }
  return results;
}

const allWorkspaceFiles = walk(rootDir);
const tsFiles = allWorkspaceFiles.filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));
if (tsFiles.length > 0) {
  console.error('Found remaining TypeScript files:\n' + tsFiles.join('\n'));
  process.exit(1);
}

const filesToScan = [
  ...walk(path.join(rootDir, 'backend')),
  ...walk(path.join(rootDir, 'frontend')),
];

const codeFiles = filesToScan.filter((f) => f.endsWith('.js') || f.endsWith('.jsx'));
let failures = 0;

for (const file of codeFiles) {
  const source = fs.readFileSync(file, 'utf8');
  const loader = file.endsWith('.jsx') ? 'jsx' : 'js';
  try {
    await esbuild.transform(source, {
      loader,
      sourcefile: file,
    });
  } catch (err) {
    failures += 1;
    console.error(`Syntax check failed in ${path.relative(rootDir, file)}:`, err.message);
  }
}

if (failures > 0) {
  process.exit(1);
}

console.log(`Syntax check passed for ${codeFiles.length} JS/JSX files with 0 TypeScript files.`);
