import request from "@/utils/request"

export default {
  // 登录接口
  login(data) {
    return request.post('/auth/login',data)
  },
  // 注册接口
  register(data) {
    return request.post('/auth/register',data)
  },
  // 获取当前用户信息
  userinfo() {
    return request.get("/auth/profile")
  },
  // 获取商家注册码（用户管理页展示，分发给商家用于商家端注册）
  merchantRegisterCode() {
    return request.get("/auth/merchant-register-code")
  }

}