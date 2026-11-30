// 服务器与浏览器共用的协议：要签名的文字格式与限制
// 签名文字里写明用途、网域与频道，避免签名被拿到别处重放。

export const LIMITS = {
  maxFrame: 24000,      // 单一 WebSocket 讯框最大字元
  maxCipher: 20000,     // 密文（base64）最大字元
  maxPlain: 4000,       // 明文最大字元（浏览器端检查）
  maxSockets: 200,      // 每个频道最多连线数
  maxSkewMs: 5 * 60 * 1000,
  burst: 8,
  perSecond: 1
};

/** 登录：对服务器给的一次性随机数签名 */
export function loginMessage(host, channel, nonce) {
  return `KeyChat 登录 / Sign in\n网站: ${host}\n频道: ${channel}\n随机数: ${nonce}\n\n此签名只用于登录，不会转移任何资产。`;
}

/** 每一则消息：签的是密文，服务器与接收者都能验证发送者 */
export function msgMessage(roomId, ts, iv, ct) {
  return `KeyChat 消息\n${roomId}\n${ts}\n${iv}\n${ct}`;
}

/** 私聊邀请 */
export function inviteMessage(from, to, ts) {
  return `KeyChat 私聊邀请\n从: ${from}\n到: ${to}\n时间: ${ts}`;
}
