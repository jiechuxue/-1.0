import request from '@/utils/request'

export default {
  // 商家登录（clientType=merchant，仅商家账号可登录）
  login(data) {
    return request.post('/auth/login', data)
  },
  // 商家注册（clientType=merchant，服务端创建商家角色账号）
  register(data) {
    return request.post('/auth/register', data)
  },
  // 入驻申请通过后开通商家：校验申请人账号密码 + 注册码，
  // 新建独立商家账号并与原用户账号双向绑定（原账号仍可登录用户端）
  merchantSetup(data) {
    return request.post('/auth/merchant-setup', data)
  },
  // 当前登录账号资料。商家端用它判断账号是否被封禁：
  // 封禁 = isActive:false，且会带上 banReason / bannedAt（Token 里不带这些状态，
  // 所以「已被封禁但还登着」的商家只能靠这个接口发现）
  profile() {
    return request.get('/auth/profile')
  },
  // 更新个人资料（名称 / 手机号 / 邮箱 / 地址）。
  // 只传要改的字段：不传 = 保持原值，传空串 = 清空。
  // 返回更新后的完整资料，前端拿它刷新表单与顶栏名称
  updateProfile(data) {
    return request.patch('/auth/profile', data)
  },
  // 本店商家码（员工账号取到的是所属店主那一份，同一家店只有一个码）
  getMyMerchantCode() {
    return request.get('/auth/my-merchant-code')
  },
  // 生成 / 重新生成本店商家码（旧码立即失效）
  generateMyMerchantCode() {
    return request.post('/auth/my-merchant-code')
  },
  // 登录态修改密码（验证原密码）。成功后应清登录态重新登录 ——
  // 商家/店员账号没有找回通道，这是唯一的自助改密入口
  changePassword(data) {
    return request.post('/auth/change-password', data)
  }
}
