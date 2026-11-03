// 文件上传
import request from '@/utils/request'

/**
 * 上传文件（multipart/form-data）
 * 后端 POST /api/upload/file，字段名固定为 file，返回体里 data.url 是**完整 URL**
 * （形如 http://127.0.0.1:3000/uploads/<时间戳>-<随机数>.jpg）。
 * 这点很关键：用户表的 avatar 字段有 @IsUrl() 校验，必须存完整 URL ——
 * 早期版本存本地相对路径 /uploads/xxx.png 会被后端拦下（code 1001 avatar must be a URL address）。
 *
 * 限制（与后端 upload.controller.ts 对齐，超了会被后端拒）：
 *  - 类型：jpeg / png / gif / webp / svg+xml（另有视频、音频、pdf、office 文档）
 *  - 大小：10MB
 */
export const uploadFile = (file, onProgress) => {
  const form = new FormData()
  form.append('file', file)

  // 不要手写 Content-Type：浏览器会为 FormData 自动补上带 boundary 的
  // multipart/form-data。手写成 'multipart/form-data'（没有 boundary）后端反而解析不了。
  // 另外 axios 的已知陷阱：一旦请求头里出现 application/json，
  // 它会把 FormData 直接 JSON.stringify 掉（详见 utils/request.js 的说明），
  // 所以 request 实例也不再设默认 Content-Type 了。
  return request.post('/upload/file', form, {
    timeout: 30000,
    onUploadProgress: (event) => {
      if (!onProgress) return
      const total = event.total || 0
      onProgress(total ? Math.round((event.loaded / total) * 100) : 0)
    },
  })
}
