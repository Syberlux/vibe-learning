// 用法：node e2e.mjs <服务地址> <一句话> <截图目录> [最多等几秒]
// 使用临时服务测试。会用一次回答和一次开题的额度。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { findBrowser } from './browser.mjs';

const [base, q, outDir, waitSec = '240'] = process.argv.slice(2);
const browser = findBrowser();
if (!base || !q || !outDir || !browser || typeof WebSocket === 'undefined') {
  console.error('请提供服务地址、问题和截图目录，并使用 Node.js 22 或更新版本及 Chrome 或 Edge。');
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(path.resolve(outDir), 'browser-'));
const child = spawn(browser, ['--headless=new', '--no-first-run', '--remote-debugging-port=0',
  '--user-data-dir=' + profile, '--window-size=1500,950', 'about:blank'], { stdio: 'ignore', windowsHide: true });
const closed = new Promise((resolve) => child.once('close', resolve));
let browserError;
child.on('error', (e) => { browserError = e; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    if (browserError) throw browserError;
    try {
      const port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0];
      const tabs = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(1000) })).json();
      target = tabs.find((t) => t.type === 'page');
    } catch { await sleep(200); }
  }
  if (!target) throw new Error('浏览器调试端口未就绪。');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await once(ws, 'open', { signal: AbortSignal.timeout(5000) });
  let nextId = 0;
  const pending = new Map();
  ws.addEventListener('message', (message) => {
    const o = JSON.parse(message.data);
    pending.get(o.id)?.(o);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} 超时。`)); }, 10000);
      pending.set(id, ({ result, error }) => {
        pending.delete(id);
        clearTimeout(timer);
        if (error) reject(new Error(error.message));
        else resolve(result);
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async function shot(name) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(result.data, 'base64'));
  }
  await send('Page.enable');
  await send('Page.navigate', { url: new URL('/', base).href });
  for (let i = 0; i < 30 && !await evaluate("!!document.getElementById('q')"); i++) await sleep(200);
  await shot('e2e-1-home');
  await evaluate(`(() => {
    const input = document.getElementById('q');
    input.value = ${JSON.stringify(q)};
    input.dispatchEvent(new Event('input'));
    document.getElementById('go').click();
  })()`);
  await sleep(3000);
  await shot('e2e-2-answering');
  let state;
  const deadline = Date.now() + Number(waitSec) * 1000;
  do {
    state = await evaluate(`(async () => {
      if (!document.getElementById('main')) return {};
      const { topic } = await (await fetch('api/topic')).json();
      return { pending: !!document.getElementById('pending'), preparing: !!topic.preparing,
        qa: document.querySelectorAll('#main .qa').length, figures: document.querySelectorAll('#main .view-fig svg').length,
        starters: topic.starters?.length, status: document.getElementById('ask-status').textContent, title: document.title };
    })()`);
    if (!state.pending && !state.preparing && state.qa && state.figures && state.starters) break;
    await sleep(1000);
  } while (Date.now() < deadline);
  await shot('e2e-3-done');
  console.log(JSON.stringify(state));
  if (state.pending || state.preparing || !state.qa || !state.figures || !state.starters) process.exitCode = 1;
} finally {
  ws?.close();
  child.kill();
  await closed;
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }); }
  catch (e) { console.warn(`浏览器临时配置尚未释放：${e.code}`); }
}
