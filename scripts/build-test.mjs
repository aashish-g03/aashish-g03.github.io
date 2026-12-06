// The test build (§9.6): the engine with V3_TEST, exported to out-test/. Never nests or keeps an old out-test/.
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const run = (cmd, env = {}) => execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...env } });

fs.rmSync('out-test', { recursive: true, force: true });
run('node scripts/build-engine.mjs --test');
run('npx next build', { NEXT_PUBLIC_V3_TEST: '1' });
fs.renameSync('out', 'out-test');
