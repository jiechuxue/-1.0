-- ============================================================
-- 平台客服账号（AI 客服接管的目标会话）
--
-- 背景：ai.service.ts 的 resolveCsMerchantId() 会去 users 表里找
--   username = 'pingtaikefu'（常量 CS_USERNAME），找不到就 warn 并返回 null，
--   /messages/ai/status 的 csMerchantId 也就是 null，
--   前端 CustomerService.vue 拿不到 id → 弹「平台客服暂时不在线 / 连不上平台客服」。
--
-- 也就是说：这条数据缺失时，AI 客服在任何端（小程序 / APP / H5）都开不了窗，
-- 和网络、域名、跨域都无关。
--
-- 执行环境：每个环境都要各建一次（本地库 practice + 部署服务器上的库）。
-- 幂等：已存在则不会重复插入。
-- ============================================================

INSERT INTO `users` (`username`, `password`, `nickname`, `role`, `isActive`, `createdAt`, `updatedAt`)
SELECT 'pingtaikefu',
       '$2b$10$oCRj34T2KsIYQRc623YKd.z2fS.0auUmIwHDTf0neNpvgZbNoNYrS', -- 明文 kefu123456，登录后请自行修改
       '平台客服',
       'merchant',   -- 会话按 merchantId 存，csMerchantId 取的就是这条记录的 id
       1,
       NOW(),
       NOW()
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `users` WHERE `username` = 'pingtaikefu');

-- 执行后确认（应能看到一行 pingtaikefu）：
-- SELECT id, username, nickname, role FROM users WHERE username = 'pingtaikefu';
--
-- 另一种做法（不想建账号时）：在 .env 里把 AI_CS_MERCHANT_ID 设成某个专用客服账号的 id。
-- ⚠ 千万别指向真实商家（比如 32 魅族旗舰店）——那会把这家店的会话全部交给 AI 接管。
