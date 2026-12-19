import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const vendorRoot = join(repoRoot, 'public/vendor');

test('vendor manifest covers every shipped asset with a matching SHA-256', () => {
  const manifest = JSON.parse(readFileSync(join(vendorRoot, 'vendor-manifest.json'), 'utf8'));
  const listed = new Set(['vendor-manifest.json']);
  for (const asset of manifest.assets) {
    assert.ok(asset.origin.startsWith('https://registry.npmjs.org/'));
    assert.ok(asset.version);
    assert.ok(asset.license);
    assert.ok(asset.scan);
    for (const [relativePath, expectedHash] of Object.entries(asset.files)) {
      const fullPath = join(vendorRoot, relativePath);
      listed.add(relativePath);
      const hash = createHash('sha256').update(readFileSync(fullPath)).digest('hex');
      assert.equal(hash, expectedHash, `${relativePath} SHA-256`);
    }
  }
  const shipped = [];
  const visit = (directory, prefix = '') => {
    for (const entry of readdirSync(directory)) {
      const relativePath = join(prefix, entry);
      const fullPath = join(directory, entry);
      if (statSync(fullPath).isDirectory()) {
        visit(fullPath, relativePath);
      } else {
        shipped.push(relativePath);
      }
    }
  };
  visit(vendorRoot);
  assert.deepEqual(shipped.sort(), [...listed].sort());
});
