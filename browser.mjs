import fs from 'node:fs';
import path from 'node:path';

export function findBrowser() {
  if (process.env.CHROME) return process.env.CHROME;
  const windows = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const chrome = 'Google/Chrome/Application/chrome.exe';
  const edge = 'Microsoft/Edge/Application/msedge.exe';
  const candidates = process.platform === 'win32' ? [chrome, edge].flatMap((app) => windows.map((root) => path.join(root, app))) : [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
    ];
  return candidates.find((file) => fs.existsSync(file));
}
