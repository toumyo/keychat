# 部署与运维 / Deployment

目标：`chat.toumyou.com`。生产环境必须使用 HTTPS，并配置真正的 Turnstile 密钥。此仓库的默认配置不会绕过验证；代码准备好不等于云端服务已经开通。

## 1. Cloudflare 资源

使用拥有该域名的 Cloudflare 账户，启用 Workers、SQLite Durable Objects；若启用附件，再创建私有 R2 bucket（例如 `keychat-ciphertext`）。不要开启 bucket 的公共访问；文件只能走 Worker 的到期检查。

给 bucket 添加 **1 天删除**的 lifecycle 规则作为清理后备。文件 DO alarm 同时负责按 24 小时删除，Worker 在到期后立即拒绝下载。物理删除可能稍晚于过期时间。

在 Turnstile 创建 widget，允许 `chat.toumyou.com`，保存 site key 与 secret key。前端按 `room`、`invite`、`profile` 三个 action 获取 token，后端校验 action、hostname、success。不要用测试密钥上线。

## 2. GitHub Actions

仓库 Settings → Secrets and variables → Actions，设置：

| 类型 | 名称 | 用途 |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | 限定本账户的 Workers 部署权限，按需要允许 R2 与域名绑定 |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 账户 ID |
| Secret | `TURNSTILE_SECRET_KEY` | 真实 Turnstile secret |
| Variable | `TURNSTILE_SITE_KEY` | 真实 Turnstile site key，必填 |
| Variable | `R2_BUCKET` | 可选，已有私有 bucket 名 |
| Variable | `VAPID_PUBLIC_KEY` | 可选，Web Push 公钥 |
| Variable | `VAPID_SUBJECT` | 使用推送时必填，运营方 `mailto:` 或 `https:` 联系地址 |
| Variable | `TURN_KEY_ID` | 可选，Cloudflare TURN Key ID |

`.github/workflows/ci.yml` 在全部 push / PR 运行构建、单元、Miniflare、浏览器与依赖审计；只有 main push 且测试通过才部署。生成的 `wrangler.production.json` 包含自定义域名与可选绑定，不写入 secrets，也不提交到 Git。`production` environment 可按团队要求自行设置。

Dependabot 配置已提供：npm 与 GitHub Actions 每周检查。另在 Settings → Code security 中启用 private vulnerability reporting，以便 SECURITY.md 的私密举报链接可用。原有 Semgrep 集成需要 `SEMGREP_APP_TOKEN`；无 token 时只运行公开规则扫描。

## 3. 本机部署

```sh
npm ci
npm run check
npx playwright install chromium
npm run test:browser
npx wrangler login
```

在当前 shell 设置上表的非机密 variables，然后：

```sh
node scripts/production-config.mjs
npx wrangler secret put TURNSTILE_SECRET_KEY --config wrangler.production.json
npx wrangler deploy --config wrangler.production.json
```

Cloudflare API token 应由环境/凭据管理器注入，不要写进项目、日志或截图。`npm run deploy` 是基础 `wrangler.toml` 部署脚本；使用它前必须手动完善该配置。推荐按上面的生产配置流程操作。

## 4. Web Push（可选）

只生成一组 VAPID 密钥，并安全保存私钥：

```sh
node scripts/generate-vapid.mjs
```

该命令会在**本地终端**输出公钥及私钥 JWK，不要在 CI 或共享终端运行。把公钥放入 `VAPID_PUBLIC_KEY`，设置真实 `VAPID_SUBJECT`；将私钥 JSON 作为 Worker secret：

```sh
npx wrangler secret put VAPID_PRIVATE_JWK --config wrangler.production.json
```

部署后用户主动在设置中启用通知。服务端发送不含 payload 的 Web Push，Service Worker 只显示通用邀请提示。支持的推送服务端点：Google FCM、Mozilla、Apple。iOS 的安装与通知要求由系统控制；设备测试仍需实际平台验证。更换 VAPID 密钥后用户需要重新订阅。

## 5. TURN（可选）

在 Cloudflare Realtime TURN 创建 key，配置 `TURN_KEY_ID`；以 Worker secret 保存 API token：

```sh
npx wrangler secret put TURN_KEY_API_TOKEN --config wrangler.production.json
```

凭据仅由经过聊天身份认证的连接获取，有效期 1 小时。未配置时只提供 STUN；严格 NAT/防火墙环境可能无法建立通话。不要将 API token 下发浏览器。当前实现是浏览器对浏览器 WebRTC，不经 SFU；新增媒体服务器时须重新评估端到端加密保证。

## 6. v1 升级与回滚

- 保留 `v1` 的 Channel migration，新增 `v2` 的 FileObject、Gate；不要重写已有迁移。
- v2 使用新 API 与 DO 名称；v1 会话不能继续或导入历史。通知用户刷新并重新加入。
- 旧版 localStorage 明文 key 不自动登录；用户明确迁移到加密 vault 后删除旧值。
- 先备份现有部署配置并在预览环境验证所有绑定，再切换生产版本。
- 必须回滚时使用 Cloudflare 版本回滚；不要删除持久化类。回到 v1 会恢复旧协议缺陷，应停止敏感聊天并尽快修复。
- 私钥、钱包派生签名、vault 密码、VAPID private key 和 TURN API token 都不是诊断日志。

## 7. 上线验收

使用两个真实设备检查 Turnstile、相同房间、私聊安全码、离线解锁、附件过期；在一台移动网络设备和一台家庭网络设备之间验证 TURN 通话；在各支持设备实际验证 Passkey PRF 与后台通知。自动测试覆盖本地浏览器/模拟服务，不替代这些外部平台验收。

参考：[Workers Actions](https://github.com/cloudflare/wrangler-action)、[Turnstile 服务端验证](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)、[R2 lifecycle](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)、[TURN 凭据](https://developers.cloudflare.com/realtime/turn/generate-credentials/)。

## v2.2 发布说明

新增 Directory 使用 migration `v3`；保留原迁移。已有 v2 身份与会话可继续使用，本地旧快照在成功写入加密 IndexedDB 后迁移。升级前备份身份；所有客户端刷新以获得新功能。新增类迁移可能限制直接回滚到缺少该类的旧版本，应优先使用保留绑定和迁移的修复版本，不删除数据类。

生产配置包含 RELEASE、VERSION_INFO 和功能开关 FILES_ENABLED / CALLS_ENABLED / DIRECTORY_ENABLED / AI_BRIDGE_ENABLED。设置为字符串 false 并重新部署可关闭相应入口；AI 页面开关在刷新后生效，已配对用户仍可主动撤销。已上传文件仍按原到期规则可下载。

预览配置生成：设置 KEYCHAT_DEPLOY_TARGET=staging，以及独立的 STAGING_TURNSTILE_SITE_KEY、STAGING_DOMAIN、STAGING_R2_BUCKET；推送需独立 STAGING_VAPID_PUBLIC_KEY / STAGING_VAPID_SUBJECT。运行 production-config.mjs 将生成 wrangler.staging.json，并拒绝复用已知生产资源。必须另行创建这些资源、配置对应 Worker secrets，才能部署预览站；生成配置不代表资源已创建。

发布后运行 `node scripts/smoke.mjs https://chat.toumyou.com`，核对版本、功能开关和跨域/旧版接口拒绝行为。CI 缺少专用 CLOUDFLARE_API_TOKEN 时明确跳过部署并记录警告；本机 Wrangler 登录不能代替 GitHub 的部署凭据。

## 版本发布约定

每版更新 package.json、锁文件、RELEASE、生产冒烟期望值和生成的 OpenAPI，并在 CHANGELOG.md 记录变化与限制。PR 检查全部通过后合并 main，从 main 对应提交部署并做生产冒烟验证。记录实际 Cloudflare version ID 后创建不可移动的 vX.Y.Z 标签及 GitHub Release；说明包含功能、验证、部署版本和未完成项。历史补录必须注明，不能冒充原发布时间。不要把发布只留在开发分支上。

## v2.3 rollout and rollback

No new DO class or migration is required. Deploy compatible Worker and assets together and ask both peers to refresh after ending active calls/recordings. New multipart attachments and edit/retraction events are not understood by old clients. Existing monolithic attachments remain readable.

Do not blindly restore the pre-v2.3 Worker: its FileObject cannot serve or clean multipart keys correctly. Keep the new file handler and TTL cleanup when applying a forward fix or disabling uploads. Older clients also omit newly added local contacts, archives and resume-plan fields when saving; export history and preserve the current vault before any deliberate downgrade. The one-day R2 lifecycle is only a cleanup backstop, not a substitute for compatible code.
