// 通用 TG 裂变 Bot(零依赖,Node.js 内置 fetch 直连 Telegram API)
const config = require('./config');
// 从 configs.json 读平台配置(token/称呼/奖励),覆盖 config.js 默认值
const configStore = require('./config-store');
const pc = configStore.getConfig(process.env.PLATFORM_ID || 'default');
if (pc) {
  if (pc.botToken) config.botToken = pc.botToken;
  if (pc.botUsername) config.botUsername = pc.botUsername;
  if (pc.groupUsername) config.groupUsername = pc.groupUsername;
  if (pc.platformName) config.platform.name = pc.platformName;
  if (pc.currency) config.currency = pc.currency;
  if (pc.episode) config.episode = pc.episode;
  if (pc.inviteReward) config.rewards.inviteRegister = pc.inviteReward;
  if (pc.newUserBonus) config.rewards.newUserBonus = pc.newUserBonus;
}
// 热重载:定时重新读配置(称呼/奖励等改后自动生效;token 需重启)
setInterval(() => {
  const p2 = configStore.getConfig(process.env.PLATFORM_ID || 'default');
  if (p2) {
    if (p2.currency) config.currency = p2.currency;
    if (p2.episode) config.episode = p2.episode;
    if (p2.platformName) config.platform.name = p2.platformName;
    if (p2.inviteReward) config.rewards.inviteRegister = p2.inviteReward;
    if (p2.newUserBonus) config.rewards.newUserBonus = p2.newUserBonus;
  }
}, 30000);

const TOKEN = config.botToken;
const API = `https://api.telegram.org/bot${TOKEN}`;

async function callApi(method, params = {}) {
  try {
    const res = await fetch(`${API}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (e) {
    console.error('[API error]', method, e.message);
    return { ok: false, error: e.message };
  }
}

// ===== Mock 数据 =====
const store = new Map();
function renderText(tpl) {
  return tpl.replace(/\{currency\}/g, config.currency.name).replace(/\{episode\}/g, config.episode.name).replace(/\{platform\}/g, config.platform.name);
}

function getState(userId) {
  if (!store.has(userId)) {
    store.set(userId, {
      userId, username: 'u' + userId,
      invites: Math.floor(Math.random() * 8),
      groupInvites: Math.floor(Math.random() * 5),
      points: Math.floor(Math.random() * 300),
    });
  }
  return store.get(userId);
}

// ===== 群 chat_id(定时切片用) =====
let groupChatId = null;

// ===== 反广告 =====
function detectAd(text) {
  const cfg = config.antiSpam;
  const lower = (text || '').toLowerCase();
  for (const kw of cfg.keywords) {
    if (lower.includes(kw.toLowerCase())) return { hit: true, reason: `关键词: ${kw}` };
  }
  if (cfg.blockExternalLinks) {
    const urlRe = /https?:\/\/[^\s]+|www\.[^\s]+|t\.me\/[^\s]+/gi;
    const urls = (text || '').match(urlRe) || [];
    for (const u of urls) {
      const domain = u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0].split('?')[0];
      const allowed = cfg.allowedDomains.some((d) => domain === d || domain.endsWith('.' + d));
      if (!allowed) return { hit: true, reason: `外部链接: ${u}` };
    }
  }
  return { hit: false };
}

// ===== 命令 =====
const HELP_TEXT =
`📋 可用指令
/start - 开始追剧
/poll - 参与选剧投票
/rules - 积分赚取攻略
/pin - 置顶投票活动说明
/buy - 用 Stars 解锁剧集
/slice - 手动发切片(测试)
/report - 手动发战报(测试)
/newnotify - 发新剧通知
/getchatid - 查群 chat_id
/progress - 查询我的邀请进度
/top - 查看本周拉新榜
/help - 帮助`;

async function cmdStart(chatId) {
  const text = config.copy.startText.replace('{platform}', config.platform.name);
  const sr = await callApi('sendMessage', {
    chat_id: chatId, text,
    reply_markup: { inline_keyboard: [[{ text: '🔥 立即追剧', web_app: { url: config.platform.miniAppUrl } }]] },
  });
  if (!sr.ok) console.error('[start FAIL]', sr.description);
}

let pollMessageId = null; // 保存投票消息,避免重复发起

async function cmdPoll(chatId) {
  if (pollMessageId) {
    const link = 'https://t.me/' + config.groupUsername + '/' + pollMessageId;
    await callApi('sendMessage', { chat_id: chatId, text: '🗳️ 投票进行中,点这里参与 👇\n' + link });
    return;
  }
  const r = await callApi('sendPoll', {
    chat_id: chatId,
    question: config.poll.question,
    options: config.poll.options,
    is_anonymous: false,
    type: 'regular',
  });
  if (!r.ok) console.error('[poll FAIL]', r.description);
  else { pollMessageId = r.result.message_id; console.log('[poll] 已发送投票'); }
}

async function cmdRules(chatId) {
  const text = renderText(`💰 {currency} 赚取攻略

- 邀请好友看满 3 {episode}:+300 {currency}(每天最多 5 位)
- 当天看完 1 {episode}:+10 {currency}(每天 1 次)
- 连续 7 天看剧:额外 +30 积分
- 首次绑定 TG 和 App:+100 {currency}
- 新用户首次通过邀请链接打开:好友 +200 {currency}

⭐ 100 {currency} = 1 {episode},{currency} 只用于解锁剧集!`);
  await callApi('sendMessage', { chat_id: chatId, text });
}

async function cmdPin(chatId) {
  const r = await callApi('sendMessage', { chat_id: chatId, text: config.campaign.voteNotice });
  if (r.ok) {
    await callApi('pinChatMessage', { chat_id: chatId, message_id: r.result.message_id });
    console.log('[pin] 已置顶活动说明');
  } else {
    console.error('[pin FAIL]', r.description);
  }
}

// ===== Stars 支付:生成支付链接 =====
async function cmdBuy(chatId) {
  const r = await callApi('createInvoiceLink', {
    title: '解锁 1 集',
    description: '用 Telegram Stars 解锁下一集',
    payload: 'unlock_ep_' + Date.now(),
    currency: 'XTR',           // XTR = Telegram Stars
    prices: [{ label: '解锁 1 集', amount: 100 }],  // 100 Stars
  });
  if (r.ok) {
    await callApi('sendMessage', {
      chat_id: chatId,
      text: '⭐ 用 Stars 解锁 1 集(100 Stars):\n' + r.result,
    });
  } else {
    console.error('[buy FAIL]', r.description);
    await callApi('sendMessage', { chat_id: chatId, text: '⚠️ 生成支付链接失败:' + (r.description || r.error) });
  }
}

// ===== 手动触发(测试用) =====
async function cmdGetChatId(chatId) {
  await callApi('sendMessage', { chat_id: chatId, text: '本群 chat_id: ' + chatId + '\n\n把这个数字填到 GROUP_CHAT_ID 环境变量,即可启用群内通报(解锁/得奖播报)。' });
}

async function cmdNewNotify(chatId) {
  if (!groupChatId) {
    await callApi('sendMessage', { chat_id: chatId, text: '⚠️ 未记录群 chat_id,请先在群里发条消息' });
    return;
  }
  const text = `🎬 新剧上线!\n\n🔥 《新剧名》今天开播,前 1 集免费\n霸总 · 逆袭 · 甜宠 · 复仇……应有尽有\n\n👇 点下方按钮立即追剧`;
  const r = await callApi('sendMessage', {
    chat_id: groupChatId, text,
    reply_markup: { inline_keyboard: [[{ text: '🔥 立即追剧', url: config.botDeepLink }]] },
  });
  await callApi('sendMessage', { chat_id: chatId, text: r.ok ? '✅ 新剧通知已发到群' : '❌ ' + (r.description || r.error) });
}
async function cmdSlice(chatId) {
  if (!groupChatId) {
    await callApi('sendMessage', { chat_id: chatId, text: '⚠️ 未记录群 chat_id,请先在群里发条消息' });
    return;
  }
  const r = await sendSliceToGroup();
  await callApi('sendMessage', { chat_id: chatId, text: r.ok ? '✅ 切片已发送到群' : '❌ ' + (r.description || r.error) });
}

async function cmdReport(chatId) {
  if (!groupChatId) {
    await callApi('sendMessage', { chat_id: chatId, text: '⚠️ 未记录群 chat_id,请先在群里发条消息' });
    return;
  }
  const r = await callApi('sendMessage', { chat_id: groupChatId, text: generateReport() });
  if (r.ok) await callApi('pinChatMessage', { chat_id: groupChatId, message_id: r.result.message_id });
  await callApi('sendMessage', { chat_id: chatId, text: r.ok ? '✅ 战报已发送到群' : '❌ ' + (r.description || r.error) });
}
async function cmdProgress(chatId, userId) {
  const s = getState(userId);
  const text =
`📊 你的邀请进度(mock)
- 已邀请观看(看满 3 {episode}):${s.invites} 人
- 当前 {currency}:${s.points}

🏆 再邀请 ${Math.max(0, 10 - s.invites)} 位好友看满 3 {episode},冲击本周 Top10!`;
  await callApi('sendMessage', { chat_id: chatId, text });
}

async function cmdTop(chatId) {
  const list = [];
  for (let i = 0; i < 10; i++) list.push({ name: '用户' + (1000 + i), count: 20 - i * 2 });
  const lines = list.map((u, i) => `${['🥇','🥈','🥉'][i] || (i+1)+'.'} ${u.name} - ${u.count} 人`);
  const text = `🏆 本周拉新榜(mock)\n\n${lines.join('\n')}\n\n邀请好友看剧,冲榜赢 VIP + {currency}!`;
  await callApi('sendMessage', { chat_id: chatId, text });
}

async function handleCommand(msg) {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const cmd = (msg.text || '').split(' ')[0].split('@')[0];
  switch (cmd) {
    case '/start': await cmdStart(chatId); break;
    case '/poll': await cmdPoll(chatId); break;
    case '/rules': await cmdRules(chatId); break;
    case '/pin': await cmdPin(chatId); break;
    case '/buy': await cmdBuy(chatId); break;
    case '/slice': await cmdSlice(chatId); break;
    case '/report': await cmdReport(chatId); break;
    case '/newnotify': await cmdNewNotify(chatId); break;
    case '/getchatid': await cmdGetChatId(chatId); break;
    case '/progress': await cmdProgress(chatId, userId); break;
    case '/top': await cmdTop(chatId); break;
    case '/help':
    default: await callApi('sendMessage', { chat_id: chatId, text: HELP_TEXT });
  }
}

// ===== 消息入口 =====
async function handleUpdate(upd) {
  if (upd.chat_join_request) {
    await callApi('approveChatJoinRequest', {
      chat_id: upd.chat_join_request.chat.id,
      user_id: upd.chat_join_request.from.id,
    });
    return;
  }

  // Stars 支付回调
  if (upd.pre_checkout_query) {
    await callApi('answerPreCheckoutQuery', { pre_checkout_query_id: upd.pre_checkout_query.id, ok: true });
    return;
  }
  if (upd.message && upd.message.successful_payment) {
    console.log('[payment] 支付成功, payload=' + upd.message.successful_payment.invoice_payload);
    await callApi('sendMessage', { chat_id: upd.message.chat.id, text: '✅ 支付成功,已解锁!后续接真实发货逻辑' });
    return;
  }

  const msg = upd.message;
  if (!msg) return;
  const chatId = msg.chat.id;
  const isGroup = msg.chat.type === 'group' || msg.chat.type === 'supergroup';

  // 记录群 chat_id
  if (isGroup) groupChatId = chatId;

  // 1. 入群欢迎
  if (msg.new_chat_members) {
    console.log('[welcome] 触发,新成员数=' + msg.new_chat_members.length);
    for (const m of msg.new_chat_members) {
      if (m.is_bot) continue;
      const name = m.username ? '@' + m.username : (m.first_name || '朋友');
      const welcomeText = config.copy.welcomeText
        .replace('{name}', name)
        .replace('{platform}', config.platform.name);
      const wr = await callApi('sendMessage', {
        chat_id: chatId, text: welcomeText,
        reply_markup: { inline_keyboard: [[{ text: '🔥 立即追剧', url: config.botDeepLink }]] },
      });
      if (!wr.ok) console.error('[welcome FAIL]', wr.description);
    }
    return;
  }

  // 2. 命令
  if (msg.text && msg.text.startsWith('/')) {
    await handleCommand(msg);
    return;
  }

  // 2.5 关键词触发(群聊里说到追剧等,自动发入口)
  if (isGroup && msg.text) {
    const kw = config.triggerKeywords.find((k) => (msg.text || '').includes(k));
    if (kw && !msg.text.startsWith('/')) {
      await callApi('sendMessage', {
        chat_id: chatId,
        text: '🔥 想看剧?点这里直接追 👇',
        reply_markup: { inline_keyboard: [[{ text: '🔥 立即追剧', url: config.botDeepLink }]] },
      });
      return;
    }
  }

  // 3. 反广告(仅群聊)
  if (isGroup && msg.text) {
    const ad = detectAd(msg.text);
    if (ad.hit) {
      await callApi('deleteMessage', { chat_id: chatId, message_id: msg.message_id });
      await callApi('banChatMember', { chat_id: chatId, user_id: msg.from.id });
      const who = msg.from.username ? '@' + msg.from.username : msg.from.id;
      await callApi('sendMessage', { chat_id: chatId, text: `🚫 已移除广告用户 ${who}(原因:${ad.reason})` });
      console.log('[anti-spam]', who, ad.reason);
    }
  }
}

// ===== 定时切片 =====
// 发送切片(有视频发视频,否则发文字)
async function sendSliceToGroup() {
  const btn = { inline_keyboard: [[{ text: config.slice.buttonText, url: config.botDeepLink }]] };
  if (config.slice.videoUrl) {
    return await callApi('sendVideo', { chat_id: groupChatId, video: config.slice.videoUrl, caption: config.slice.caption, reply_markup: btn });
  }
  return await callApi('sendMessage', { chat_id: groupChatId, text: config.slice.caption, reply_markup: btn });
}
let lastSliceDate = null;
function scheduleSlice() {
  const [h, m] = config.slice.time.split(':').map(Number);
  setInterval(async () => {
    const now = new Date();
    const today = now.toDateString();
    if (now.getHours() === h && now.getMinutes() === m && lastSliceDate !== today) {
      lastSliceDate = today;
      if (groupChatId) {
        const r = await sendSliceToGroup();
        console.log('[slice] 发送结果:', r.ok ? 'OK' : r.description);
      } else {
        console.log('[slice] 跳过:尚未记录群 chat_id');
      }
    }
  }, 30000);
}

// ===== 每日战报 =====
function generateReport() {
  const today = new Date().toLocaleDateString('zh-CN');
  const unlockedUsers = Math.floor(Math.random() * 30) + 5;  // 今日解锁人数
  const teams = Math.floor(Math.random() * 10) + 3;          // 组队完成
  const urgings = [['《惊奇队长的冒险》', 120], ['《霸道总裁的秘密》', 86], ['《逆袭之路》', 54]];  // 按剧统计
  const lines = urgings.map((u, i) => `${['🥇','🥈','🥉'][i]} ${u[0]} - ${u[1]} 次`);
  return `📊 今日战报(${today})\n\n🔓 今日解锁人数:${unlockedUsers} 人\n🤝 组队完成:${teams} 队\n\n🔥 催更榜 Top3(按剧)\n${lines.join('\n')}`;
}

let lastReportDate = null;
function scheduleReport() {
  const [h, m] = config.report.time.split(':').map(Number);
  setInterval(async () => {
    const now = new Date();
    const today = now.toDateString();
    if (now.getHours() === h && now.getMinutes() === m && lastReportDate !== today) {
      lastReportDate = today;
      if (groupChatId) {
        const r = await callApi('sendMessage', { chat_id: groupChatId, text: generateReport() });
        if (r.ok) await callApi('pinChatMessage', { chat_id: groupChatId, message_id: r.result.message_id });
        console.log('[report] 发送结果:', r.ok ? 'OK' : r.description);
      } else {
        console.log('[report] 跳过:未记录群 chat_id');
      }
    }
  }, 30000);
}
// ===== 启动 =====
async function main() {
  await callApi('setMyCommands', {
    commands: [
      { command: 'start', description: '开始追剧' },
      { command: 'poll', description: '参与选剧投票' },
      { command: 'rules', description: '积分赚取攻略' },
      { command: 'pin', description: '置顶投票活动' },
      { command: 'buy', description: '用 Stars 解锁剧集' },
      { command: 'slice', description: '手动发切片' },
      { command: 'report', description: '手动发战报' },
      { command: 'newnotify', description: '发新剧通知' },
      { command: 'getchatid', description: '查群 chat_id' },
      { command: 'progress', description: '查询邀请进度' },
      { command: 'top', description: '本周拉新榜' },
      { command: 'help', description: '帮助' },
    ],
  });

  let offset = 0;
  async function poll() {
    try {
      const res = await fetch(`${API}/getUpdates?offset=${offset}&timeout=30`);
      const data = await res.json();
      if (data.ok && data.result) {
        for (const upd of data.result) {
          offset = upd.update_id + 1;
          await handleUpdate(upd);
        }
      } else if (!data.ok) {
        console.error('[getUpdates]', data.description);
      }
    } catch (e) {
      console.error('[poll error]', e.message);
    }
    setTimeout(poll, 1000);
  }

  console.log(`🤖 Bot 已启动:${config.botUsername}`);
  console.log(`平台:${config.platform.name} | 定时切片:${config.slice.time} | 战报:${config.report.time} | 投票:${config.poll.options.length} 选项`);
  scheduleSlice();
  scheduleReport();
  poll();
}

main();