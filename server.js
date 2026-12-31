// ===== 短剧裂变统一服务(多平台可配置) =====
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('./config-store');

// 数据(按 platformId 隔离)
const data = new Map(); // platformId -> { users: Map, userNames: Map, urgeCount: {} }
function getData(pid) {
  if (!data.has(pid)) data.set(pid, { users: new Map(), userNames: new Map(), urgeCount: {} });
  return data.get(pid);
}

// ===== 工具 =====
function getOrCreate(d, userId, freeEpisodes) {
  if (!d.users.has(userId)) {
    d.users.set(userId, { userId, points: 0, invited: [], invitedBy: null, watched: new Set(), unlockedUpTo: freeEpisodes, rewardedInviter: false });
  }
  return d.users.get(userId);
}
function getUName(d, userId) { return d.userNames.get(userId) || ('用户' + userId); }
function renderText(tpl, config) {
  return tpl.replace(/\{currency\}/g, config.currency.name).replace(/\{episode\}/g, config.episode.name).replace(/\{platform\}/g, config.platformName);
}
function verifyInitData(initData, botToken) {
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return { ok: false };
    params.delete('hash');
    const dcs = Array.from(params.entries()).map(([k, v]) => `${k}=${v}`).sort((a, b) => a.localeCompare(b)).join('\n');
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const calc = crypto.createHmac('sha256', secretKey).update(dcs).digest('hex');
    if (calc !== hash) return { ok: false };
    return { ok: true, user: JSON.parse(params.get('user') || '{}') };
  } catch (e) { return { ok: false }; }
}
function resolveUser(d, initData, config, testUserId) {
  if (initData) {
    const v = verifyInitData(initData, config.botToken);
    if (v.ok) {
      const name = [v.user.first_name, v.user.last_name].filter(Boolean).join(' ') || v.user.username || '';
      if (name) d.userNames.set(v.user.id, name);
      return v.user.id;
    }
  }
  if (testUserId) return Number(testUserId);
  return 888888;
}
async function sendGroupNotice(config, text) {
  if (!config.groupChatId) return;
  await fetch(`https://api.telegram.org/bot${config.botToken}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: config.groupChatId, text }),
  }).catch(() => {});
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}
function json(res, obj) { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); }

// ===== 裂变 API(按 platformId) =====
async function handleApi(req, res, url) {
  const body = await readBody(req);
  const pid = url.searchParams.get('platformId') || body.platformId || 'default';
  const config = store.getConfig(pid);
  if (!config) return json(res, { ok: false, error: 'platform not found: ' + pid });
  const d = getData(pid);

  if (url.pathname === '/api/init') {
    const userId = resolveUser(d, body.initData, config, body.userId);
    const u = getOrCreate(d, userId, config.freeEpisodes);
    json(res, { userId, points: u.points, unlockedUpTo: u.unlockedUpTo, totalEpisodes: config.totalEpisodes, freeEpisodes: config.freeEpisodes, inviteWatchCount: config.inviteWatchCount, unlockPerInvite: config.unlockPerInvite, invitedCount: u.invited.length, watched: [...u.watched], config: { platformId: pid, platformName: config.platformName, currencyName: config.currency.name, episodeName: config.episode.name, pointsPerEpisode: config.pointsPerEpisode, starsPerEpisode: config.starsPerEpisode, inviteReward: config.inviteReward } });
    return;
  }
  if (url.pathname === '/api/invite') {
    const inviteeId = resolveUser(d, body.initData, config, body.userId);
    const inviterId = body.inviterId;
    const u = getOrCreate(d, inviteeId, config.freeEpisodes);
    if (inviterId && inviterId !== inviteeId && !u.invitedBy) {
      u.invitedBy = inviterId;
      const inviter = getOrCreate(d, inviterId, config.freeEpisodes);
      if (!inviter.invited.includes(inviteeId)) inviter.invited.push(inviteeId);
      u.points += config.newUserBonus;
      await sendGroupNotice(config, renderText(`🎉 ${getUName(d, inviteeId)} 通过邀请加入,得 ${config.newUserBonus} {currency}!`, config));
    }
    json(res, { ok: true, invitedBy: u.invitedBy });
    return;
  }
  if (url.pathname === '/api/watch') {
    const userId = resolveUser(d, body.initData, config, body.userId);
    const u = getOrCreate(d, userId, config.freeEpisodes);
    const ep = Number(body.episode);
    if (ep) u.watched.add(ep);
    let rewarded = false;
    if (u.watched.size >= config.inviteWatchCount && u.invitedBy && !u.rewardedInviter) {
      u.rewardedInviter = true;
      const inviter = getOrCreate(d, u.invitedBy, config.freeEpisodes);
      inviter.unlockedUpTo = Math.min(inviter.unlockedUpTo + config.unlockPerInvite, config.totalEpisodes - 2);
      inviter.points += config.inviteReward;
      rewarded = true;
      await sendGroupNotice(config, renderText(`🎉 ${getUName(d, inviter.userId)} 邀请好友解锁了新剧集,{currency} +${config.inviteReward}!`, config));
      await fetch(`https://api.telegram.org/bot${config.botToken}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: u.invitedBy, text: renderText(`🎉 你的好友看满 ${config.inviteWatchCount} {episode}!已解锁新剧集,{currency} +${config.inviteReward}`, config), reply_markup: { inline_keyboard: [[{ text: '🔥 继续追剧', web_app: { url: config.miniAppUrl } }]] } }),
      }).catch(() => {});
    }
    json(res, { ok: true, watched: [...u.watched], rewarded, unlockedUpTo: u.unlockedUpTo, points: u.points });
    return;
  }
  if (url.pathname === '/api/unlock-points') {
    const userId = resolveUser(d, body.initData, config, body.userId);
    const u = getOrCreate(d, userId, config.freeEpisodes);
    const ep = Number(body.episode);
    const cost = config.pointsPerEpisode;
    if (u.points >= cost) {
      u.points -= cost;
      u.unlockedUpTo = Math.max(u.unlockedUpTo, ep);
      await sendGroupNotice(config, renderText(`💰 ${getUName(d, userId)} 用 ${cost} {currency} 解锁了一{episode}!`, config));
      json(res, { ok: true, points: u.points, unlockedUpTo: u.unlockedUpTo });
    } else {
      json(res, { ok: false, error: '积分不足', points: u.points });
    }
    return;
  }
  if (url.pathname === '/api/urge') {
    const drama = body.drama || config.platformName;
    d.urgeCount[drama] = (d.urgeCount[drama] || 0) + 1;
    json(res, { ok: true, drama, urgeCount: d.urgeCount[drama] });
    return;
  }
  if (url.pathname === '/api/invoice') {
    const r = await fetch(`https://api.telegram.org/bot${config.botToken}/createInvoiceLink`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '解锁 1 集', description: '用 Stars 解锁下一集', payload: 'unlock_' + Date.now(), currency: 'XTR', prices: [{ label: '解锁 1 集', amount: config.starsPerEpisode }] }),
    }).then((x) => x.json());
    if (r.ok) json(res, { ok: true, invoiceUrl: r.result });
    else json(res, { ok: false, error: r.description });
    return;
  }
  json(res, { ok: false, error: 'unknown api' });
}

// ===== 配置后台 API =====
async function handleAdmin(req, res, url) {
  if (url.pathname === '/api/admin/configs' && req.method === 'GET') {
    return json(res, store.loadConfigs());
  }
  if (url.pathname === '/api/admin/save' && req.method === 'POST') {
    const body = await readBody(req);
    const pid = body.platformId || 'default';
    const saved = store.saveConfig(pid, body.config);
    return json(res, { ok: true, config: saved });
  }
  json(res, { ok: false, error: 'unknown admin api' });
}

// ===== 页面服务 =====
function serveFile(res, filename, type) {
  const p = path.join(__dirname, filename);
  if (!fs.existsSync(p)) { res.writeHead(404); res.end('not found: ' + filename); return; }
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  res.end(fs.readFileSync(p, 'utf8'));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/admin')) return handleAdmin(req, res, url);
  if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
  if (url.pathname === '/sdk.js') return serveFile(res, 'sdk.js', 'text/javascript');
  if (url.pathname === '/admin') return serveFile(res, 'admin.html', 'text/html');
  if (url.pathname === '/docs') return serveFile(res, 'docs.html', 'text/html');
  if (url.pathname === '/demo') return serveFile(res, 'demo-platform.html', 'text/html');
  if (url.pathname === '/app') return serveFile(res, 'index.html', 'text/html');
  if (url.pathname === '/poster.html') return serveFile(res, 'poster.html', 'text/html');
  serveFile(res, 'home.html', 'text/html'); // 默认门户页
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`裂变服务已启动:http://localhost:${PORT} | 配置后台:/admin | 文档:/docs`));