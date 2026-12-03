# KeyChat v2.3

[English](README.en.md) · [部署指南](docs/DEPLOYMENT.md) · [加密协议](docs/PROTOCOL.md) · [安全政策](SECURITY.md)

一个以密钥为身份的端到端加密聊天应用，运行在 Cloudflare Workers / Durable Objects 上。默认只实时转发；每个会话可以选择开启最多 24 小时的离线密文投递。服务器不持有消息解密密钥。

![KeyChat 微信风格](docs/screenshots/wechat.png)

[剩余升级清单](docs/REMAINING.md) · [完整路线图](docs/ROADMAP.md)

## v2.3.1

修复首页与聊天页样式失效，精简手机端登录布局；新增群管理员和所有权转移，支持签名历史核验。见 [群角色指南](docs/GROUP-ROLES.md)。所有群成员请刷新页面后使用。

## v2.3.0

新增屏幕共享与设备选择、语音消息、图片元数据清理、加密历史备份、独立通讯录/邀请二维码、历史分页与编辑撤回、认证分片续传。入口与限制见 [v2.3 使用指南](docs/V2.3.md)，逐版记录见 [CHANGELOG](CHANGELOG.md)。新分片附件及编辑/撤回需要双方刷新客户端。

## 功能

- **三套完整界面**：微信风格、QQ 风格、iMessage 风格；桌面双栏、移动端单栏；中文、日本語、English。
- **密码房间**：600,000 轮 PBKDF2，再以 HKDF 分离房间 ID 和认证密钥；非空密码至少 12 个字符。
- **私聊**：身份签名的临时 ECDH + Double Ratchet，六组安全码核对。
- **群聊**：每人独立 Sender Key；成员加入、退出、移除时换钥；房主移除成员、房间人数限制。
- **本地密钥库**：选择仅内存、本地口令加密或支持 PRF 的 Passkey；不明文保存私钥。旧版私钥须明确迁移。
- **抗重放**：签名、持久化去重、实时消息 ±2 分钟时间窗；消息按 256 字节补齐。
- **离线密文**：逐会话选择，需先保存加密密钥库；确认投递后删除，最长 24 小时。
- **加密附件**：浏览器先加密再上传 R2；最多 10 MiB，24 小时有效；文件密钥随加密消息发送。
- **音视频**：私聊 WebRTC，信令经过端到端加密；接听后才请求麦克风/摄像头；可配置 Cloudflare TURN。
- **离线邀请通知**：可安装 PWA、主动订阅 Web Push；通知只显示有新邀请。
- **邀请与拉黑**：允许任何人、仅已有私聊对象或不接受邀请；服务器同时过滤离线邀请推送。支持按聊天地址拉黑私聊和来电，共同群聊不受影响。
- **自动锁定**：可选闲置 1 / 5 / 15 / 30 分钟后锁定，需先保存密钥库；锁定终止通话与 AI 授权。
- **会话归档**：从会话设置归档或恢复，归档列表显示数量与未读提醒；不改变消息接收、历史保留或 AI 授权。
- **会话隐私**：置顶、消息免打扰、输入状态与设备收件回执独立开关；密钥库加密保存偏好。
- **日常聊天**：本地加密备注、ENS 查询、安全 Markdown、输入状态、表情回应、@ 地址提醒。
- **钱包登录**：MetaMask 签署绑定站点和用途的文字，派生独立聊天身份；聊天地址与钱包地址不同。

- **自愿公开用户名**：默认关闭；唯一用户名精确搜索，核实结果后邀请，对方接受后私聊。
- **可靠投递与本地历史**：加密待发队列、断线重试、设备收件回执、引用回复、可选加密历史及本地搜索。
- **AI 接口**：本机 REST / MCP 桥接，按会话授权只读、草稿或发送，可随时撤销；支持消息投递状态查询及 OpenAPI 契约；[接入说明](docs/AI.md)。

用户名设置：**设置 → 公开用户名**。支持 3–32 位英文字母、数字、下划线，字母开头，不区分大小写。开启后用户名、昵称和聊天地址公开；可随时关闭。公开资料 90 天到期，可再次保存续期；旧用户名保护 30 天，之后可能被重新注册，因此长期身份核对应以聊天地址和安全码为准。

## 本地运行

需要 Node.js 24+。

```sh
npm ci
npm run build
npm run dev
```

打开 Wrangler 打印的 localhost 地址。`dev` 仅在 localhost/127.0.0.1 跳过 Turnstile；生产环境默认拒绝未配置的验证。默认配置未绑定 R2、Web Push 或 TURN，相关能力需按部署指南配置。

无需 Cloudflare 登录的完整本地演示（包含模拟 R2）：

```sh
npm run build
node test/server.mjs
```

打开 `http://127.0.0.1:8791`，用两个不同浏览器配置文件/隐私窗口创建身份测试。不要在同一浏览器的多个标签页同时打开同一身份。测试服务器仅供本机开发。

## 使用

1. 创建或导入私钥，先备份。可选择本地口令或 Passkey 加密保存；没有保存的密钥在页面关闭后无法恢复。
2. 与朋友输入相同房间名和密码，或用对方的**聊天地址**发起私聊。
3. 私聊首次建立需双方在线；通过可信渠道核对安全码。
4. 开启离线投递前保存本地密钥库。解锁原浏览器的原会话才能接收旧密文；聊天记录默认不保存，可单独选择在本机加密保存 1 / 7 / 30 天。
5. 在设置中切换主题、语言，主动开启通知；房主可在成员面板移除身份。

Passkey PRF 取决于浏览器与认证器支持，不能保证每台设备都有 Face ID/指纹解锁；不支持时明确选择口令模式。钱包签名派生的身份依赖相同钱包、站点和签名结果，切换域名会改变身份；务必备份聊天私钥，不要向他人泄露派生用签名。

## 界面预览

| QQ 风格 | iMessage 风格 |
|---|---|
| ![QQ](docs/screenshots/qq.png) | ![iMessage](docs/screenshots/imessage.png) |

[登录页](docs/screenshots/login.png) · [手机界面](docs/screenshots/mobile.png)

## 验证与部署

```sh
npm run check                  # 构建、加密单元测试、Miniflare 集成测试
npx playwright install chromium
npm run test:browser           # 双浏览器真实加密通信和 UI 验证
npm audit --audit-level=high
```

已有 Chrome 时可使用 `PLAYWRIGHT_CHANNEL=chrome npm run test:browser`。测试使用虚拟摄像头和麦克风，不采集真实媒体。

GitHub Actions 在 push / PR 时测试；只有 main 的 push 且测试通过才部署 `chat.toumyou.com`。部署依赖 Cloudflare、Turnstile 和 GitHub secrets；可选服务配置、迁移及回滚见 [部署指南](docs/DEPLOYMENT.md)。Dependabot 每周检查 npm 和 Actions。

## 安全边界

v2 是自定义协议实现，尚未经过独立密码学审计，也不与 Signal 协议互通。前向保密不代表正在使用的设备被攻破后仍安全：XSS、恶意浏览器扩展、已解锁设备或旧密钥库备份仍可能暴露密钥。元数据、通信时序和密文长度区间可见。公开房间无密码保护，踢出身份不能阻止同一人另建身份。

v1 房间、会话和密文与 v2 不兼容；v1 API 返回 426。升级后所有客户端需刷新并重新建立会话。详细保证和存储清单见 [协议说明](docs/PROTOCOL.md)，漏洞请遵循 [SECURITY.md](SECURITY.md)。

License: see [LICENSE](LICENSE) (BSD-style terms; original attribution retained).

## v2.2.6 附件体验

支持点击预览静态 PNG/JPEG（每边不超过 4096 像素），解密并验证实际格式后才显示。上传和下载显示传输进度，可在附件交给消息发件箱前取消；关闭预览或锁定会释放预览地址。HTML/SVG 只提供下载。文件仍限制 10 MiB、24 小时有效，尚未提供分片续传、语音消息或 EXIF 清理。取消可能留下待 TTL 清理的密文；到期不能删除对方已经下载的文件。

逐版变化见 [更新日志](CHANGELOG.md) 和 [GitHub Releases](https://github.com/toumyo/keychat/releases)。
