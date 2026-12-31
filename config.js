// ===== 通用配置:换这里的值就能套用到任意短剧平台 =====
module.exports = {
  botToken: '9075999308:AAEom3ylrMpMZ-ikUh1rBkM764TP4aNjrO0',
  botUsername: '@dramarefinery_Bot',
  groupUsername: 'dramarefinery',   // 群 username(投票链接用)
  // 群按钮跳转 Bot 私聊(深链),私聊里再点 web_app 打开 Mini App
  botDeepLink: 'https://t.me/dramarefinery_Bot?startapp=watch',

  // 称呼(不同平台叫法不同)
  currency: { name: '{currency}' },
  episode: { name: '集' },

  platform: {
    name: 'DramaRefinery',
    siteUrl: 'https://smart-ledger-ruddy.vercel.app/',
    miniAppUrl: 'https://smart-ledger-ruddy.vercel.app/',
  },

  // 关键词触发(群聊里说到这些,自动发入口)
  triggerKeywords: ['追剧', '看剧', '免费看', '想看', '短剧', '下一集'],

  // ===== 营销话术({platform} 替换平台名,{name} 替换新成员名) =====
  copy: {
    startText: '🎬 欢迎来到 {platform}!\n\n🔥 全网最爽短剧,免费看\n霸总 · 逆袭 · 甜宠 · 复仇……点开就上头\n\n🏆 邀请好友看剧,冲本周拉新榜\n赢 VIP + {currency}大奖!\n\n👇 点下方按钮,立即追剧',
    welcomeText: '👋 欢迎 {name} 加入 {platform}!\n\n🔥 全网爆款短剧,免费看\n霸总 · 逆袭 · 甜宠 · 复仇……应有尽有\n\n🗳️ 群投票:选首部首发短剧 → 发送 /poll 参与\n🎁 招首批体验官 50 人:送 900 {currency},提前看第 10 集!\n\n💰 邀请好友看满 3 {episode},最高解锁 3 {episode}!(发送 /rules 看攻略)\n🏆 冲周榜赢 VIP + {currency}!\n📊 /progress 查进度 · 🏅 /top 看榜单\n\n👇 点下方按钮,立即追剧',
  },

  // ===== 选剧投票 =====
  poll: {
    question: '首部短剧,你想先看哪一部?',
    options: ['《惊奇队长的冒险》', '《霸道总裁的秘密》', '《逆袭之路》'],
  },

  // ===== 定时切片 =====
  slice: {
    time: '20:00',   // 每天发送时间(24小时制 HH:MM)
    videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',    // 模拟切片视频(上线换短剧切片)
    caption: '🔥 精彩片段抢先看!\n\n🎬 后续剧情更精彩,点下方按钮看完整第 1 {episode} 👇',
    buttonText: '🎬 直达第 1 {episode}',
  },

  // ===== 战报(每天更新置顶) =====
  report: {
    time: '21:00',   // 每天发送战报时间
  },

  // ===== 活动文案 =====
  campaign: {
    voteNotice: '🗳️ 群投票:选首部首发短剧 → 发送 /poll 参与!\n\n🎁 首批体验官招募:从投票者中选 50 人,送 900 {currency},提前看到第 10 集,并反馈第 1 {episode}结尾是否够吸引人。\n\n👇 回复 /poll 参与投票',
  },

  // 反广告配置
  antiSpam: {
    keywords: [
      '微信', 'QQ', '加我', '私聊', '代充', '带赚', '兼职', '互推', '换群',
      '收号', 'USDT', 'usdt', '纸飞机', 'telegram群', '飞机群',
      'earn money', 'free money', 'crypto', 'dm me', 'follow me', 'buy followers'
    ],
    allowedDomains: ['dramarefinery.com'],
    blockExternalLinks: true,
  },

  // 裂变奖励配置(mock,后续接真实账本)
  rewards: {
    inviteRegister: 5,
    newUserBonus: 3,
    groupInvite: 2,
    weeklyTop: '30 天 VIP + 500 {currency}',
  },

  mock: { enabled: true },
};