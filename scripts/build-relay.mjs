#!/usr/bin/env node
// Build the founder's "WR Payments" SMS helper app (sms-relay/).
// usage: node scripts/build-relay.mjs https://<pilot-server>
// The secret relay key comes from .secrets/relay-key.txt (git-ignored); the same key must be
// set on Cloudflare: npx wrangler secret put RELAY_KEY < .secrets/relay-key.txt
// Output: .secrets/women-rides-payments-helper.apk (kept with the secrets: it contains the key)
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findJava, gradleCommand } from './java-env.mjs';

const root = join(import.meta.dirname, '..');
const server = process.argv[2];
if (!server?.startsWith('https://')) throw new Error('Pass the pilot server address, e.g. https://women-rides-pilot.example.workers.dev');
const keyFile = join(root, '.secrets', 'relay-key.txt');
if (!existsSync(keyFile)) throw new Error('Missing .secrets/relay-key.txt');
const key = readFileSync(keyFile, 'utf8').trim();

const java = findJava();
const dir = join(root, 'sms-relay');
const env = { ...process.env, JAVA_HOME: java.home, RELAY_SERVER: server.replace(/\/$/, ''), RELAY_KEY: key };
execSync(`${gradleCommand(dir, java)} assembleDebug`, { cwd: dir, stdio: 'inherit', env });
const out = join(root, '.secrets', 'women-rides-payments-helper.apk');
copyFileSync(join(dir, 'app/build/outputs/apk/debug/app-debug.apk'), out);
console.log(`\nDone: ${out}`);
