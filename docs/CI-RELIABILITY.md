# CI 与发布检查 · v2.3.9

CI 的测试、部署配置、部署和安全扫描任务固定使用 `ubuntu-24.04`，避免 `ubuntu-latest` 随基础系统升级改变软件源与依赖。系统镜像仍会获得 GitHub 更新；固定标签不是冻结安全补丁。

Chromium 安装拆为两个步骤：

- 系统依赖：最多 2 次，每次 180 秒，TERM 后最多 10 秒强制结束，两次之间等 5 秒，整个步骤 7 分钟上限。
- 浏览器二进制：独立步骤 5 分钟上限，下载连接超时设为 60 秒。

依赖安装两次失败会使任务失败，不执行浏览器测试或部署；测试失败不会自动重试、跳过或转成成功。构建、单元/安全、Miniflare、依赖审计和全套浏览器验证保持启用。本轮以真实 GitHub Actions 验证运行环境；不承诺所有软件源故障都可恢复。

生产冒烟先检查目标 release：仅当配置合法但 release 暂时不同，才最多读取 6 次，间隔 5 秒，每次请求超时 10 秒。配置匹配后再验证页面、样式和跨源隔离。HTTP 错误、非生产配置、非法响应立即失败，持续旧版本最终失败；不能用重试掩盖发布错误。此检查验证 release 标签，不代替部署 ID 的发布记录核对。

自动部署仍需专用 Cloudflare CI token；独立预览资源、回滚演练和告警仍待完成。

参考：[GitHub runner 标签](https://docs.github.com/en/actions/how-tos/write-workflows/choose-where-workflows-run/choose-the-runner-for-a-job)、[Playwright CI](https://playwright.dev/docs/ci)。
