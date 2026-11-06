import request from "@/utils/request"

// 获取用户列表（后端路由为 @Get('me')，实际路径 /users/me）
export const getUserList = (params) => {
    return request.get('/users/me', { params })
}

// 获取用户详情
export const getUserInfo = (id) => {
    return request.get(`/users/${id}`)
}

// 新增用户
export const createUser = (data) => {
    return request.post('/users', data)
}

// 更新用户
export const updateUser = (id, data) => {
    return request.patch(`/users/${id}`, data)
}

// 删除用户
export const deleteUser = (id) => {
    return request.delete(`/users/${id}`)
}

// 生成用户重置密码验证码（仅管理员）
// 返回 { userId, username, code, expiresAt, ttlMinutes }，码用过即废
export const generateResetCode = (id) => {
    return request.post(`/users/${id}/reset-code`)
}

// 重置用户登录密码（仅管理员）：后端把密码改成固定初始值（123456），
// 不需要前端传新密码，返回体里会带上「重置成了什么」供提示语使用
export const resetUserPassword = (id) => {
    return request.post(`/users/${id}/reset-password`)
}

// 封禁商家（仅管理员）。reason 必填 —— 后端会拒绝空理由，
// 理由连同时间、操作人一起落库，详情页可见；同时该商家在架商品会被全部下架
export const banMerchant = (id, reason) => {
    return request.post(`/users/${id}/ban`, { reason })
}

// 解封商家（仅管理员）：清空上次的封禁理由，并把「封禁时连带下架」的商品
// 自动恢复上架。返回 restoredCount（恢复了多少件）/ skippedCount（因库存为 0
// 没恢复的）/ offShelfCount（当前仍下架的总数），前端提示语直接用这些数字
export const unbanMerchant = (id) => {
    return request.post(`/users/${id}/unban`)
}

// 为商家生成 / 重新生成「商家码」（仅管理员，仅对店主账号生效）。
// 与注册时必填的全局「商家注册码」不同：商家码每家店一个、注册时选填，
// 填了就加入该店（成为员工账号）。重新生成会让旧码立即失效
export const generateMerchantCode = (id) => {
    return request.post(`/users/${id}/merchant-code`)
}

// 商家详情聚合（仅管理员，仅对 role=merchant 生效）。一次拿到详情弹窗要用的
// 全部商家信息：店铺公开资料、商家码、经营数据（商品/订单/成交额/售后）、
// 员工账号列表、入驻申请来源。员工账号按所属店主（scopeId）统计
export const getMerchantSummary = (id) => {
    return request.get(`/users/${id}/merchant-summary`)
}

// 某店员的经营明细（管理员可看任意店员）：最近上架商品 / 处理订单 / 处理售后。
// 与商家端「店员管理 → 店员详情」用的是同一个接口
export const getStaffWork = (id) => {
    return request.get(`/users/staff/${id}/work`)
}
