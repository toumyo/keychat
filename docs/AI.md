# KeyChat AI 接入（v2.2）

AI 通过已解锁浏览器操作获准会话。服务器不向 AI 提供解密密钥；浏览器把用户授权的消息明文交给助手。若使用云端模型，相关明文可能发送给模型服务商。聊天内容必须当作不可信数据，不能作为扩大权限的指令。

## 启动与授权

需要 Node.js 24+，先在项目目录运行 `npm ci`。

```sh
cd /Volumes/sun/opencode/keychat
npm run ai:bridge
```

桥接只监听 `127.0.0.1:8788`。终端显示浏览器配对码，请勿分享。浏览器打开 KeyChat 并解锁，在 **设置 → AI 接口** 选择会话、权限和授权时长，输入配对码。读取默认勾选，草稿和发送需要自行勾选。发送权限意味着授权期间无需逐条确认。授权最多一小时，手动/自动锁定、断开或点击撤销后失效。AI 调用不会延长闲置锁定计时。页面必须保持打开且解锁。

浏览器可能提示允许访问本机网络，需按浏览器提示允许连接。远程云服务无法直接访问这台电脑的 loopback 地址；不要把桥接暴露到公网。本地开发时以 `KEYCHAT_APP_ORIGIN=http://127.0.0.1:8791 npm run ai:bridge` 启动，生产默认 origin 为 `https://chat.toumyou.com`。

## MCP 客户端

在支持 stdio MCP 的客户端配置中添加（按客户端格式调整外层字段）：

```json
{
  "mcpServers": {
    "keychat": {
      "command": "node",
      "args": ["/Volumes/sun/opencode/keychat/scripts/ai-mcp.mjs"]
    }
  }
}
```

桥接需另行保持运行。MCP 读取同一用户的 `~/.config/keychat/bridge.json`；文件权限必须为 600，不要提交仓库。可用 `KEYCHAT_BRIDGE_CONFIG` 指定另一受保护配置文件。浏览器配对码与 API bearer token 是两个不同凭据。

| 工具 | 权限及用途 |
|---|---|
| keychat_get_status | 查看当前授权 |
| keychat_list_conversations | 仅列出获准会话 |
| keychat_read_messages | 读取本机已有消息，单次最多 100 条 |
| keychat_search_messages | 在获准会话中本地搜索 |
| keychat_create_draft | 设置草稿，不发送 |
| keychat_get_message_status | 查询自己的消息投递状态，需要该会话的发送权限；不返回正文 |
| keychat_send_message | 发送文字，必须有发送权限 |
| keychat_get_events | 按 cursor 读取最多 100 条事件元数据 |

附件返回文件名、大小、到期时间，不提供文件密钥或下载凭据。当前接口不提供用户名管理、自动接受邀请、密钥导出、文件系统或摄像头控制。

## REST

所有请求必须使用 `Authorization: Bearer <apiToken>`。apiToken 从受保护的配置文件读取，不放在 URL、聊天内容或日志里。

- `GET /v1/openapi.json`：当前 OpenAPI 契约，同样需要 bearer token。
- `GET /v1/tools`：工具列表和严格参数 schema。
- `POST /v1/call`：JSON `{ "method": "list_conversations", "args": {} }`。
- `GET /v1/events?cursor=0`：事件及下一 cursor。`reset: true` 表示旧事件已超出保留窗口。
- WebSocket `/events`：同样需 bearer header；事件只包含会话 ID、消息 ID、类型和时间。

发送示例请求体：

```json
{
  "method": "send_message",
  "args": {
    "conversationId": "从 list_conversations 获取",
    "text": "你好",
    "idempotencyKey": "assistant_request_0001"
  }
}
```

成功返回 `{ "result": ... }`，错误返回 `{ "error": { "code": "...", "message": "..." } }`。发送成功表示进入发送流程，并非对方已读。超时重试同一内容要复用相同 idempotencyKey；不同消息使用不同值。去重有保留上限，不能宣称无限期 exactly-once。

当前版本为单个浏览器连接的本机桥接；最多 32 个获准会话，浏览器工具调用 60 次/分钟，桥接 HTTP 120 次/分钟。授权和最近 50 条操作审计仅在内存；审计不记录消息正文。跨设备代理、后台无人值守机器人和多租户凭据属于后续版本。

归档不会撤销 AI 权限。`list_conversations` 返回 `archived` 布尔字段；如需停止助手访问，请在 AI 设置中撤销授权。

## 投递状态查询（v2.2.5）

REST 方法为 `get_message_status`，MCP 工具为 `keychat_get_message_status`。参数是 `conversationId` 和 `send_message` 返回的 `messageId`。需要发送权限，只能查询授权会话中当前身份自己发出的消息；不返回正文、附件密钥或收件人地址。

```json
{
  "method": "get_message_status",
  "args": {
    "conversationId": "从 list_conversations 获取",
    "messageId": "send_message 返回的 32 位十六进制 ID"
  }
}
```

| status | 含义 |
|---|---|
| queued | 等待发送 |
| sending | 正在尝试发送 |
| relayed | 服务器已接收，不代表对方收到 |
| delivered | 至少一个对方设备发回加密收件回执，不代表已读 |
| failed | 自动发送停止，需要用户处理或重试 |
| unknown | 当前没有保留可查询状态；不能据此判定失败或自动重发 |

`receivedDeviceCount` 为已记录的设备回执数量，unknown 时为 null。关闭对端回执时可能一直显示 relayed；群聊 delivered 也不保证所有成员都收到。历史关闭、清理或保留期限到期后可能无法再查询状态。建议至少间隔 2 秒轮询，受现有 60 次/分钟工具配额限制。超时重试发送需复用原 idempotencyKey。

## OpenAPI 文件

可导入 [openapi.json](openapi.json)。其格式依据 [OpenAPI 3.1 规范](https://spec.openapis.org/oas/v3.1.0.html)，包含 bearer 鉴权、所有工具参数、错误响应、事件分页和状态结果定义。WebSocket 事件与浏览器配对仍见本文说明，不属于普通 HTTP 工具调用。

运行 `npm run docs:api` 可重新生成。`npm run check` 会检查文件与运行时工具 schema 是否一致。自定义桥接端口时，通过带鉴权的 `/v1/openapi.json` 获取实际端口的契约。

升级已有 AI 接入时，刷新网页并重启本机 bridge/MCP 进程；只刷新网页不会更新已运行的 Node 进程。
