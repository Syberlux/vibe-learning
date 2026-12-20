import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

export function desktopExecutable() {
  try {
    const exe = require('electron');
    if (fs.existsSync(exe)) return exe;
  } catch { /* 安装步骤负责补齐运行时 */ }
  return null;
}

export function openDesktop(url, dataDir, onError) {
  const exe = desktopExecutable();
  if (!exe) return onError(new Error('找不到桌面窗口运行时。请在项目目录运行 npm ci。'));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const script = fileURLToPath(new URL('./desktop.cjs', import.meta.url));
  const child = spawn(exe, [script, '--', url, dataDir], { detached: true, stdio: 'ignore', env });
  child.on('error', onError);
  child.unref();
}

export function powershell(script) {
  const root = process.env.SystemRoot || 'C:\\Windows';
  const exe = path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return [exe, ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')]];
}

export function psLiteral(value) {
  return "'" + value.replaceAll("'", "''") + "'";
}
