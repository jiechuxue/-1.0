import request from '@/utils/request'

export const getHomeSettings = () => request.get('/home-settings')

export const updateHomeSettings = (settings) => request.patch('/home-settings', settings)