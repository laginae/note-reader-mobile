const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
assert.equal(manifest.isDesktopOnly, false, 'manifest.json must set isDesktopOnly to false');
assert.equal(manifest.version, pkg.version);
assert.equal(manifest.version, lock.version);
assert.equal(manifest.version, lock.packages[''].version);
const core = lock.packages['node_modules/@laginae/note-reader-core'];
if (pkg.dependencies['@laginae/note-reader-core'] === 'file:../note-reader-core' && !process.env.CI) {
  // Local cross-repository development only. CI always requires a published, pinned revision.
  assert.equal(core.resolved, 'file:../note-reader-core');
  assert.equal(core.version, require('../../note-reader-core/package.json').version);
  assert.equal(core.version, require('../node_modules/@laginae/note-reader-core/package.json').version);
  require('../../note-reader-core/scripts/check-mobile-boundary.cjs').checkMobileBoundary();
} else {
  assert.match(core.resolved, /^git\+https:\/\/github\.com\/laginae\/note-reader-core\.git#[a-f0-9]{40}$/);
}

function sources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const target = path.join(dir, entry.name);
    return entry.isDirectory() ? sources(target) : /\.m?js$/.test(entry.name) ? [target] : [];
  });
}
const files = sources(path.join(root, 'src'));
files.push(path.join(root, 'main.js'));

const forbidden = [
  /require\(['"](?:node:)?(?:child_process|crypto|electron|fs|http|https|os|path|url)['"]\)/,
  /\bBuffer\b/,
  /\bprocess\./,
  /\bFileSystemAdapter\b/,
  /\(\?<=[^)]/,
  /\(\?<![^)]/,
];
const failures = [];

for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const pattern of forbidden) {
    if (pattern.test(source)) {
      failures.push(`${path.relative(root, file)} matched ${pattern}`);
    }
  }
}

if (failures.length) {
  throw new Error(`Mobile compatibility check failed:\n${failures.join('\n')}`);
}
console.log(`Mobile compatibility check passed for ${files.length} files.`);
