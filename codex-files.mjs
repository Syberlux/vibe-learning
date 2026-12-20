import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_TEXT = 128 * 1024;
const inside = (root, target) => {
  const rel = path.relative(root, target);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};
const fromHome = (p) => p.replace(/^~(?=[\\/]|$)/, os.homedir());

function tool(name, description, properties, required) {
  return { type: 'function', name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false } };
}

const filePath = { type: 'string', description: '项目内的相对路径，或已授权的本地绝对路径' };
const read = tool('read_learning_file', '读取学习项目或授权资料中的 UTF-8 文本', { path: filePath }, ['path']);
const list = tool('list_learning_directory', '列出学习项目或授权目录中的文件，默认列出项目根目录', { path: filePath }, []);
const save = tool('save_learning_file', '在项目的 files/ 下新建一份 Markdown 资料，成功后返回用于 saved 回答块的路径', {
  name: { type: 'string', description: '中文短文件名，如 热阻速查.md' },
  text: { type: 'string', description: 'Markdown 正文' },
}, ['name', 'text']);

export function learningTools({ cwd, sources = [], readAnywhere, mode }) {
  if (mode === 'none') return { specs: [] };
  const project = fs.realpathSync.native(cwd);
  const allowed = [{ given: project, real: project, dir: true }];
  for (const source of sources) {
    if (typeof source?.path !== 'string') continue;
    const given = path.normalize(fromHome(source.path));
    if (!path.isAbsolute(given)) continue;
    try {
      const real = fs.realpathSync.native(given);
      allowed.push({ given, real, dir: fs.statSync(real).isDirectory() });
    } catch { /* 资料可能已移走 */ }
  }

  function resolveLocal(value) {
    if (typeof value !== 'string' || value.includes('\0')) throw new Error('路径无效。');
    const input = fromHome(value);
    if (process.platform === 'win32' && (/^[\\/]{2}/.test(input) || /:/.test(input.replace(/^[A-Za-z]:[\\/]/, '')))) {
      throw new Error('请使用普通的本地文件路径。');
    }
    const given = path.resolve(project, input);
    const covers = (base, target, dir) => inside(base, target) && (dir || inside(target, base));
    const matches = allowed.filter((s) => covers(s.given, given, s.dir) || covers(s.real, given, s.dir));
    if (!readAnywhere && !matches.length) throw new Error('此路径超出学习项目和已授权资料的范围。');
    const real = fs.realpathSync.native(given);
    if (!readAnywhere && !matches.some((s) => covers(s.real, real, s.dir))) {
      throw new Error('此路径指向学习项目和已授权资料之外。');
    }
    return real;
  }

  function readText(value) {
    const real = resolveLocal(value);
    if (!fs.statSync(real).isFile()) throw new Error('请选择一个普通文本文件。');
    const fd = fs.openSync(real, 'r');
    try {
      const buffer = Buffer.alloc(MAX_TEXT + 1);
      const count = fs.readSync(fd, buffer);
      if (count > MAX_TEXT) throw new Error('文本超过 128 KiB。');
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, count));
    } finally { fs.closeSync(fd); }
  }

  function saveText(name, content) {
    if (typeof name !== 'string' || !/^[^<>:"/\\|?*\x00-\x1f]{1,90}\.md$/iu.test(name) || /^[. ]/.test(name) ||
      /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.| )/iu.test(name) || typeof content !== 'string') {
      throw new Error('请使用普通的 Markdown 短文件名。');
    }
    if (Buffer.byteLength(content) > MAX_TEXT) throw new Error('文本超过 128 KiB。');
    const dir = path.join(project, 'files');
    if (!fs.lstatSync(dir).isDirectory() || path.relative(dir, fs.realpathSync.native(dir))) {
      throw new Error('资料目录必须位于当前学习项目内。');
    }
    fs.writeFileSync(path.join(dir, name), content, { flag: 'wx' });
    return 'files/' + name;
  }

  const specs = mode === 'learn' ? [read, list, save] : [read, list];
  return { specs, invoke(name, args) {
    let success = false;
    let result;
    try {
      if (name === read.name) result = readText(args.path);
      else if (name === list.name) {
        const entries = fs.readdirSync(resolveLocal(args.path ?? '.'), { withFileTypes: true });
        result = entries.filter((e) => e.isDirectory() || e.isFile()).slice(0, 100)
          .map((e) => e.name + (e.isDirectory() ? '/' : '')).join('\n') || '目录为空。';
      } else if (name === save.name && mode === 'learn') result = saveText(args.name, args.text);
      else throw new Error('此请求没有该工具的权限。');
      success = true;
    } catch (e) {
      result = e.code === 'EEXIST' ? '同名资料已存在，请换一个文件名。'
        : e.code === 'ENOENT' ? '找不到这个文件或目录。'
          : e.code ? '无法访问这个文件或目录。' : e.message;
    }
    return { success, contentItems: [{ type: 'inputText', text: result }] };
  } };
}
