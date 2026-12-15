const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- TEST: System Version Alignment (v9.4.5) ---');

const pkgPath = path.join(__dirname, '../package.json');
const verPath = path.join(__dirname, '../src/utils/version.js');
const swPath = path.join(__dirname, '../public/sw.js');
const vitePath = path.join(__dirname, '../vite.config.js');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const verCode = fs.readFileSync(verPath, 'utf8');
const swCode = fs.readFileSync(swPath, 'utf8');
const viteCode = fs.readFileSync(vitePath, 'utf8');

// 1. package.json version
assert.strictEqual(pkg.version, '9.4.5', 'package.json version must be 9.4.5');
console.log('✓ 1. package.json version is 9.4.5');

// 2. src/utils/version.js fallback
assert(verCode.includes("'9.4.5'"), 'src/utils/version.js fallback version must be 9.4.5');
console.log('✓ 2. src/utils/version.js SYSTEM_VERSION is aligned to 9.4.5');

// 3. public/sw.js cache name
assert(swCode.includes('gestormf-cache-v9-4-5'), 'public/sw.js cache name must be gestormf-cache-v9-4-5');
assert(swCode.includes('Versão 9.4.5'), 'public/sw.js comment must be Versão 9.4.5');
console.log('✓ 3. public/sw.js cache name and header are aligned to 9.4.5');

// 4. vite.config.js default fallback
assert(viteCode.includes("'9.4.5'"), 'vite.config.js default fallback must be 9.4.5');
console.log('✓ 4. vite.config.js default fallback is aligned to 9.4.5');

console.log('\n--- ALL VERSION ALIGNMENT TESTS PASSED (4/4) ---');
