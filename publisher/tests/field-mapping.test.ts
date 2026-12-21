/** 字段映射填表测试：证明"预览用的表"能直接驱动真实后台的框 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fillFromMapping, uploadCoverFromMapping } from '../src/adapters/base.js';
import type { FieldMapping } from '../src/types.js';

const FORM = `<!doctype html><html><body>
<input id="t" placeholder="请输入稿件标题">
<textarea id="d" placeholder="填写简介"></textarea>
<input id="tag" placeholder="按回车键Enter创建标签">
<select id="cat"><option value="">请选择分区</option><option value="vlog">vlog</option></select>
<input type="file" id="cover" accept="image/*">
<script>
  document.getElementById('tag').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); window.__tags = (window.__tags || []).concat(e.target.value); e.target.value = ''; }
  });
</script>
</body></html>`;

const mapping: FieldMapping = {
  title: { value: '我的测试标题', kind: 'text', selectors: ['input[placeholder*="标题"]'] },
  description: { value: '这是简介内容', kind: 'textarea', selectors: ['textarea[placeholder*="简介"]'] },
  tags: { value: '生活记录，大疆，记录', kind: 'tags', selectors: ['input[placeholder*="标签"]'] },
  category: { value: 'vlog', kind: 'select', manual: true, selectors: ['#cat'] },
  cover: { value: '', kind: 'cover', manual: true },
};

test('映射表把标题/简介/标签填进对应输入框，标签逐个回车', async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.setContent(FORM);
    const done = await fillFromMapping(page, mapping);
    assert.deepEqual(done, { title: true, body: true, tags: true });
    assert.equal(await page.locator('#t').inputValue(), '我的测试标题');
    assert.equal(await page.locator('#d').inputValue(), '这是简介内容');
    assert.deepEqual(await page.evaluate(() => (window as unknown as { __tags?: string[] }).__tags), ['生活记录', '大疆', '记录']);
    // 标记人工确认的字段不自动填，避免程序替用户猜分区
    assert.equal(await page.locator('#cat').inputValue(), '');
  } finally {
    await browser.close();
  }
});

test('预览里亲自选过的人工项会自动选上，没选的仍然不动', async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.setContent(FORM);
    await fillFromMapping(page, {
      ...mapping,
      category: { value: 'vlog', kind: 'select', manual: true, userSet: true, selectors: ['#cat'] },
    });
    assert.equal(await page.locator('#cat').inputValue(), 'vlog');
  } finally { await browser.close(); }
});

test('预览里选好的封面会填进真实后台的封面上传框', async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const file = path.join(os.tmpdir(), `mps-cover-${Date.now()}.png`);
  fs.writeFileSync(file, Buffer.from('89504e470d0a1a0a', 'hex'));
  try {
    const page = await browser.newPage();
    await page.setContent(FORM);
    const m: FieldMapping = {
      ...mapping,
      cover: { value: file, kind: 'cover', selectors: ['input[type="file"][accept*="image"]'] },
      video: { value: '/tmp/不该填进封面的.mp4', kind: 'file', selectors: ['#cover'] },
    };
    assert.equal(await uploadCoverFromMapping(page, m), true);
    // file 类型的视频映射由专门的阶段处理，不会被当成封面重复上传
    assert.equal(await page.locator('#cover').evaluate((el: HTMLInputElement) => el.files?.[0]?.name), path.basename(file));
    assert.equal(await uploadCoverFromMapping(page, undefined), false);
  } finally { await browser.close(); fs.unlinkSync(file); }
});

test('没有映射或字段没有定位规则时不误填', async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.setContent(FORM);
    assert.deepEqual(await fillFromMapping(page, undefined), { title: false, body: false, tags: false });
    const r = await fillFromMapping(page, { title: { value: 'X', kind: 'text' } });
    assert.equal(r.title, false);
    assert.equal(await page.locator('#t').inputValue(), '');
  } finally {
    await browser.close();
  }
});
