#!/usr/bin/env node
// Build the signed Play Store bundle (.aab) of the PILOT app.
// usage: node scripts/build-release.mjs https://<pilot-server> [versionName]
//   - Uses the upload key in .secrets/ (created on first run; BACK IT UP).
//   - Release builds allow only https: the "plain http" settings used for the PC demo are removed.
//   - The version code goes up by one each time (release/version.json).
// Output: release/women-rides-<version>.aab   (upload to Play Console: Internal testing first)
import { execSync, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const android = join(root, 'android');
const server = process.argv[2];
if (!server?.startsWith('https://')) throw new Error('Pass the pilot server address (https://...)');

const winJdk = () => {
  const base = 'C:/Program Files/Eclipse Adoptium';
  const jdk = existsSync(base) ? readdirSync(base).find((d) => d.startsWith('jdk-21')) : undefined;
  return jdk ? join(base, jdk) : undefined;
};
const JAVA_HOME = process.env.JAVA_HOME ?? winJdk();
const sdk = process.env.ANDROID_HOME ?? join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');

// 1. Upload key (made once).
const secrets = join(root, '.secrets');
mkdirSync(secrets, { recursive: true });
const keystore = join(secrets, 'upload-keystore.jks');
const passFile = join(secrets, 'upload-keystore-password.txt');
if (!existsSync(keystore)) {
  const pass = randomBytes(18).toString('base64url');
  execFileSync(join(JAVA_HOME, 'bin', 'keytool'), ['-genkeypair', '-keystore', keystore, '-alias', 'upload', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
    '-storepass', pass, '-keypass', pass, '-dname', 'CN=Malik and Sons Packages, O=Malik and Sons Packages, L=Lahore, C=PK'], { stdio: 'ignore' });
  writeFileSync(passFile, `${pass}\n`);
  writeFileSync(join(secrets, 'UPLOAD-KEY-README.txt'), 'Nisa Play upload key.\nKeep upload-keystore.jks and upload-keystore-password.txt safe and backed up (e.g. a USB stick and a private cloud folder).\nWith Play App Signing, a lost upload key can be reset through Google Play support, but it takes days.\n');
  console.log('Created a new upload key in .secrets/ (back it up).');
}
const pass = readFileSync(passFile, 'utf8').trim();

// 2. Version.
const vFile = join(root, 'release', 'version.json');
mkdirSync(join(root, 'release'), { recursive: true });
const prev = existsSync(vFile) ? JSON.parse(readFileSync(vFile, 'utf8')) : { code: 0 };
const code = prev.code + 1;
const name = process.argv[3] ?? `1.0.${code}`;

// 3. Web app for the phone, pilot mode, https only.
const push = existsSync(join(android, 'app', 'google-services.json')) ? '1' : ''; // phone notifications need the Firebase file
if (!push) console.log('Note: no android/app/google-services.json, so this build has no phone notifications.');
const env = { ...process.env, JAVA_HOME, ANDROID_HOME: sdk, VITE_API_BASE: server, VITE_LIVE: '1', VITE_VERSION: name, VITE_PUSH: push,
  WR_KEYSTORE: keystore, WR_KEYSTORE_PASSWORD: pass, WR_KEY_ALIAS: 'upload', WR_VERSION_CODE: String(code), WR_VERSION_NAME: name };
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit', env });
run('npx vite build --outDir ../dist-android --emptyOutDir');

// Release: no plain-http, no mixed content (the PC demo build turns these on).
const capPath = join(root, 'capacitor.config.json');
const capOriginal = readFileSync(capPath, 'utf8');
const cap = JSON.parse(capOriginal);
cap.android = { ...(cap.android ?? {}), allowMixedContent: false };
cap.server = { ...(cap.server ?? {}), androidScheme: 'https', cleartext: false };
writeFileSync(capPath, JSON.stringify(cap, null, 2));
const manPath = join(android, 'app/src/main/AndroidManifest.xml');
const manOriginal = readFileSync(manPath, 'utf8');
writeFileSync(manPath, manOriginal.replace(/\s*android:usesCleartextTraffic="true"/, ''));
try {
  writeFileSync(join(android, 'local.properties'), `sdk.dir=${sdk.replaceAll('\\', '/')}\n`);
  run('npx cap sync android');
  run(process.platform === 'win32' ? `"${join(android, 'gradlew.bat')}" bundleRelease` : './gradlew bundleRelease', android);
} finally {
  writeFileSync(capPath, capOriginal); // the demo build keeps its own settings
  writeFileSync(manPath, manOriginal);
}
const out = join(root, 'release', `nisa-${name}.aab`);
copyFileSync(join(android, 'app/build/outputs/bundle/release/app-release.aab'), out);
writeFileSync(vFile, JSON.stringify({ code, name, at: new Date().toISOString(), server }, null, 2));
console.log(`\nDone: ${out} (version ${name}, code ${code})`);
