/**
 * 高德地图 Key 与安全密钥
 * ---------------------------------------------------------------------------
 * ⚠ 这份 key 与 uni-app 端（phone/common/amap.js）是**同一个账号的两份拷贝**：
 *    两个工程各自独立打包，跨域 import 跑不了，只能按拷贝维护 —— **换 key 要同步改**。
 *    （用户端 / 买家站目前没用高德，不用管。）
 *
 * 两个值都是**浏览器侧可见**的高德 Web 端（JSAPI）凭据，本来就会随前端资源发出去，
 * 靠的是高德的域名白名单 + 配额限制，不是靠藏起来。
 */
export const AMAP_KEY = '093fc2c86ef10d0ef53ef93b0f96ad6e'
export const AMAP_SECURITY = '6a110aa124b56ac4ff9b3a17c0588598'

/** 地图初始中心（没坐标时落在哪儿）：深圳市民中心附近，与本项目示例门店同城 */
export const DEFAULT_CENTER = [114.0579, 22.5431]

/** 没配 key 时地图功能整体下线（不做假地图） */
export const AMAP_ENABLED = Boolean(AMAP_KEY && AMAP_SECURITY)
