#!/usr/bin/env node
/**
 * Detects whether a push to main modified native configuration or native dependencies,
 * or only OTA-compatible JS/UI/styling/asset files inside mobile/.
 *
 * Outputs GitHub Actions variables:
 *   mobile_changed=true|false
 *   native_changed=true|false
 *   reason=<short explanation>
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

function runGit(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function appendOutput(key, value) {
  const line = `${key}=${value}\n`;
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, line);
  } else {
    process.stdout.write(line);
  }
}

const baseRef = process.argv[2] || 'HEAD~1';
let changedFiles = [];

try {
  const out = runGit(['diff', '--name-only', baseRef, 'HEAD']);
  changedFiles = out ? out.split(/\r?\n/).filter(Boolean) : [];
} catch {
  // Single-commit / shallow fallback: inspect files in HEAD
  const out = runGit(['ls-files']);
  changedFiles = out ? out.split(/\r?\n/).filter(Boolean) : [];
}

const mobileFiles = changedFiles.filter((f) => f.startsWith('mobile/'));
if (mobileFiles.length === 0) {
  appendOutput('mobile_changed', 'false');
  appendOutput('native_changed', 'false');
  appendOutput('reason', 'No files inside mobile/ were modified.');
  process.exit(0);
}

appendOutput('mobile_changed', 'true');

const nativePaths = mobileFiles.filter(
  (f) =>
    f.startsWith('mobile/android/') ||
    f.startsWith('mobile/ios/') ||
    f === 'mobile/app.config.js' ||
    f === 'mobile/app.config.ts'
);

if (nativePaths.length > 0) {
  appendOutput('native_changed', 'true');
  appendOutput('reason', `Native files changed: ${nativePaths.join(', ')}`);
  process.exit(0);
}

// Check if native-affecting keys in mobile/app.json changed
if (mobileFiles.includes('mobile/app.json')) {
  const nativeKeys = ['plugins', 'android', 'ios', 'scheme', 'runtimeVersion', 'version', 'sdkVersion'];
  try {
    const prevJson = JSON.parse(runGit(['show', `${baseRef}:mobile/app.json`])).expo ?? {};
    const currJson = JSON.parse(fs.readFileSync('mobile/app.json', 'utf8')).expo ?? {};
    const changedNativeKeys = nativeKeys.filter(
      (k) => JSON.stringify(prevJson[k]) !== JSON.stringify(currJson[k])
    );
    if (changedNativeKeys.length > 0) {
      appendOutput('native_changed', 'true');
      appendOutput('reason', `Native app.json fields changed: ${changedNativeKeys.join(', ')}`);
      process.exit(0);
    }
  } catch {
    appendOutput('native_changed', 'true');
    appendOutput('reason', 'mobile/app.json modified without baseline comparison.');
    process.exit(0);
  }
}

// Check if dependencies in mobile/package.json changed (could introduce native modules)
if (mobileFiles.includes('mobile/package.json')) {
  try {
    const prevPkg = JSON.parse(runGit(['show', `${baseRef}:mobile/package.json`]));
    const currPkg = JSON.parse(fs.readFileSync('mobile/package.json', 'utf8'));
    if (JSON.stringify(prevPkg.dependencies) !== JSON.stringify(currPkg.dependencies)) {
      appendOutput('native_changed', 'true');
      appendOutput('reason', 'mobile/package.json runtime dependencies changed (rebuild required).');
      process.exit(0);
    }
  } catch {
    appendOutput('native_changed', 'true');
    appendOutput('reason', 'mobile/package.json modified without baseline comparison.');
    process.exit(0);
  }
}

appendOutput('native_changed', 'false');
appendOutput('reason', 'JS, UI, styling, or asset changes only (OTA-compatible).');
