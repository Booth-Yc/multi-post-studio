/**
 * 本地模拟后台：四个平台的假发布页，用于端到端验证一键发布链路。
 * 不碰真实平台、不需要账号。发布记录存内存，可通过 /mock/records 查询。
 */
import express from 'express';

export const records: Array<Record<string, unknown>> = [];

const PLATFORM_META: Record<string, { name: string; color: string; submit: string }> = {
  xiaohongshu: { name: '小红书', color: '#ff2442', submit: '发布笔记' },
  douyin: { name: '抖音', color: '#161823', submit: '发布作品' },
  bilibili: { name: 'B站', color: '#00a1d6', submit: '立即投稿' },
  wechat: { name: '视频号', color: '#07c160', submit: '发表' },
};

function page(key: string) {
  const m = PLATFORM_META[key];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${m.name}创作中心（模拟）</title>
<style>
body{font-family:-apple-system,"PingFang SC",sans-serif;max-width:760px;margin:40px auto;padding:0 24px;color:#1d1d1f}
h1{font-size:20px;font-weight:600} .badge{background:${m.color};color:#fff;padding:4px 12px;border-radius:12px;font-size:12px}
label{display:block;margin-top:18px;font-size:13px;color:#666} input,textarea{width:100%;box-sizing:border-box;padding:12px;border:1px solid #ddd;border-radius:10px;font-size:14px;margin-top:6px}
textarea{height:120px} button{margin-top:24px;background:${m.color};color:#fff;border:0;padding:12px 28px;border-radius:10px;font-size:15px;cursor:pointer}
#ok{display:none;margin-top:20px;padding:14px;background:#e8f8ee;color:#137333;border-radius:10px}
</style></head><body>
<span class="badge">${m.name} · 模拟后台</span>
<h1>发布内容</h1>
<form id="f">
<label>标题<input id="title" name="title" placeholder="填写标题"></label>
<label>正文<textarea id="body" name="body" placeholder="填写正文"></textarea></label>
<label>话题（回车添加）<input id="tags" name="tags" placeholder="输入话题"></label>
<label>素材（图片/视频，可留空）<input id="media" name="media" type="file" multiple></label>
<button id="submit" type="submit">${m.submit}</button>
</form>
<div id="ok">发布成功！本条已记入模拟后台。</div>
<script>
const params = new URLSearchParams(location.search);
const addedTags = [];
document.getElementById('tags').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    const el = e.target;
    const v = el.value.trim();
    if (v) { addedTags.push(v); el.value = ''; }
  }
});
document.getElementById('f').addEventListener('submit', async e => {
  e.preventDefault();
  const payload = {
    platform: '${key}',
    run: params.get('run'),
    title: document.getElementById('title').value,
    body: document.getElementById('body').value,
    tags: addedTags.join(','),
    media: Array.from(document.getElementById('media').files).map(f => f.name),
    at: new Date().toISOString(),
  };
  await fetch('/mock/record', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) });
  document.getElementById('ok').style.display='block';
  // 造一个假的作品链接，便于验证结果回收
  const a=document.createElement('a'); a.href='/${key}/detail/demo123'; a.textContent='查看作品';
  document.getElementById('ok').appendChild(document.createElement('br')); document.getElementById('ok').appendChild(a);
});
</script></body></html>`;
}

export function createMockApp() {
  const app = express();
  app.use(express.json());
  for (const key of Object.keys(PLATFORM_META)) {
    app.get(`/mock/${key}.html`, (_req, res) => res.type('html').send(page(key)));
  }
  app.post('/mock/record', (req, res) => {
    records.push(req.body);
    res.json({ ok: true });
  });
  app.get('/mock/records', (_req, res) => res.json(records));
  app.post('/mock/reset', (_req, res) => { records.length = 0; res.json({ ok: true }); });
  return app;
}
