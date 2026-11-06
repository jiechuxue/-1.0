import request from '@/utils/request'

/**
 * 分类字典接口。
 *
 * 背景：商品表上存的是分类名字符串，名字原来硬编码在 config/categories.js 里。
 * 分类管理页把这套字典搬到数据库（categories 表），改名时会同步改商品上的文本，
 * 所以「改名」是会影响商品的写操作 —— 前端必须把影响件数说清楚。
 */

// 管理端：分类树（含停用项 + 每个分类下的商品件数）
export const getAdminCategoryTree = () => request.get('/categories/admin/tree')

// 公开分类树（只含启用项）；withCount 时附带商品件数
export const getCategoryTree = (withCount = false) =>
  request.get('/categories', { params: withCount ? { withCount: 1 } : {} })

// 新增分类：parentId 为空 = 一级分类，否则建在该一级下做二级
export const createCategory = (data) => request.post('/categories', data)

// 修改分类：改名默认同步商品（syncProducts: false 可只改字典）
export const updateCategory = (id, data) => request.patch(`/categories/${id}`, data)

// 删除分类：有商品占用时需 force=true（商品上的该分类会被摘掉）
export const deleteCategory = (id, force = false) =>
  request.delete(`/categories/${id}`, { params: force ? { force: 1 } : {} })
