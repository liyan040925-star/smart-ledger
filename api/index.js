// Vercel serverless 版 Mini App API(零依赖)
const crypto = require('crypto');

const CONFIG = {
  botToken: process.env.BOT_TOKEN || '9075999308:AAEom3ylrMpMZ-ikUh1rBkM764TP4aNjrO0',
  botUsername: 'dramarefinery_Bot',
  platformName: process.env.PLATFORM_NAME || 'DramaRefinery',
  // 称呼(不同平台叫法不同)
  currency: { name: '积分' },
  episode: { name: '集' },
  groupChatId: process.env.GROUP_CHAT_ID || '-1005661693523', // 群 chat_id(通报用)
  totalEpisodes: 12,
  freeEpisodes: 1,
  unlockPerInvite: 3,
  inviteWatchCount: 3,
  inviteReward: 300,
  newUserBonus: 200,
  pointsPerEpisode: 100,
  starsPerEpisode: 100,
  miniAppUrl: 'https://smart-ledger-ruddy.vercel.app/', // Mini App 入口(解锁通知按钮)
};

const users = new Map();
const userNames = new Map(); // userId -> username
const urgeCount = {};

function renderText(tpl) {
  return tpl.replace(/\{currency\}/g, CONFIG.currency.name).replace(/\{episode\}/g, CONFIG.episode.name).replace(/\{platform\}/g, CONFIG.platformName);
}

function getUName(userId) { return userNames.get(userId) || ('用户' + userId); }

function getOrCreate(userId) {
  if (!users.has(userId)) {
    users.set(userId, { userId, points: 0, invited: [], invitedBy: null, watched: new Set(), unlockedUpTo: CONFIG.freeEpisodes, rewardedInviter: false });
  }
  return users.get(userId);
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

function resolveUser(initData, testUserId) {
  if (initData) { const v = verifyInitData(initData, CONFIG.botToken); if (v.ok) { const name = [v.user.first_name, v.user.last_name].filter(Boolean).join(' ') || v.user.username || ''; if (name) userNames.set(v.user.id, name); return v.user.id; } }
  if (testUserId) return Number(testUserId);
  return 888888;
}

function readBody(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => (d += c));
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); } });
  });
}

async function sendGroupNotice(text) {
  if (!CONFIG.groupChatId) return;
  await fetch(`https://api.telegram.org/bot${CONFIG.botToken}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: CONFIG.groupChatId, text }),
  }).catch(() => {});
}

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const body = await readBody(req);
  const send = (obj) => res.status(200).json(obj);

  if (url.pathname === '/api/init') {
    const userId = resolveUser(body.initData, body.userId);
    const u = getOrCreate(userId);
    send({ userId, points: u.points, unlockedUpTo: u.unlockedUpTo, totalEpisodes: CONFIG.totalEpisodes, freeEpisodes: CONFIG.freeEpisodes, inviteWatchCount: CONFIG.inviteWatchCount, unlockPerInvite: CONFIG.unlockPerInvite, invitedCount: u.invited.length, watched: [...u.watched], config: { platformName: CONFIG.platformName, pointsPerEpisode: CONFIG.pointsPerEpisode, starsPerEpisode: CONFIG.starsPerEpisode } });
    return;
  }
  if (url.pathname === '/api/invite') {
    const inviteeId = resolveUser(body.initData, body.userId);
    const inviterId = body.inviterId;
    const u = getOrCreate(inviteeId);
    if (inviterId && inviterId !== inviteeId && !u.invitedBy) {
      u.invitedBy = inviterId;
      const inviter = getOrCreate(inviterId);
      if (!inviter.invited.includes(inviteeId)) inviter.invited.push(inviteeId);
      u.points += CONFIG.newUserBonus;
      await sendGroupNotice(renderText(`🎉 ${getUName(inviteeId)} 通过邀请加入,得 ${CONFIG.newUserBonus} {currency}!`));
    }
    send({ ok: true, invitedBy: u.invitedBy });
    return;
  }
  if (url.pathname === '/api/watch') {
    const userId = resolveUser(body.initData, body.userId);
    const u = getOrCreate(userId);
    const ep = Number(body.episode);
    if (ep) u.watched.add(ep);
    let rewarded = false;
    if (u.watched.size >= CONFIG.inviteWatchCount && u.invitedBy && !u.rewardedInviter) {
      u.rewardedInviter = true;
      const inviter = getOrCreate(u.invitedBy);
      inviter.unlockedUpTo = Math.min(inviter.unlockedUpTo + CONFIG.unlockPerInvite, CONFIG.totalEpisodes - 2);
      inviter.points += CONFIG.inviteReward;
      rewarded = true;
      await sendGroupNotice(renderText(`🎉 ${getUName(inviter.userId)} 邀请好友解锁了新剧集,{currency} +${CONFIG.inviteReward}!`));
      // 给邀请人发解锁通知(Bot 主动推送)
      await fetch(`https://api.telegram.org/bot${CONFIG.botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: u.invitedBy, text: renderText(`🎉 你的好友看满 ${CONFIG.inviteWatchCount} {episode}!已解锁新剧集,{currency} +${CONFIG.inviteReward}`), reply_markup: { inline_keyboard: [[{ text: '🔥 继续追剧', web_app: { url: CONFIG.miniAppUrl } }]] } }),
      }).catch((e) => console.error('解锁通知失败', e.message));
    }
    send({ ok: true, watched: [...u.watched], rewarded, unlockedUpTo: u.unlockedUpTo, points: u.points });
    return;
  }
  if (url.pathname === '/api/unlock-points') {
    const userId = resolveUser(body.initData, body.userId);
    const u = getOrCreate(userId);
    const ep = Number(body.episode);
    const cost = CONFIG.pointsPerEpisode;
    if (u.points >= cost) {
      u.points -= cost;
      u.unlockedUpTo = Math.max(u.unlockedUpTo, ep);
      await sendGroupNotice(renderText(`💰 ${getUName(userId)} 用 ${cost} {currency} 解锁了一{episode}!`));
      send({ ok: true, points: u.points, unlockedUpTo: u.unlockedUpTo });
    } else {
      send({ ok: false, error: '积分不足', points: u.points });
    }
    return;
  }
  if (url.pathname === '/api/urge') {
    const drama = body.drama || '默认剧';
    urgeCount[drama] = (urgeCount[drama] || 0) + 1;
    send({ ok: true, drama, urgeCount: urgeCount[drama] });
    return;
  }
  if (url.pathname === '/api/invoice') {
    const r = await fetch(`https://api.telegram.org/bot${CONFIG.botToken}/createInvoiceLink`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '解锁 1 集', description: '用 Stars 解锁下一集', payload: 'unlock_' + Date.now(), currency: 'XTR', prices: [{ label: '解锁 1 集', amount: CONFIG.starsPerEpisode }] }),
    }).then((x) => x.json());
    if (r.ok) send({ ok: true, invoiceUrl: r.result });
    else send({ ok: false, error: r.description });
    return;
  }
  send({ ok: false, error: 'unknown api' });
};
