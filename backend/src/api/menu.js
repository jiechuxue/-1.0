import request from '@/utils/request'

// 管理端：侧边栏菜单（可见树）——登录后侧边栏用它渲染
export const getMenuTree = () => {
  return request.get('/menus')
}

// 管理端：菜单管理页全量树（含隐藏项，仅管理员可访问）
export const getAdminMenuTree = () => {
  return request.get('/menus/admin')
}

// 管理端：编辑菜单（改名/图标/分组/排序/显示隐藏）
export const updateMenu = (id, data) => {
  return request.patch(`/menus/admin/${id}`, data)
}

// 管理端：批量重排（传目标顺序的 id 数组）
export const reorderMenus = (ids) => {
  return request.patch('/menus/admin/reorder', { ids })
}

// 管理端：删除菜单（连子树一起删）
export const deleteMenu = (id) => {
  return request.delete(`/menus/admin/${id}`)
}