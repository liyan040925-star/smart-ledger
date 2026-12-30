# 海外短剧 Telegram 裂变方案(Bot + Mini App)

零依赖实现,适配不同短剧平台(改 config 即可)。

## 文件说明

| 文件 | 角色 |
|---|---|
| `server.js` | Mini App 后端:initData 校验 / 邀请归因 / 观看进度 / 积分 / 解锁 / Stars 支付 / 催更 |
| `mini-app.html` | Mini App 前端:看剧 / 卡点 / 分享卡片 / 催更 / Stars 解锁 |
| `index.js` | Telegram Bot:群欢迎 / 反广告 / 投票 / 切片 / 战报 / 进度查询 / 榜单 / Stars 命令 |
| `config.js` | Bot 配置(话术 / 投票 / 切片 / 战报 / 奖励) |
| `poster.html` | 积分攻略海报 |

## 本地运行

```bash
# Mini App 后端(提供页面 + API)
node server.js          # http://localhost:3000

# Telegram Bot(群管理,long polling)
node index.js
```

## 配置(Bot Token)

- `server.js` 顶部 `CONFIG.botToken`(或环境变量 `BOT_TOKEN`)
- `config.js` 里 `botToken`

## 平台适配(换平台只改这些)

- `server.js` 的 `CONFIG`:剧集数 / 免费集数 / 解锁规则 / 积分奖励 / Stars 价格
- `config.js`:平台名 / 话术 / 投票选项 / 切片 / 战报时间 / 反广告关键词

## 部署

1. 推到此 GitHub 仓库;
2. Render / Railway 等平台新建 Web Service,启动命令 `npm start`(即 `node server.js`);
3. 配置环境变量 `BOT_TOKEN`;
4. 拿到 https 地址后,在 BotFather 里把 Mini App URL 指向它。