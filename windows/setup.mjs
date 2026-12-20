import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { codexCommand } from '../codex-agent.mjs';
import { desktopExecutable, powershell, psLiteral } from './launch.mjs';

export function setupWindows() {
  if (!desktopExecutable()) throw new Error('找不到桌面窗口运行时。请先在项目目录运行 npm ci。');
  const cli = codexCommand();
  if (!cli) throw new Error('找不到 Codex CLI。安装 Codex CLI 并登录后，重新运行 node setup.mjs。');
  const login = spawnSync(cli, ['login', 'status'], { windowsHide: true, timeout: 20000, encoding: 'utf8' });
  if (login.error || login.status !== 0) throw new Error('无法确认 Codex 登录。请在 PowerShell 运行 codex login status。需要登录时运行 codex login。');

  const server = fileURLToPath(new URL('../serve.mjs', import.meta.url));
  const env = ['VIBE_LEARNING_HOME', 'VIBE_LEARNING_PORT', 'VIBE_LEARNING_CODEX_EXE', 'VIBE_LEARNING_CODEX_MODEL']
    .filter((key) => process.env[key]).map((key) => `$env:${key} = ${psLiteral(process.env[key])}\n`).join('');
  const [exe, args] = powershell(env + `& ${psLiteral(process.execPath)} ${psLiteral(server)}`);
  const desktop = process.env.VIBE_LEARNING_DESKTOP ? psLiteral(path.resolve(process.env.VIBE_LEARNING_DESKTOP))
    : "[Environment]::GetFolderPath('DesktopDirectory')";
  const link = execFileSync(...powershell(`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$desktop = ${desktop}
$null = [IO.Directory]::CreateDirectory($desktop)
$file = Join-Path $desktop 'Vibe Learning.lnk'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($file)
if ((Test-Path -LiteralPath $file) -and $link.WorkingDirectory -ne ${psLiteral(path.dirname(server))} -and $link.Description -ne '打开 Vibe Learning') {
  throw '桌面已存在同名的快捷方式。请先为它改名。'
}
$link.TargetPath = ${psLiteral(exe)}
$link.Arguments = ${psLiteral(args.join(' '))}
$link.WorkingDirectory = ${psLiteral(path.dirname(server))}
$link.Description = '打开 Vibe Learning'
$link.Save()
$file
`), { encoding: 'utf8', timeout: 15000, windowsHide: true }).trim();
  console.log('桌面快捷方式已创建。' + '\n' + link);
  if (!process.env.VIBE_LEARNING_NO_OPEN) execFileSync(process.execPath, [server], { stdio: 'inherit', windowsHide: true });
}
