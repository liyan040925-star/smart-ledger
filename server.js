// ===== Mini App 后端服务器(零依赖,Node 内置 http) =====
// 提供:Mini App 页面 + API(initData 校验 / 邀请归因 / 观看进度 / 积分 / 解锁 / Stars 支付)
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// ===== 平台配置(适配不同短剧平台:改这里即可) =====
const CONFIG = {
  botToken: process.env.BOT_TOKEN || '9075999308:AAEom3ylrMpMZ-ikUh1rBkM764TP4aNjrO0',
  botUsername: 'dramarefinery_Bot',
  platformName: process.env.PLATFORM_NAME || 'DramaRefinery',
  groupChatId: process.env.GROUP_CHAT_ID || '-1005661693523', // 群 chat_id(通报用)

  totalEpisodes: 12,
  freeEpisodes: 1,        // 免费集数(第 1 集)
  unlockPerInvite: 3,     // 每次有效邀请解锁集数
  inviteWatchCount: 3,    // 好友需看满几集才算有效邀请
  inviteReward: 300,      // 邀请人奖励积分(好友看满 3 集)
  newUserBonus: 200,      // 被邀请人奖励积分
  pointsPerEpisode: 100,  // 100 积分 = 1 集
  starsPerEpisode: 100,
  miniAppUrl: 'https://smart-ledger-ruddy.vercel.app/', // Mini App 入口(解锁通知按钮)   // Stars 付费解锁 1 集的价格
};

// ===== 内存数据(测试用,生产换数据库) =====
const users = new Map(); // userId -> { points, invited[], invitedBy, watched[], unlockedUpTo }
const userNames = new Map(); // userId -> username
const urgeCount = {};  // 催更计数(按剧): dramaName -> count

function getUName(userId) { return userNames.get(userId) || ('用户' + userId); }

function getOrCreate(userId) {
  if (!users.has(userId)) {
    users.set(userId, {
      userId,
      points: 0,
      invited: [],      // 我邀请的人
      invitedBy: null,  // 邀请我的人
      watched: new Set(), // 我看过的集
      unlockedUpTo: CONFIG.freeEpisodes, // 已解锁到第几集
      paidEpisodes: new Set(), // 付费解锁的集
      rewardedInviter: false,   // 是否已给邀请人发过奖励
    });
  }
  return users.get(userId);
}

// ===== initData 校验(Telegram 标准 HMAC) =====
function verifyInitData(initData, botToken) {
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return { ok: false, error: 'no hash' };
    params.delete('hash');
    const dataCheckString = Array.from(params.entries())
      .map(([k, v]) => `${k}=${v}`)
      .sort((a, b) => a.localeCompare(b))
      .join('\n');
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const calcHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
    if (calcHash !== hash) return { ok: false, error: 'invalid hash' };
    const user = JSON.parse(params.get('user') || '{}');
    return { ok: true, user };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ===== 解析 initData 拿 userId(本地无 initData 时用 mock) =====
function resolveUser(initData, testUserId) {
  if (initData) {
    const v = verifyInitData(initData, CONFIG.botToken);
    if (v.ok) { const name = [v.user.first_name, v.user.last_name].filter(Boolean).join(' ') || v.user.username || ''; if (name) userNames.set(v.user.id, name); return v.user.id; }
  }
  // 本地测试:无 initData 时,可用 testUserId 指定用户(否则固定 mock)
  if (testUserId) return Number(testUserId);
  return 888888;
}

// ===== 读请求 body =====
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); }
    });
  });
}

function json(res, obj) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

async function sendGroupNotice(text) {
  if (!CONFIG.groupChatId) return;
  await fetch(`https://api.telegram.org/bot${CONFIG.botToken}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: CONFIG.groupChatId, text }),
  }).catch(() => {});
}

// ===== API 处理 =====
async function handleApi(req, res, url) {
  const body = await readBody(req);

  // 1. 初始化:校验身份 + 返回状态
  if (url.pathname === '/api/init' && req.method === 'POST') {
    const userId = resolveUser(body.initData, body.userId);
    const u = getOrCreate(userId);
    json(res, {
      userId,
      points: u.points,
      unlockedUpTo: u.unlockedUpTo,
      totalEpisodes: CONFIG.totalEpisodes,
      freeEpisodes: CONFIG.freeEpisodes,
      inviteWatchCount: CONFIG.inviteWatchCount,
      unlockPerInvite: CONFIG.unlockPerInvite,
      invitedCount: u.invited.length,
      watched: [...u.watched],
      config: { platformName: CONFIG.platformName, pointsPerEpisode: CONFIG.pointsPerEpisode, starsPerEpisode: CONFIG.starsPerEpisode },
    });
    return;
  }

  // 2. 记录邀请关系(好友通过 startapp 短码进来)
  if (url.pathname === '/api/invite' && req.method === 'POST') {
    const inviteeId = resolveUser(body.initData, body.userId);
    const inviterId = body.inviterId; // 从 start_param 解析
    const u = getOrCreate(inviteeId);
    if (inviterId && inviterId !== inviteeId && !u.invitedBy) {
      u.invitedBy = inviterId;
      const inviter = getOrCreate(inviterId);
      if (!inviter.invited.includes(inviteeId)) inviter.invited.push(inviteeId);
      // 被邀请人得 200 积分(新用户福利)
      u.points += CONFIG.newUserBonus;
      await sendGroupNotice(`🎉 ${getUName(inviteeId)} 通过邀请加入,得 ${CONFIG.newUserBonus} 积分!`);
      console.log(`[invite] ${inviterId} 邀请了 ${inviteeId}`);
    }
    json(res, { ok: true, invitedBy: u.invitedBy });
    return;
  }

  // 3. 记录观看进度
  if (url.pathname === '/api/watch' && req.method === 'POST') {
    const userId = resolveUser(body.initData, body.userId);
    const u = getOrCreate(userId);
    const ep = Number(body.episode);
    if (ep) u.watched.add(ep);

    // 我看满 3 集 → 解锁我的邀请人
    let rewarded = false;
    if (u.watched.size >= CONFIG.inviteWatchCount && u.invitedBy && !u.rewardedInviter) {
      u.rewardedInviter = true;
      const inviter = getOrCreate(u.invitedBy);
      inviter.unlockedUpTo = Math.min(inviter.unlockedUpTo + CONFIG.unlockPerInvite, CONFIG.totalEpisodes - 2);
      inviter.points += CONFIG.inviteReward;
      rewarded = true;
      await sendGroupNotice(`🎉 ${getUName(inviter.userId)} 邀请好友解锁了新剧集,积分 +${CONFIG.inviteReward}!`);
      // 给邀请人发解锁通知(Bot 主动推送)
      await fetch(`https://api.telegram.org/bot${CONFIG.botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: u.invitedBy, text: `🎉 你的好友看满 ${CONFIG.inviteWatchCount} 集!已解锁新剧集,积分 +${CONFIG.inviteReward}`, reply_markup: { inline_keyboard: [[{ text: '🔥 继续追剧', web_app: { url: CONFIG.miniAppUrl } }]] } }),
      }).catch((e) => console.error('解锁通知失败', e.message));
    }
    json(res, { ok: true, watched: [...u.watched], rewarded, unlockedUpTo: u.unlockedUpTo, points: u.points });
    return;
  }

  // 4.5 催更(按剧统计)
  // 用积分解锁剧集
  if (url.pathname === '/api/unlock-points' && req.method === 'POST') {
    const userId = resolveUser(body.initData, body.userId);
    const u = getOrCreate(userId);
    const ep = Number(body.episode);
    const cost = CONFIG.pointsPerEpisode;
    if (u.points >= cost) {
      u.points -= cost;
      u.unlockedUpTo = Math.max(u.unlockedUpTo, ep);
      await sendGroupNotice(`💰 ${getUName(userId)} 用 ${cost} 积分解锁了一集!`);
      json(res, { ok: true, points: u.points, unlockedUpTo: u.unlockedUpTo });
    } else {
      json(res, { ok: false, error: '积分不足', points: u.points });
    }
    return;
  }

  if (url.pathname === '/api/urge' && req.method === 'POST') {
    const userId = resolveUser(body.initData, body.userId);
    const drama = body.drama || '默认剧';
    urgeCount[drama] = (urgeCount[drama] || 0) + 1;
    json(res, { ok: true, drama, urgeCount: urgeCount[drama] });
    return;
  }

  // 4. 查询状态
  if (url.pathname === '/api/state' && req.method === 'GET') {
    const userId = Number(url.searchParams.get('userId')) || resolveUser(null);
    const u = getOrCreate(userId);
    json(res, { userId, points: u.points, unlockedUpTo: u.unlockedUpTo, invitedCount: u.invited.length, watched: [...u.watched] });
    return;
  }

  // 5. Stars 支付链接
  if (url.pathname === '/api/invoice' && req.method === 'POST') {
    const userId = resolveUser(body.initData, body.userId);
    const r = await fetch(`https://api.telegram.org/bot${CONFIG.botToken}/createInvoiceLink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `解锁 1 集`,
        description: `${CONFIG.platformName} 用 Stars 解锁下一集`,
        payload: `unlock_${userId}_${Date.now()}`,
        currency: 'XTR',
        prices: [{ label: '解锁 1 集', amount: CONFIG.starsPerEpisode }],
      }),
    }).then((r) => r.json());
    if (r.ok) json(res, { ok: true, invoiceUrl: r.result });
    else json(res, { ok: false, error: r.description });
    return;
  }

  json(res, { ok: false, error: 'unknown api' });
}

// ===== 服务器 =====
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname.startsWith('/api/')) {
    await handleApi(req, res, url);
    return;
  }

  // 静态:返回 Mini App 页面
  if (url.pathname === '/' || url.pathname === '/mini-app.html') {
    const html = fs.readFileSync(path.join(__dirname, 'mini-app.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  res.writeHead(404);
  res.end('not found');
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Mini App 后端已启动:http://localhost:${PORT}`);
  console.log(`平台:${CONFIG.platformName} | 剧集:${CONFIG.totalEpisodes} | 免费:${CONFIG.freeEpisodes}`);
});