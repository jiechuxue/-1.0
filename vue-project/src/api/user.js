// src/api/user.js
import request from '@/utils/request'

// ✅ 获取指定用户
export const getUserInfo = (id) => {
  return request.get(`/users/${id}`)
}

// ✅ 修改指定用户
export const updateUserInfo = (id, data) => {
  return request.patch(`/users/${id}`, data)
}

