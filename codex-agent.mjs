import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { learningTools } from './codex-files.mjs';
import { powershell } from './windows/launch.mjs';

const hidden = { windowsHide: true };
const SYSTEM = '你是 Vibe Learning 的中文导师。按用户消息中的回答格式输出；直接写答案，不预告回答计划。';
const DISABLED = ['shell_tool', 'code_mode', 'apps', 'plugins', 'hooks', 'memories', 'skill_search',
  'multi_agent', 'multi_agent_v2', 'browser_use', 'computer_use', 'image_generation', 'request_permissions_tool'];

export function codexCommand() {
  if (process.platform !== 'win32') return 'codex';
  const override = process.env.VIBE_LEARNING_CODEX_EXE;
  if (override) return override;
  const bundled = process.env.CODEX_APP_RUNTIME_CLI_PATH;
  if (bundled && fs.existsSync(bundled)) return bundled;
  if (detectedCli && fs.existsSync(detectedCli)) return detectedCli;
  let candidates;
  try {
    candidates = execFileSync(...powershell(`
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Get-Command codex.exe,codex.cmd -CommandType Application -All -ErrorAction SilentlyContinue | ForEach-Object Source
Get-AppxPackage -Name OpenAI.Codex | ForEach-Object { Join-Path $_.InstallLocation 'app\\resources\\codex.exe' }
`), { ...hidden, encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(/\r?\n/);
  } catch { return null; }
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    if (path.extname(candidate).toLowerCase() === '.exe') return detectedCli = candidate;
    const pkg = path.join(path.dirname(candidate), 'node_modules', '@openai', 'codex');
    let vendor = path.join(pkg, 'vendor');
    try {
      const require = createRequire(path.join(pkg, 'package.json'));
      vendor = path.join(path.dirname(require.resolve(`@openai/codex-win32-${process.arch}/package.json`)), 'vendor');
    } catch { /* 旧版 npm 包把可执行文件放在自己的 vendor 目录 */ }
    const triple = `${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}-pc-windows-msvc`;
    const exe = path.join(vendor, triple, 'bin', 'codex.exe');
    if (fs.existsSync(exe)) return detectedCli = exe;
  }
  return null;
}
let detectedCli;

export function codexError(message, info) {
  const value = String(message ?? '');
  if (info === 'usageLimitExceeded' || /rate.?limit|usage limit|too many requests|\b429\b/i.test(value)) return 'rate_limited';
  if (info === 'contextWindowExceeded' || /context (window|length)|prompt is too long/i.test(value)) return 'prompt_too_large';
  if (info === 'unauthorized' || /not logged in|codex login|unauthorized|authentication|\b401\b/i.test(value)) return 'session_expired';
  if (/ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|network|socket|timed? ?out|error sending request/i.test(value)) return 'network';
  return 'upstream_error';
}

// 每次回答创建一个临时会话，页面仍按行接收原来的 NDJSON。
export function startCodex({ prompt, cwd, tools, sources, readAnywhere, onDelta = () => {}, onStatus = () => {} }) {
  const noCli = { done: Promise.resolve({ error: 'no_cli', text: '' }), kill() {} };
  const command = codexCommand();
  if (!command) return noCli;
  let local;
  try { local = learningTools({ cwd, sources, readAnywhere, mode: tools }); }
  catch { return { done: Promise.resolve({ error: 'upstream_error', message: '无法访问学习项目。', text: '' }), kill() {} }; }

  const env = { ...process.env };
  for (const key of ['CODEX_INTERNAL_ORIGINATOR_OVERRIDE', 'CODEX_THREAD_ID', 'CODEX_SESSION_ID', 'CODEX_PERMISSION_PROFILE',
    'CODEX_TOOL_CALL_ID', 'CODEX_APP_TOOLS_PIPE_PATH', 'CODEX_CI']) delete env[key];
  const runDir = os.tmpdir();
  const child = spawn(command, ['app-server', ...DISABLED.flatMap((flag) => ['--disable', flag]),
    '-c', 'project_doc_max_bytes=0', '-c', `web_search="${tools === 'none' ? 'disabled' : 'live'}"`,
  ], { ...hidden, cwd: runDir, env, stdio: ['pipe', 'pipe', 'pipe'] });

  let settle;
  const done = new Promise((resolve) => { settle = resolve; });
  let over = false;
  let stderr = '';
  let model;
  let threadId;
  let text = '';
  let displayed = '';
  let currentItem;
  const commentary = new Set();
  const timer = setTimeout(() => fail('Codex timed out'), 6 * 60 * 1000);
  const write = (message) => { if (!over) child.stdin.write(JSON.stringify(message) + '\n'); };
  const request = (id, method, params) => write({ id, method, params });
  function finish(result) {
    if (over) return;
    over = true;
    clearTimeout(timer);
    child.stdin.end();
    child.kill();
    settle(result);
  }
  function fail(message, info, code) {
    finish({ error: code || codexError(message, info), message: String(message ?? '').slice(-400), text: displayed || text });
  }
  function reset(status) {
    currentItem = undefined;
    text = displayed = '';
    onStatus(status);
  }
  function append(itemId, delta) {
    if (commentary.has(itemId) || !delta) return;
    if (currentItem && currentItem !== itemId) reset('正在回答');
    currentItem = itemId;
    displayed += delta;
    onDelta(delta);
  }

  child.stdin.on('error', () => {});
  child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });
  child.on('error', (e) => fail(e.message, null, e.code === 'ENOENT' ? 'no_cli' : 'upstream_error'));
  child.on('close', (code) => { if (!over) fail(stderr.trim() || `Codex 提前退出（${code}）`); });

  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    if (over) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    const { id, method, params = {}, result, error } = msg;
    if (method && id !== undefined) {
      if (method === 'item/tool/call' && params.threadId === threadId && local.invoke && !params.namespace) {
        write({ id, result: local.invoke(params.tool, params.arguments ?? {}) });
      } else write({ id, error: { code: -32601, message: 'Vibe Learning does not grant this capability.' } });
      return;
    }
    if (error) { fail(error.message); return; }
    if (id === 1) {
      write({ method: 'initialized' });
      request(2, 'config/read', { cwd: runDir });
    } else if (id === 2) {
      // 不继承日常 Codex 会话中的第三方工具，即使它们在个人配置中启用。
      const servers = Object.keys(result?.config?.mcp_servers ?? {});
      if (servers.some((name) => !/^[A-Za-z0-9_-]+$/.test(name))) {
        fail('Codex 配置中存在无法单独禁用的外部工具。');
        return;
      }
      const config = Object.fromEntries(servers.map((name) => [`mcp_servers.${name}.enabled`, false]));
      request(3, 'thread/start', {
        cwd: runDir, modelProvider: 'openai', model: process.env.VIBE_LEARNING_CODEX_MODEL || undefined,
        ephemeral: true, approvalPolicy: 'never', sandbox: 'read-only', environments: [], config,
        developerInstructions: SYSTEM, dynamicTools: local.specs,
      });
    } else if (id === 3) {
      threadId = result?.thread?.id;
      model = result?.model;
      if (!threadId) { fail('Codex 未创建临时会话。'); return; }
      request(4, 'turn/start', { threadId, input: [{ type: 'text', text: prompt, text_elements: [] }], effort: 'high' });
    } else if (params.threadId && params.threadId === threadId) {
      const item = params.item;
      if (method === 'item/started') {
        if (item?.type === 'agentMessage' && item.phase === 'commentary') commentary.add(item.id);
        if (item?.type === 'webSearch') reset('正在网上查资料');
        if (item?.type === 'dynamicToolCall') reset(item.tool === 'save_learning_file' ? '正在保存资料' : '正在查看资料');
      } else if (method === 'item/agentMessage/delta') append(params.itemId, params.delta);
      else if (method === 'item/completed' && item?.type === 'agentMessage' && item.phase !== 'commentary' && item.text) {
        if (currentItem !== item.id) append(item.id, item.text);
        text = item.text;
      } else if (method === 'turn/completed') {
        const { status, error: turnError } = params.turn;
        if (status === 'completed' && (text || displayed).trim()) finish({ text: text || displayed, model });
        else if (status === 'interrupted') finish({ error: 'cancelled', text: displayed || text });
        else fail(turnError?.message || 'Codex 未返回回答。', turnError?.codexErrorInfo);
      }
    }
  });
  request(1, 'initialize', {
    clientInfo: { name: 'vibe_learning', title: 'Vibe Learning', version: '1.0.0' }, capabilities: { experimentalApi: true },
  });
  return { done, kill: () => finish({ error: 'cancelled', text: displayed || text }) };
}
