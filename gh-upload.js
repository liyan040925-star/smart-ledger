const fs = require('fs');
const TOKEN = '_dFwlApmjdDGPFBueeZSL5si8nQWqlv0Gk6o9';
const OWNER = 'liyan040925-star';
const REPO = 'smart-ledger';
const BASE = `https://api.github.com/repos/${OWNER}/${REPO}/contents/`;

async function gh(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: {
      'Authorization': 'Bearer ' + TOKEN,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await r.text();
  let j; try { j = JSON.parse(txt); } catch { j = { raw: txt }; }
  return { status: r.status, j };
}

const files = [
  { path: 'api/index.js', local: 'C:/Users/Administrator/Documents/Codex/2026-12-29/tg-00h-52m-39s-00h-52m/work/deploy/api/index.js' },
  { path: 'config.js', local: 'C:/Users/Administrator/Documents/Codex/2026-12-29/tg-00h-52m-39s-00h-52m/work/deploy/config.js' },
  { path: 'index.js', local: 'C:/Users/Administrator/Documents/Codex/2026-12-29/tg-00h-52m-39s-00h-52m/work/deploy/index.js' },
];

(async () => {
  for (const f of files) {
    const content = fs.readFileSync(f.local, 'utf8');
    const b64 = Buffer.from(content, 'utf8').toString('base64');
    // 先获取现有 sha
    const get = await gh('GET', BASE + f.path);
    const sha = get.j.sha || null;
    const body = { message: 'fix: api/index.js 补 sendGroupNotice 定义 + 投票链接', content: b64 };
    if (sha) body.sha = sha;
    const put = await gh('PUT', BASE + f.path, body);
    console.log(f.path, '->', put.status, put.status === 200 || put.status === 201 ? 'OK' : (put.j.message || put.j.raw));
  }
})();
