import request from '@/utils/request'

export const getAddressList = (params) => {
  return request.get('/addresses', { params })
}

export const createAddress = (data) => {
  return request.post('/addresses', data)
}

export const updateAddress = (id, data) => {
  return request.patch(`/addresses/${id}`, data)
}

export const deleteAddress = (id) => {
  return request.delete(`/addresses/${id}`)
}
