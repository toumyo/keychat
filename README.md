# KeyChat

在线体验：**https://chat.toumyou.com**

私钥登录、端到端加密、**不存储聊天数据**的聊天室。改自 [cloudflare/workers-chat-demo](https://github.com/cloudflare/workers-chat-demo)（Durable Objects + WebSocket）。

## 功能

- **私钥登录**：以太坊风格 secp256k1 私钥（0x + 64 位十六进制），可在页面生成或导入。服务器发一次性随机数，浏览器用 EIP-191 `personal_sign` 签名，服务器由签名还原地址。私钥不会离开浏览器。
- **群聊房间**：房间名 + 可选密码。服务器只看得到 `sha256(房间名, 密码)`；消息用 PBKDF2(房间名 + 密码) 推出的 AES-256-GCM 密钥加密。
- **一对一私聊**：双方用 secp256k1 ECDH（我的私钥 × 对方公钥）+ HKDF 推出密钥。对方公钥由服务器从登录签名还原后转交，浏览器会再核对「公钥 → 地址」，服务器无法掉包。
- **即时邀请**：每个地址有一个只在内存中运作的收件箱，私聊邀请经签名验证后转给在线的对方。
- **消息签名**：每则消息都对密文签名，服务器和接收者都会验证，无法冒充。

## 不存储

- 原版会把最近 100 则消息写进 Durable Object storage；这里全部拿掉，程序里没有任何 storage 读写。
- 服务器只把密文即时转给同一房间里在线的连线。离线的人收不到，后来进房间的人也看不到之前的消息。
- 浏览器端消息只存在分页内存里，重新整理就没了。只有勾选「记住私钥」时才会把私钥存进 localStorage。

## 指令

```bash
npm install
npm run dev        # 本机 http://localhost:8787
node test/e2e.mjs  # 端到端测试（另开终端，dev 要先跑着）
npm run deploy     # 部署到 Cloudflare
```

`public/app.js` 是 esbuild 打包产物，不进版本库；`npm run dev` / `npm run deploy` 会自动生成。

部署后在 Cloudflare 后台给 Worker 绑定自定义域名即可（chat.toumyou.com 就是这样设置的）。

## 限制

- 无密码的公开房间：知道房间名的人（包括服务器营运者猜到名字时）都能解开，要隐私请加密码。
- 私聊要双方同时在线才能建立密钥、收到消息。
- 不使用存有资产的钱包私钥；页面签的只是登录与消息文字，但私钥本身放在浏览器里，风险仍高于硬件钱包。
- 没有前向保密：私钥外泄后，被录下的私聊密文可以被解开。

## 许可证

BSD 3-Clause，沿用 cloudflare/workers-chat-demo 的授权，详见 [LICENSE](LICENSE)。
