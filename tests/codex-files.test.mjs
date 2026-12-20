import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { learningTools } from '../codex-files.mjs';

test('Codex 资料工具只读取项目和授权路径，并只新建项目内的 Markdown', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-files-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const cwd = path.join(tmp, '项目');
  const outside = path.join(tmp, '外部');
  fs.mkdirSync(path.join(cwd, 'files'), { recursive: true });
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(cwd, '笔记.md'), '项目笔记');
  fs.writeFileSync(path.join(outside, '授权.md'), '授权资料');
  fs.writeFileSync(path.join(outside, '其他.md'), '私人资料');
  fs.symlinkSync(outside, path.join(cwd, '链接'), process.platform === 'win32' ? 'junction' : 'dir');

  const sources = [{ path: path.join(outside, '授权.md') }];
  const { invoke } = learningTools({ cwd, sources, mode: 'learn' });
  const read = (file) => invoke('read_learning_file', { path: file });
  const save = (name) => invoke('save_learning_file', { name, text: '速查内容' });
  assert.equal(read('笔记.md').contentItems[0].text, '项目笔记');
  assert.equal(read(sources[0].path).contentItems[0].text, '授权资料');
  assert.equal(read(path.join(outside, '其他.md')).success, false);
  assert.equal(invoke('list_learning_directory', { path: outside }).success, false);
  assert.equal(read('链接/其他.md').success, false);
  assert.equal(read('../外部/其他.md').success, false);
  assert.equal(save('../越界.md').success, false);
  assert.equal(save('NUL.md').success, false);
  assert.equal(save('速查.md').contentItems[0].text, 'files/速查.md');
  assert.equal(save('速查.md').success, false);
  assert.equal(fs.readFileSync(path.join(cwd, 'files', '速查.md'), 'utf8'), '速查内容');

  const linkedProject = path.join(tmp, '链接项目');
  fs.mkdirSync(linkedProject);
  fs.symlinkSync(outside, path.join(linkedProject, 'files'), process.platform === 'win32' ? 'junction' : 'dir');
  const linked = learningTools({ cwd: linkedProject, mode: 'learn' });
  assert.equal(linked.invoke('save_learning_file', { name: '越界.md', text: '内容' }).success, false);
  assert.equal(fs.existsSync(path.join(outside, '越界.md')), false);
  assert.equal(learningTools({ cwd, mode: 'research' }).invoke('save_learning_file', { name: '开题.md', text: '内容' }).success, false);
  assert.deepEqual(learningTools({ cwd, mode: 'none' }).specs, []);
});
