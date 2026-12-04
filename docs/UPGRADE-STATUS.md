# 最新交付状态

v2.3.8 已于 2026-12-04 合并 main 并发布，部署提交 `771ae174806fca30ed9ebc8c2e3a805f9bd94cac`，Cloudflare 版本 `eb566351-a5ca-4f27-91a4-6dfe2be724ec`。新增手动加密视频预览及锁定资源清理，中日英入口和手机布局已检查。41 单元/安全、12 Miniflare、28 浏览器场景（共 81 项）、PR/main CI、安全扫描及生产冒烟通过，依赖审计 0 漏洞。main 首次停滞于系统依赖安装，重跑完整通过；部署传播后的线上版本已核对。本次使用本机 Wrangler 发布，自动部署仍缺专用 CI token。具体编码支持依赖浏览器，真实平台编码器验收仍待完成。见 [v2.3.8 Release](https://github.com/toumyo/keychat/releases/tag/v2.3.8) 和 [视频预览指南](VIDEO-PREVIEW.md)。

v2.3.7 已于 2026-12-04 合并 main 并发布，部署提交 `2de8f76d1601b7864764d5990112ba2b93d3088e`，Cloudflare 版本 `93ec5d0a-481d-49fe-9085-66c32dc8528a`。审批历史无损压缩，操作容量由 32 次提高至 128 次，保留全部签名和防回滚验证。40 单元/安全、12 Miniflare、27 浏览器场景（共 79 项）、PR/main CI、安全扫描和生产冒烟通过，依赖审计 0 漏洞。PR/main 首次安装环境停滞，重跑均完整通过。本次使用本机 Wrangler 发布；自动部署仍缺专用 CI token。所有成员需刷新，写入新编码后不可回滚旧版；可裁剪检查点仍未实现。见 [v2.3.7 Release](https://github.com/toumyo/keychat/releases/tag/v2.3.7) 和 [入群指南](GROUP-ADMISSION.md)。

v2.3.6 已于 2026-12-03 合并 main 并发布，部署提交 `051a94c3289c79cb1e2403b964b7c28da469ff3b`，Cloudflare 版本 `7b28ada0-74b5-4839-8975-d30e7074b2e3`。新增群主签名的仅限邀请模式，切换清空申请并保留当前及已有批准成员；手机界面已检查。39 单元/安全、12 Miniflare、26 浏览器场景（共 77 项）、PR/main CI、安全扫描及生产冒烟通过，依赖扫描 0 漏洞。自动部署仍缺专用 CI token，本次通过本机 Wrangler 发布。使用前所有成员请刷新。见 [v2.3.6 Release](https://github.com/toumyo/keychat/releases/tag/v2.3.6) 和 [入群指南](GROUP-ADMISSION.md)。

v2.3.5 已于 2026-12-03 合并 main 并发布，部署提交 `a93085b22eabc2c559aff1f16d216be1bb833d95`，Cloudflare 版本 `ff6e2c16-d65b-4f64-b24b-a73e2907d63d`。审批群支持签名撤销非成员加入资格；在线及保留中的离线成员由服务端保护，手机布局已检查。38 单元/安全、12 Miniflare、25 浏览器场景（共 75 项）、PR/main CI、安全扫描及生产冒烟通过，依赖扫描 0 漏洞。本次使用本机 Wrangler 发布；自动部署仍缺专用 CI token。所有成员使用新操作前请刷新。见 [v2.3.5 Release](https://github.com/toumyo/keychat/releases/tag/v2.3.5) 和 [入群指南](GROUP-ADMISSION.md)。

v2.3.4 已于 2026-12-03 合并 main 并发布，部署提交 `3e6d616d6ae5e9391e37e365727ebf09815f044d`，Cloudflare 版本 `c422abe2-088c-4c05-aad5-32e2e6b0f1a7`。审批群支持管理员按聊天地址预先邀请。38 单元/安全、12 Miniflare、24 浏览器场景（共 74 项）、PR/main CI、安全扫描及生产冒烟通过。本次通过本机 Wrangler 发布，自动部署仍缺专用 CI token。邀请不发送通知、不自动分享密码，仍计入 32 次审批操作预算；所有成员需刷新网页。见 [入群指南](GROUP-ADMISSION.md) 和 [v2.3.4 Release](https://github.com/toumyo/keychat/releases/tag/v2.3.4)。

v2.3.3 已于 2026-12-03 合并 main 并发布，部署提交 `f77f7e1c3bd5efe837cd9826f61b7e28ccf9f2d3`，Cloudflare 版本 `2ca45ec9-b98e-4331-842c-f5a39ba3f254`。修复 AI 搜索分页，增加发送者、消息类型和时间筛选，补齐撤回正文过滤及 REST/MCP/OpenAPI 契约。37 单元/安全、12 集成、23 浏览器场景（共 72 项）、PR/main CI、安全扫描和生产冒烟通过。自动部署仍缺专用 CI token，本次通过本机 Wrangler 发布。网页刷新后使用；本机 Bridge/MCP 需重启。详见 [v2.3.3 Release](https://github.com/toumyo/keychat/releases/tag/v2.3.3) 和 [剩余 10 个工作包](REMAINING.md)。

v2.3.2 已于 2026-12-03 合并 main 并发布，部署提交 `c011ee23cba43c26756e2f4053e66eb6ffeecc3e`，Cloudflare 版本 `160482ed-630d-45b5-ad38-caba1df22307`。新增可选入群审批、签名决策核验、待审批身份隔离、申请过期及拒绝冷却，手机审批界面已截图检查。36 单元/安全、12 集成、23 浏览器场景、PR/main CI、安全扫描和生产冒烟通过。每群暂限 32 次审批操作，详见 [入群审批指南](GROUP-ADMISSION.md)。

v2.3.1 已于 2026-12-03 合并 main 并发布，部署提交 `f0bc52b8188d0fcd092e78cd104854473d0af2ff`，Cloudflare 版本 `14fa2fe7-40c2-4c17-a558-3b44b6a25510`。修复 v2.3.0 的 CSS 被 HTML 覆盖导致全站样式失效的问题，恢复三主题、改进首页和手机布局，并加入 CSS 构建检查、真实布局断言与生产样式冒烟。新增签名群角色管理和所有权转移。34 单元、12 集成、22 浏览器场景、PR CI、安全扫描及生产冒烟通过。使用限制见 [群角色指南](GROUP-ROLES.md)。

v2.3.0 已于 2026-12-03 合并 main 并发布至 https://chat.toumyou.com ，部署提交 `3df5a60605f264ac2a5e6dc327f119a57f89ac53`，Cloudflare 版本 `50585363-39d4-4ae6-8bb1-7df20c4b7c78`。32 单元、12 Miniflare 集成、21 浏览器场景、PR/main CI、安全扫描和生产冒烟通过，npm audit 为 0 漏洞。本版包含通话增强、语音、图片元数据清理、历史档案、通讯录/二维码、分页/编辑撤回、分片续传，并修复首次邀请的登录竞态。群角色草稿不在发布范围。见 [v2.3.0 Release](https://github.com/toumyo/keychat/releases/tag/v2.3.0) 和 [使用指南](V2.3.md)。

v2.2.6 已于 2026-12-02 合并 main 并发布至 https://chat.toumyou.com ，Cloudflare 版本 `772288ac-e1de-4060-b7c6-0e8ac4c5e695`，部署代码提交 `f0cd202`。23 项单元测试、12 项 Miniflare 检查、14 项浏览器场景、PR CI、安全扫描及生产冒烟通过，npm audit 为 0 漏洞。新增静态图片预览、附件传输进度与取消，并修复 ws 传递依赖。PR #1/#2 均已合并；逐版变化见 [CHANGELOG](../CHANGELOG.md) 和 [Releases](https://github.com/toumyo/keychat/releases)。

上一版 v2.2.5 发布至 https://chat.toumyou.com ，版本 `7ac6467a-776a-4b09-a212-e5b5325bdf42`。本地 21 项单元测试、12 项 Miniflare 检查、12 项浏览器测试通过；每次提交的 CI 结果以 PR #2 为准。

v2.2 提供用户名、加密历史/发件箱、AI Bridge/MCP、通话控制。v2.2.1 增加置顶、免打扰和输入/回执开关。v2.2.2 增加邀请许可、地址拉黑及离线推送过滤。v2.2.3 增加可选自动锁定、先隐藏敏感界面再保存的锁定流程，以及通话/AI 权限即时撤销。v2.2.4 增加会话归档/恢复、归档入口未读提示及归档标记加密保存。v2.2.5 增加 AI 消息投递状态查询和自动生成/校验的 OpenAPI 契约。使用与边界见 README、AI.md 和 PROTOCOL.md。

当前后续工作按 10 包整理，见 [剩余升级清单](REMAINING.md)。下面是 v2 历史记录，其历史条目不代表当前版本限制（例如现在已有可选本机历史）。

---

# v2 交付记录 · 2026-12-01

项目：`/Volumes/sun/opencode/keychat`。分支：`codex/security-ui-v2`。

## 已发布

- 生产站点：https://chat.toumyou.com
- Cloudflare 版本：`96794281-68cf-42f7-b5b9-e5f0c527a2c5`
- 生产 `LOCAL_DEV=false`，Turnstile 验证启用。
- 私有 R2 `keychat-ciphertext`，24 小时 DO 清理 + 1 天 lifecycle 后备。
- VAPID Web Push 密钥已注入 Worker；通知须由用户在浏览器主动订阅。
- 生产配置和凭据未提交 Git；本机管理配置保存在用户 `.config/keychat`，仅文件所有者可读。
- GitHub Dependabot alerts、自动安全修复、private vulnerability reporting 已启用。

## 已完成的实现

密码房间慢派生、口令/PRF 加密密钥库、重放防护、长度填充、私聊 Double Ratchet、群聊 Sender Keys 和成员换钥、安全码、可选离线密文、R2 加密附件、PWA/Web Push、WebRTC 音视频、加密备注、ENS、输入状态、回应、提及、安全 Markdown、中日英、钱包派生身份、三套响应式主题、CI/部署工作流、安全政策和中英文文档。

这是自定义协议，未经过独立密码学审计；完整保证和限制见 PROTOCOL.md / SECURITY.md。

## 验证

- 12 项 Node 单元测试：慢派生、填充、ratchet 换钥与乱序、伪造状态保护、群链、vault、指纹/时效、TTL 清理、验证与推送端点、钱包域名隔离、PRF 不支持时安全失败、跨实例配额。
- 12 项 Miniflare 集成检查：签名认证、转发、重放、超时、伪造、邀请、私聊隔离、成员上限、踢出、离线恢复、并发一次性上传许可、v1/跨源拒绝。
- 5 项 Chrome 双端浏览器场景：群聊/Markdown/附件/主题/翻译/手机、私聊/安全码/备注/视频通话、群聊离线恢复、登录迁移、私聊 ratchet 离线恢复。
- npm audit：0 vulnerabilities。
- Wrangler 真实生产绑定 dry-run 通过；已发布并检查首页、v2 配置和 v1 拒绝。

## 外部配置边界

1. **TURN 尚未启用。** 创建 TURN key 的 Cloudflare API 返回 HTTP 403，现有 OAuth 不含 Realtime/Calls 管理权限。直连 WebRTC 已通过虚拟媒体双端测试；严格 NAT 场景需配置 `TURN_KEY_ID` 和 `TURN_KEY_API_TOKEN`。不要将直连测试理解成跨所有网络的连通性保证。
2. **GitHub 自动部署缺 `CLOUDFLARE_API_TOKEN`。** 账户 ID、Turnstile secret 和非机密 variables 已配置；本次使用本机 OAuth 成功发布。独立 CI token 不能用本机 OAuth token 替代。配置限定账户的 Workers 部署 token 后，main push 工作流才能自动发布。
3. **真实设备验收**：Passkey PRF 的 Face ID/指纹及后台推送需在支持的实际设备上验证。自动测试验证 PRF 缺失时安全失败，不声称测试过真实生物识别硬件。钱包签名测试使用确定性模拟 provider，未操纵用户真实钱包。
4. 首次私聊需双方在线；离线恢复依赖同一加密本地会话，已读消息不会持久化成聊天记录；ENS 名称不会自动映射到钱包派生的聊天地址。

## 操作入口

- 使用：[README.md](../README.md)
- 部署：[DEPLOYMENT.md](DEPLOYMENT.md)
- 截图：[screenshots](screenshots)
- 源码旧版保存在 Git `origin/main` 历史（合并前），本次修改均位于独立分支。初始文件副本还在 `/private/tmp/keychat-before-v2`。
