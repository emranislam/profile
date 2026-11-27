// Builds workbridge-hostinger.zip: everything Hostinger's "Node.js Web App → upload files" needs,
// with the front end already built. Usage: npm run package
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'workbridge-hostinger.zip');
process.chdir(root);

execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
if (fs.existsSync(out)) fs.unlinkSync(out);
const files = ['package.json', 'package-lock.json', 'server', 'public', 'client', 'tailwind.config.js', '.env.example', 'README.md'];
execFileSync('zip', ['-r', '-q', out, ...files, '-x', '*.db', '*.db-*', '*/.DS_Store'], { stdio: 'inherit' });
console.log(`\nCreated ${path.relative(process.cwd(), out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB) — upload it in hPanel.`);
