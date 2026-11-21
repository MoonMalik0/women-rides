#!/usr/bin/env node
// Build a TEST Android app (debug APK) that talks to the prototype server on this PC.
// usage: node scripts/build-apk.mjs [server-address]
//   An https address (the Cloudflare pilot) builds the PILOT app instead: PIN sign-in,
//   live connection, no demo accounts -> release/women-rides-pilot.apk
//   server-address defaults to this PC's Wi-Fi address, e.g. http://192.168.1.20:8787
// Output: release/women-rides-test.apk
//
// PROTOTYPE ONLY: plain http to the PC is allowed (cleartext + mixed content). The real
// app talks to the Cloudflare backend over https, and these two settings are removed.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const android = join(root, 'android');

function lanAddress() {
  const all = Object.entries(networkInterfaces()).flatMap(([name, list]) => (list || []).map((i) => ({ name, ...i })));
  const ok = all.filter((i) => i.family === 'IPv4' && !i.internal && !/vEthernet|VirtualBox|VMware|WSL|Hyper-V/i.test(i.name));
  const pick = ok.find((i) => /^192\.168\./.test(i.address)) ?? ok.find((i) => /^10\./.test(i.address)) ?? ok[0];
  return pick ? `http://${pick.address}:8787` : null;
}

const server = process.argv[2] ?? lanAddress();
if (!server) throw new Error('No Wi-Fi address found. Pass one: node scripts/build-apk.mjs http://192.168.x.x:8787');
console.log(`App will connect to: ${server}`);

const winJdk = () => {
  const base = 'C:/Program Files/Eclipse Adoptium';
  const jdk = existsSync(base) ? readdirSync(base).find((d) => d.startsWith('jdk-21')) : undefined;
  return jdk ? join(base, jdk) : undefined;
};
const sdk = process.env.ANDROID_HOME ?? join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');
const pilot = server.startsWith('https://');
// Phone notifications need the Firebase file (android/app/google-services.json).
const push = pilot && existsSync(join(android, 'app', 'google-services.json')) ? '1' : '';
const env = { ...process.env, JAVA_HOME: process.env.JAVA_HOME ?? winJdk(), ANDROID_HOME: sdk, VITE_API_BASE: server, VITE_LIVE: pilot ? '1' : '', VITE_PUSH: push };
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit', env });

// 1. Build the screens with the server address baked in (own folder, so the browser build in dist/ is untouched).
run('npx vite build --outDir ../dist-android --emptyOutDir');

// 2. Create the Android project once, then patch it (safe to re-run).
if (!existsSync(android)) run('npx cap add android');
writeFileSync(join(android, 'local.properties'), `sdk.dir=${sdk.replaceAll('\\', '/')}\n`);
const manPath = join(android, 'app/src/main/AndroidManifest.xml');
let man = readFileSync(manPath, 'utf8');
for (const perm of ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION']) {
  const tag = `<uses-permission android:name="android.permission.${perm}" />`;
  if (!man.includes(tag)) man = man.replace('</manifest>', `    ${tag}\n</manifest>`);
}
const gps = '<uses-feature android:name="android.hardware.location.gps" android:required="false" />';
if (!man.includes(gps)) man = man.replace('</manifest>', `    ${gps}\n</manifest>`);
if (!man.includes('usesCleartextTraffic')) man = man.replace('<application', '<application\n        android:usesCleartextTraffic="true"');
writeFileSync(manPath, man);
run('npx cap sync android');

// 3. Build the APK with Gradle.
run(process.platform === 'win32' ? `"${join(android, 'gradlew.bat')}" assembleDebug` : './gradlew assembleDebug', android);
const out = join(root, 'release');
mkdirSync(out, { recursive: true });
const apk = pilot ? 'nisa-pilot.apk' : 'nisa-test.apk';
copyFileSync(join(android, 'app/build/outputs/apk/debug/app-debug.apk'), join(out, apk));
console.log(`\nDone: release/${apk} (connects to ${server})`);
