// TGFission SDK - 短剧平台 TG 裂变组件(非侵入式)
// 平台网页引入本脚本后,在卡点处调 TGFission.unlock()
(function () {
  const config = { platformId: 'default', apiBase: '' };

  async function api(path, body = {}) {
    const r = await fetch((config.apiBase || '') + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return r.json();
  }

  function tgEnv() {
    const tg = (window.Telegram && window.Telegram.WebApp) || null;
    return tg && tg.initData ? tg : null;
  }

  function init(cfg) {
    Object.assign(config, cfg || {});
    const tg = tgEnv();
    if (tg) { try { tg.ready(); tg.expand(); } catch (e) {} }
  }

  function showModal(opts) {
    const overlay = document.createElement('div');
    overlay.className = 'tgf-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7);display:flex;justify-content:center;align-items:center;z-index:99999;padding:24px;font-family:-apple-system,sans-serif;';
    overlay.innerHTML = '<div style="background:#1c2028;border-radius:16px;padding:22px;width:100%;max-width:340px;color:#e6e8ec;">'
      + '<h3 style="font-size:18px;margin:0 0 12px;">🔒 邀请好友解锁第 ' + opts.episode + ' ' + opts.episodeName + '</h3>'
      + '<p style="font-size:13px;color:#9aa0aa;line-height:1.7;margin:0 0 16px;">邀请 1 位好友看满 ' + opts.inviteWatchCount + ' ' + opts.episodeName + ',立即解锁 ' + opts.unlockPerInvite + ' ' + opts.episodeName + '。<br>好友点进来前 ' + opts.freeEpisodes + ' ' + opts.episodeName + ' 免费,你得 ' + opts.inviteReward + ' ' + opts.currencyName + '。</p>'
      + '<button class="tgf-share" style="display:block;width:100%;padding:13px;border:none;border-radius:10px;background:#ff6b6b;color:#fff;font-size:15px;font-weight:600;cursor:pointer;margin-bottom:10px;">📤 邀请好友解锁</button>'
      + '<div class="tgf-tip" style="font-size:12px;color:#5c6470;text-align:center;margin-bottom:10px;">' + (opts.tg ? '点击后选择 TG 好友/群发送' : '点击复制链接,发给 TG 好友') + '</div>'
      + '<button class="tgf-cancel" style="display:block;width:100%;padding:10px;border:none;border-radius:10px;background:transparent;color:#9aa0aa;font-size:13px;cursor:pointer;">取消</button>'
      + '</div>';
    document.body.appendChild(overlay);
    overlay.querySelector('.tgf-cancel').onclick = () => overlay.remove();
    return overlay;
  }

  async function unlock(opts = {}) {
    const episode = opts.episode || 2;
    const onUnlocked = opts.onUnlocked;
    const tg = tgEnv();
    const initData = tg ? tg.initData : '';
    const state = await api('/api/init', { initData, platformId: config.platformId });
    if (!state || state.userId === undefined) { console.error('TGFission: init 失败'); return; }
    const userId = state.userId;
    const cfg = state.config || {};
    const before = state.unlockedUpTo;
    const inviteLink = 'https://t.me/' + String(cfg.botUsername || 'bot').replace('@', '') + '?startapp=' + userId;

    const modal = showModal({
      episode, tg,
      episodeName: cfg.episodeName || '集',
      currencyName: cfg.currencyName || '积分',
      inviteWatchCount: cfg.inviteWatchCount || 3,
      unlockPerInvite: cfg.unlockPerInvite || 3,
      freeEpisodes: cfg.freeEpisodes || 1,
      inviteReward: cfg.inviteReward || 300,
    });

    const shareBtn = modal.querySelector('.tgf-share');
    const tip = modal.querySelector('.tgf-tip');
    shareBtn.onclick = () => {
      if (tg && tg.shareMessage && tg.savePreparedInlineMessage) {
        tg.savePreparedInlineMessage('inv_' + Date.now(), {
          type: 'article', id: 'inv',
          title: '帮我看 ' + (cfg.inviteWatchCount || 3) + ' 集,解锁后续剧情',
          description: '这 ' + (cfg.inviteWatchCount || 3) + ' 集你免费',
          input_message_content: { message_text: '🎬 帮我看短剧,解锁后续剧情!' },
          reply_markup: { inline_keyboard: [[{ text: '🎬 开始看', url: inviteLink }]] },
        }, (res) => {
          if (res && res.id) tg.shareMessage(res.id, () => { tip.textContent = '✅ 已发出邀请,好友看满后自动解锁'; });
          else { tip.textContent = '分享失败,请复制链接: ' + inviteLink; }
        });
      } else {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(inviteLink).then(() => { tip.textContent = '✅ 链接已复制,发给 TG 好友'; });
        } else { tip.textContent = '邀请链接: ' + inviteLink; }
      }
    };

    // 轮询解锁状态(好友看满后自动解锁)
    const timer = setInterval(async () => {
      const t = tgEnv();
      const id = t ? t.initData : '';
      const s = await api('/api/init', { initData: id, platformId: config.platformId });
      if (s && s.unlockedUpTo > before) {
        clearInterval(timer);
        modal.remove();
        if (onUnlocked) onUnlocked(s);
      }
    }, 3000);
  }

  window.TGFission = { init, unlock };
})();