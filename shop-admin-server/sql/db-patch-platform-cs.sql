-- ============================================================================
-- 补丁：给云端数据库补一个「平台客服」账号（AI 客服依赖它）
--
-- 症状：买家端客服页一直显示「连接中」，AI 客服不回消息。
-- 原因：GET /api/messages/ai/status 返回 "csMerchantId": null ——
--       库里没有 username=pingtaikefu / nickname=平台客服 的账号，
--       AI 客服没有可挂靠的会话对象，永远不接管任何对话。
--
-- 用法（在跑着后端的那台服务器上执行，库名按实际的改）：
--   mysql -u root -p practice < db-patch-platform-cs.sql
--
-- 说明：
--   · 幂等：已存在（username 或 nickname 命中）就什么都不做，可重复执行。
--   · password 是一串随机密码的 bcrypt 值，这个账号不需要登录，
--     只是给 AI 客服当会话对象。
--   · 执行后无需重启后端；下一次 ai/status 请求就会返回真实的 csMerchantId。
-- ============================================================================

INSERT INTO `users`
  (`username`, `password`, `nickname`, `role`, `isActive`, `points`, `isSubscribed`, `isVerified`, `bio`)
SELECT
  'pingtaikefu',
  '$2b$10$DJ5FdwTgIG8ay9tAzBDjouo6sCAZCPSuhiTTtXdKlmf09O5tFZziy',
  '平台客服',
  'merchant',
  1,
  0,
  1,
  0,
  '平台官方客服（AI 智能接待）'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM `users` WHERE `username` = 'pingtaikefu' OR `nickname` = '平台客服'
);

-- 结果自检：应能看到一行 id / username=pingtaikefu / nickname=平台客服
SELECT `id`, `username`, `nickname`, `role`, `isActive`
FROM `users`
WHERE `username` = 'pingtaikefu' OR `nickname` = '平台客服';
