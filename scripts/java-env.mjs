// Finds Java and Gradle for Android builds on this PC.
// The project wants JDK 21 (Eclipse Adoptium). If that is missing, it falls back to Android
// Studio's built-in Java (JBR, currently Java 25), which the project's own Gradle 8.14 can't
// run; for that case it uses a newer Gradle already downloaded to ~/.gradle (9.x), without
// changing the project's wrapper. Override with JAVA_HOME and WR_GRADLE.
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const win = process.platform === 'win32';

export function findJava() {
  if (process.env.JAVA_HOME) return { home: process.env.JAVA_HOME, jdk21: /21/.test(process.env.JAVA_HOME) };
  const base = 'C:/Program Files/Eclipse Adoptium';
  const jdk = existsSync(base) ? readdirSync(base).find((d) => d.startsWith('jdk-21')) : undefined;
  if (jdk) return { home: join(base, jdk), jdk21: true };
  const jbr = 'C:/Program Files/Android/Android Studio/jbr';
  if (existsSync(jbr)) return { home: jbr, jdk21: false };
  throw new Error('No Java found. Install JDK 21 (Eclipse Adoptium) or Android Studio.');
}

/** The command to run Gradle in `dir` (its wrapper, or a newer cached Gradle for newer Java). */
export function gradleCommand(dir, java) {
  if (process.env.WR_GRADLE) return `"${process.env.WR_GRADLE}"`;
  if (!java.jdk21) {
    const dists = join(homedir(), '.gradle', 'wrapper', 'dists');
    const nine = existsSync(dists) ? readdirSync(dists).filter((d) => /^gradle-9\.[\d.]+-(all|bin)$/.test(d)).sort().reverse() : [];
    for (const d of nine) {
      const name = d.replace(/-(all|bin)$/, '');
      for (const hash of readdirSync(join(dists, d))) {
        const bin = join(dists, d, hash, name, 'bin', win ? 'gradle.bat' : 'gradle');
        if (existsSync(bin)) return `"${bin}"`;
      }
    }
  }
  return win ? `"${join(dir, 'gradlew.bat')}"` : './gradlew';
}
