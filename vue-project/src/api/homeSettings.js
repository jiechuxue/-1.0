import service from '@/utils/request'

export const getHomeSettings = () => service.get('/home-settings')