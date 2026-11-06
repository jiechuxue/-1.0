<script lang="js" setup>
import { ref, reactive, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  getUserList,
  getUserInfo,
  updateUser,
  deleteUser,
  createUser,
  generateResetCode,
  banMerchant,
  unbanMerchant,
  resetUserPassword,
  generateMerchantCode,
  getMerchantSummary,
  getStaffWork
} from '@/api/user'
import authApi from '@/api/auth'
import { getProductList } from '@/api/product'
import { getAddressList } from '@/api/address'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search, Plus, Edit, Delete, Refresh, Unlock, Lock, View } from '@element-plus/icons-vue'
import { formatTime, formatDate } from '@/utils/format'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'
import { normalizeUserRole, userRoleLabel, userRoleTagType } from '@/config/userRoles'
import { STAFF_PERMISSIONS, permissionLabel } from '@/config/staffPermissions'
import ShopLocationMap from '@/components/ShopLocationMap.vue'
import { resolveImage } from '@/utils/image'
import { getRole } from '@/utils/storage'
import SubPage from '@/components/SubPage.vue'
import { useSubPage } from '@/composables/useSubPage'

// 新增/编辑、详情、重置码、封禁都是同一路由下的一层页面（?panel=form|detail|code|ban&id=xx）
const { panel, panelId, openPanel, switchPanel, closePanel } = useSubPage()

const route = useRoute()
const router = useRouter()

// 当前列表的角色 —— 由侧边栏菜单项的 ?role= 决定（一页三个列表，靠 query 区分）。
// 非法值或没带（从仪表盘跳过来、手输网址）一律回落默认角色。
const currentRole = computed(() => normalizeUserRole(route.query.role))
const currentRoleLabel = computed(() => userRoleLabel(currentRole.value))
const currentRoleTagType = computed(() => userRoleTagType(currentRole.value))

// 商家再拆「店主 / 店员」两档看：侧边栏是两个独立菜单（商家=店主、店员管理=店员），
// 分别带 ?isOwner=true / false。只有商家列表有这层拆法；没带（老链接、从仪表盘跳来）
// 就等于不限，列出全部商家
const isOwnerFilter = computed(() => {
  if (currentRole.value !== 'merchant') return undefined
  if (route.query.isOwner === 'true') return true
  if (route.query.isOwner === 'false') return false
  return undefined
})

// 页面展示名：商家拆成「商家 / 店员管理」两档，其余角色直接沿用角色名
const pageLabel = computed(() => {
  if (currentRole.value !== 'merchant') return currentRoleLabel.value
  return isOwnerFilter.value === false ? '店员管理' : '商家'
})

const loading = ref(false)
const submitting = ref(false)
const tableData = ref([])
const total = ref(0)

const searchParams = reactive({
  keyword: '',
  // 角色跟着路由走，不作为页面上的可编辑筛选项（否则会和侧边栏菜单打架）
  role: currentRole.value,
  // 状态筛选：all = 全部（不把该参数发给后端）、active = 正常、banned = 已封禁。
  // 用 'all' 而不是空串：Element 下拉里 value 为空串的 option 选中态不稳，
  // 容易变成显示 placeholder 的空白框；发请求前会把 'all' 整个剔除。
  // 目前只有商家列表渲染这个下拉（封禁入口也只在商家列表）。
  status: 'all',
  page: 1,
  // 每页条数沿用上次的选择（存 localStorage）
  pageSize: loadPageSize()
})

const dialogType = ref('add')
const formRef = ref()

const form = reactive({
  id: null,
  username: '',
  nickname: '',
  phone: '',
  email: '',
  gender: '',
  birthday: '',
  province: '',
  city: '',
  district: '',
  bio: '',
  role: 'user',
  password: '',
  // 只用来判断「编辑的这个商家是不是店员」：员工账号的 nickname 是自己的名字，
  // 不是店铺名（详情弹窗那格同口径），表单标题要跟着换
  merchantId: null
})

const rules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { min: 3, max: 20, message: '长度在 3 到 20 个字符', trigger: 'blur' }
  ],
  nickname: [],
  phone: [
    {
      validator: (_, value, callback) => {
        if (!value) return callback()
        if (!/^1[3-9]\d{9}$/.test(value)) {
          callback(new Error('请输入正确的手机号'))
        } else {
          callback()
        }
      },
      trigger: 'blur'
    }
  ],
  email: [
    {
      validator: (_, value, callback) => {
        if (!value) return callback()
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
        if (!emailPattern.test(value)) {
          callback(new Error('请输入正确的邮箱地址'))
        } else {
          callback()
        }
      },
      trigger: 'blur'
    }
  ],
  role: [{ required: true, message: '请选择角色', trigger: 'change' }],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, max: 20, message: '长度在 6 到 20 个字符', trigger: 'blur' }
  ]
}

// 角色、密码只有新增时才校验：编辑弹窗里既没有角色选择器、也没有密码输入框
// （改密码走独立的「重置密码」按钮，立即生效、不随表单提交）
const formRules = computed(() => ({
  ...rules,
  role: dialogType.value === 'add' ? rules.role : [],
  password: dialogType.value === 'add' ? rules.password : []
}))

// 角色文案 / 标签色统一走 config/userRoles.js（侧边栏菜单也用同一份），
// 避免「菜单上叫普通用户、表格里叫用户」这种对不上的情况

/**
 * 商家这一档再细分「店主 / 店员」—— 后端 role 只有三档，光看它分不出谁是
 * 一店之主、谁是用商家码加进来的员工。
 *
 * 后端列表 / 详情已经补了 `isOwner` 派生字段；老数据或缓存里没这个字段时，
 * 退回按 merchantId 推（员工挂靠在店主下，merchantId 非空）。
 */
const isShopOwnerRow = (row) => {
  if (!row || row.role !== 'merchant') return false
  return typeof row.isOwner === 'boolean' ? row.isOwner : !row.merchantId
}
const shopRoleText = (row) => (isShopOwnerRow(row) ? '店主' : '店员')
const shopRoleTagType = (row) => (isShopOwnerRow(row) ? 'warning' : 'info')

const fetchList = async () => {
  loading.value = true
  try {
    // 「全部」和空值都整个剔除再发：`status=` 到后端会被解析成空串，既不等于 undefined
    // 也不是合法枚举，会被 @IsIn 拦成 1001（后端另做了归一化兜底，这里把参数本身弄干净更直接）
    const params = { ...searchParams }
    if (!params.status || params.status === 'all') delete params.status
    // 商家拆「店主/店员」时把 isOwner 带上；其他角色 / 没拆到就不发这个参数
    if (isOwnerFilter.value !== undefined) params.isOwner = isOwnerFilter.value
    // 响应拦截器已解包 res.data，这里 res 即 { list, total, page, pageSize }
    const res = await getUserList(params)
    const data = res || {}
    tableData.value = data.list || []
    total.value = data.total || 0
  } catch (e) {
    tableData.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  searchParams.page = 1
  fetchList()
}

const handleReset = () => {
  searchParams.keyword = ''
  // 重置要连状态一起清掉，否则「重置」后列表还是筛选过的样子
  searchParams.status = 'all'
  searchParams.page = 1
  fetchList()
}

const resetForm = () => {
  form.id = null
  form.username = ''
  form.nickname = ''
  form.phone = ''
  form.email = ''
  form.gender = ''
  form.birthday = ''
  form.province = ''
  form.city = ''
  form.district = ''
  form.bio = ''
  // 新增时默认建「当前列表这一类」的账号，省得建完发现它不在眼皮底下
  form.role = currentRole.value
  form.password = ''
  form.merchantId = null
  formRef.value?.clearValidate()
}

/**
 * 表单里 nickname 那格的标题（与详情弹窗同一套口径）：
 *   - 店员      → 「名称」：填的是本人的名字，跟店无关
 *   - 店主/商家 → 「店铺名」：商家昵称就是这家店的对外名（买家端店铺入口取它）
 *   - 其他角色  → 「昵称」
 */
const formNameLabel = computed(() => {
  if (form.role !== 'merchant') return '昵称'
  return form.merchantId ? '名称' : '店铺名'
})

const formNamePlaceholder = computed(() => {
  if (form.role !== 'merchant') return '请输入昵称'
  return form.merchantId ? '请输入名称' : '请输入店铺名称（买家端展示）'
})

const handleAdd = () => {
  dialogType.value = 'add'
  resetForm()
  openPanel('form')
}

// 把一行的数据灌进编辑表单（编辑入口与「详情 → 编辑」共用）
const fillEditForm = (row) => {
  dialogType.value = 'edit'
  form.id = row.id
  form.username = row.username
  form.nickname = row.nickname
  form.phone = row.phone
  form.email = row.email
  form.gender = row.gender || ''
  // 后端可能返回 ISO 时间串，日期选择器只认 YYYY-MM-DD
  form.birthday = row.birthday ? String(row.birthday).slice(0, 10) : ''
  form.province = row.province || ''
  form.city = row.city || ''
  form.district = row.district || ''
  form.bio = row.bio || ''
  form.role = row.role
  form.password = ''
  // 店员（merchantId 有值）：昵称填的是本人名字，表单那格叫「名称」
  form.merchantId = row.merchantId ?? null
}

const handleEdit = (row) => {
  fillEditForm(row)
  openPanel('form', { id: row.id })
  formRef.value?.clearValidate()
}

// 重置密码：不走表单、立即调接口把密码设成固定初始值。
// 刻意做成独立按钮而不是「保存修改」的附带动作 —— 重置是立刻生效的破坏性操作，
// 混在保存里会让人以为「没点保存就还没重置」。
const handleResetPassword = () => {
  ElMessageBox.confirm(
    `确定把用户「${form.username}」的登录密码重置为 123456 吗？重置后旧密码立即失效，请自行告知本人。`,
    '重置密码',
    { confirmButtonText: '确定重置', cancelButtonText: '取消', type: 'warning' }
  )
    .then(async () => {
      try {
        const res = await resetUserPassword(form.id)
        // 以接口返回的值为准（固定值日后可能调整），拿不到再回退文案
        const pwd = res && res.password ? res.password : '123456'
        ElMessage.success(`密码已重置为 ${pwd}`)
      } catch (e) {
        // 错误提示已由拦截器弹出
      }
    })
    .catch(() => {})
}

const handleDelete = (row) => {
  ElMessageBox.confirm(`确定要删除用户「${row.username}」吗？`, '删除确认', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  })
    .then(async () => {
      try {
        await deleteUser(row.id)
        ElMessage.success('删除成功')
        if (tableData.value.length === 1 && searchParams.page > 1) {
          searchParams.page--
        }
        fetchList()
      } catch (e) {
        // 错误已由拦截器处理
      }
    })
    .catch(() => {})
}

const handleSave = () => {
  if (!formRef.value) return
  formRef.value.validate(async (valid) => {
    if (!valid) return
    submitting.value = true
    try {
      // 空值统一转 null：后端 province/city/district 带 @IsNotEmpty，传空串会被拒；
      // gender 只允许 male / female，清空同样得传 null 才表示「未设置」
      const payload = {
        username: form.username,
        nickname: form.nickname,
        phone: form.phone,
        email: form.email,
        gender: form.gender || null,
        birthday: form.birthday || null,
        province: form.province.trim() || null,
        city: form.city.trim() || null,
        district: form.district.trim() || null,
        bio: form.bio
      }
      if (dialogType.value === 'add') {
        // 角色和初始密码都只在新增时提交；编辑不带这两个字段（后端也不会改）
        payload.role = form.role
        payload.password = form.password
        await createUser(payload)
        // 建的角色跟当前列表不一致时提一句，否则列表里看不到，会被当成新增失败
        ElMessage.success(
          form.role === currentRole.value
            ? '新增成功'
            : `新增成功，该账号属于「${userRoleLabel(form.role)}」，不在当前列表`
        )
      } else {
        await updateUser(form.id, payload)
        ElMessage.success('更新成功')
      }
      await closePanel()
      fetchList()
    } catch (e) {
      // 错误已由拦截器处理
    } finally {
      submitting.value = false
    }
  })
}

const handlePageChange = (page) => {
  searchParams.page = page
  fetchList()
}

const handleSizeChange = (size) => {
  searchParams.pageSize = size
  searchParams.page = 1
  savePageSize(size)
  fetchList()
}

// ===== 详情页（三个角色列表共用一套）=====
// 点「详情」先用手上的列表行立刻渲染（不转圈），再拉一次 /users/:id 把字段补全。
// 列表接口也是同一个 stripSecret 出来的行，理论上一致；仍以后端详情为准。
const detailData = ref({})
const detailLoading = ref(false)

// 商家专属信息的聚合结果（仅 role=merchant 时才拉，见 handleView）
// 结构见后端 UsersService.getMerchantSummary：shop / merchantCode / stats / employees / application
const merchantSummary = ref(null)
const merchantLoading = ref(false)

// 管理端补看「某个店员干了什么」：员工行上的业务量 + 经营明细弹窗
const staffWorkVisible = ref(false)
const staffWorkLoading = ref(false)
const staffWorkRow = ref(null)
const staffWork = ref({ products: [], orders: [], aftersales: [] })

// 收货地址：普通用户/管理员才展示，商家详情看的是店铺资料
const userAddresses = ref([])
const addressesLoading = ref(false)

// 脱敏规则：姓名留首字，手机留前 3 后 4，详细地址只留前 6 个字
const maskName = (v) => {
  const s = String(v || '').trim()
  if (!s) return '—'
  return s.length <= 1 ? s : `${s[0]}${'*'.repeat(Math.min(s.length - 1, 4))}`
}

const maskPhone = (v) => {
  const s = String(v || '').trim()
  if (!s) return '—'
  if (s.length >= 7) return `${s.slice(0, 3)}****${s.slice(-4)}`
  return '*'.repeat(s.length)
}

const maskDetailAddress = (v) => {
  const s = String(v || '').trim()
  if (!s) return '—'
  return s.length <= 6 ? `${s.slice(0, 1)}****` : `${s.slice(0, 6)}****`
}

const addressRegion = (row) =>
  [row.province, row.city, row.district].filter(Boolean).join(' ') || '—'

// 地址是分页接口，按 userId 逐页取全（正常账号不会超过几页，最多兜底 10 页）
const loadAddresses = async (userId) => {
  userAddresses.value = []
  if (!userId) return
  addressesLoading.value = true
  try {
    const all = []
    let page = 1
    while (page <= 10) {
      const res = await getAddressList({ userId, page, pageSize: 100 })
      const list = Array.isArray(res?.list) ? res.list : []
      all.push(...list)
      const total = Number(res?.total ?? all.length)
      if (!list.length || all.length >= total) break
      page += 1
    }
    userAddresses.value = all
  } catch (e) {
    userAddresses.value = []
  } finally {
    addressesLoading.value = false
  }
}

// 拉详情：fallback 是列表行（先渲染），再以后端详情补全；商家再补一份聚合数据
const loadDetail = async (id, fallback = null) => {
  if (fallback) detailData.value = { ...fallback }
  // 换一个人看详情时先把上一家的商家数据清掉，否则会闪一下别人的店铺名和数字
  merchantSummary.value = null
  userAddresses.value = []
  detailLoading.value = true
  try {
    const res = await getUserInfo(id)
    if (res) detailData.value = { ...(fallback || {}), ...res }
  } catch (e) {
    // 详情拉取失败就沿用列表数据，不打断查看
  } finally {
    detailLoading.value = false
  }

  // 商家还要一份聚合数据（店铺资料 / 经营数据 / 员工 / 入驻来源）。
  // 失败只让商家区块空着，不影响基本资料展示
  if (detailData.value.role !== 'merchant') {
    loadAddresses(id)
    merchantLoading.value = false
    return
  }
  merchantLoading.value = true
  // 商家才看得到注册码这一格，顺手带一次（内部有缓存，通常不会再发请求）
  loadRegisterCode()
  try {
    const res = await getMerchantSummary(id)
    if (res) merchantSummary.value = res
  } catch (e) {
    merchantSummary.value = null
  } finally {
    merchantLoading.value = false
  }
}

// 店员经营明细：口径与商家端一致（商品 createdBy，订单/售后 processedBy）
const PRODUCT_STATUS_TEXT = { on: '上架', off: '下架' }
const AFTERSALE_TYPE_TEXT = {
  refund: '仅退款',
  return: '退货退款',
  exchange: '换货'
}
const AFTERSALE_STATUS_TEXT = {
  pending: '待处理',
  processing: '处理中',
  completed: '已完成',
  rejected: '已拒绝',
  closed: '已关闭'
}
const AFTERSALE_STATUS_TAG = {
  pending: 'warning',
  processing: 'primary',
  completed: 'success',
  rejected: 'danger',
  closed: 'info'
}
const productStatusText = (s) => PRODUCT_STATUS_TEXT[s] || s || '—'
const aftersaleTypeText = (t) => AFTERSALE_TYPE_TEXT[t] || t || '—'
const aftersaleStatusText = (s) => AFTERSALE_STATUS_TEXT[s] || s || '—'
const aftersaleStatusTag = (s) => AFTERSALE_STATUS_TAG[s] || 'info'

const openStaffWork = async (row) => {
  staffWorkRow.value = row
  staffWork.value = { products: [], orders: [], aftersales: [] }
  staffWorkVisible.value = true
  staffWorkLoading.value = true
  try {
    const res = await getStaffWork(row.id)
    staffWork.value = {
      products: res?.products || [],
      orders: res?.orders || [],
      aftersales: res?.aftersales || []
    }
  } catch (e) {
    // 拦截器已提示
  } finally {
    staffWorkLoading.value = false
  }
}

const handleView = (row) => {
  detailData.value = { ...row }
  merchantSummary.value = null
  merchantTab.value = 'base'
  openPanel('detail', { id: row.id })
  loadDetail(row.id, row)
}

// 弹窗里不少字段可为 null（昵称/邮箱/生日/地区…），空值统一显示「—」
const dash = (v) => (v === null || v === undefined || v === '' ? '—' : v)

// 性别：库里存 male / female / unknown
const GENDER_TEXT = { male: '男', female: '女', unknown: '未知' }
const genderText = (v) => GENDER_TEXT[v] || '—'

// 地区：国家 / 省 / 市三段，常见只填了后两段
const regionText = (u) =>
  [u.country, u.province, u.city].filter(Boolean).join(' / ') || '—'

// 注册方式：与后端 registerMethod 列的值一一对应。老账号没这个字段（null），
// 统一按「历史账号」看待 —— 它不是任何已知方式，标一个假的比放「—」诚实
const REGISTER_METHOD = {
  wechat: { label: '微信登录', tag: 'success' },
  qq: { label: 'QQ 注册', tag: 'primary' },
  phone: { label: '手机号注册', tag: 'primary' },
  password: { label: '账号密码注册', tag: 'info' },
  merchant_apply: { label: '入驻申请开店', tag: 'warning' },
  merchant_code: { label: '商家码开店', tag: 'warning' },
  merchant_staff: { label: '商家码员工', tag: 'warning' },
  admin_create: { label: '后台创建', tag: 'danger' }
}
const registerMethodText = (v) => (v ? REGISTER_METHOD[v]?.label || v : '历史账号')
const registerMethodTag = (v) => (v ? REGISTER_METHOD[v]?.tag || 'info' : 'info')

// 无头像时的字母占位
const avatarText = (u) => String(u.nickname || u.username || '?').charAt(0).toUpperCase()

// 从详情直接切到编辑：沿用这一行的数据，省得退回列表再找
const handleEditFromDetail = () => {
  const row = detailData.value
  if (!row || !row.id) return
  fillEditForm(row)
  switchPanel('form', { id: row.id })
  formRef.value?.clearValidate()
}

// ===== 商家详情专属区块（仅 role=merchant 渲染，数据来自 merchant-summary）=====
const isMerchantDetail = computed(() => detailData.value.role === 'merchant')

// 商家详情的当前 tab：默认「基本信息」；换一家店时回到第一页，
// 免得打开另一家店还停在上一次的「商家码与入驻」页
const merchantTab = ref('base')

// 聚合数据未回来 / 拉取失败时统一走 null，模板里用 v-if="mch" 判空，
// 免得半路 undefined 把整块渲染打断
const mch = computed(() => merchantSummary.value || null)

// ===== 商家联系人资料 =====
// 优先取入驻申请里填的联系人 / 联系电话 / 店铺地址；没有申请单（全局注册码开店）
// 时回退到店主账号资料，保证任何商家都能看到一组可用的联系方式。
const contactPerson = computed(
  () =>
    mch.value?.application?.contactName ||
    mch.value?.owner?.name ||
    detailData.value.nickname ||
    ''
)
const contactPhone = computed(
  () =>
    mch.value?.application?.phone ||
    mch.value?.shop?.phone ||
    detailData.value.phone ||
    ''
)
const contactAddress = computed(
  () => mch.value?.application?.shopAddress || mch.value?.location?.text || ''
)

// ===== 店员「功能权限」（详情里的只读展示）=====
// 只有**员工账号**这一档有东西可看：店主天然全权限，普通用户 / 管理员不参与这套授权。
// 权限由店主在商家端「店员管理」页分配，后台这里不提供编辑入口（改了商家端不知道）。
const isStaffDetail = computed(
  () => isMerchantDetail.value && !isShopOwnerRow(detailData.value)
)

/**
 * 详情里 nickname 那一格的标题，同一个字段三种叫法：
 *   - 店员      → 「名称」：员工填的是自己的名字，跟店无关，叫「店铺名」会误导
 *   - 店主/商家 → 「店铺名」：商家昵称就是这家店的对外名（用户端商品详情取它）
 *   - 其他角色  → 「昵称」
 */
const detailNameLabel = computed(() => {
  if (!isMerchantDetail.value) return '昵称'
  return isStaffDetail.value ? '名称' : '店铺名'
})

/**
 * 该店员被分配到的权限 key。
 * 三态口径与后端 normalizeStaffPermissions 一致：
 *   - `null`  → 店主还没调整过 = 全部权限（新店员的默认值）
 *   - `[]`    → 全部勾选被取消，只剩工作台
 *   - 数组    → 只有这几项
 */
const staffPermissions = computed(() => {
  if (!isStaffDetail.value) return null
  const raw = detailData.value.permissions
  return Array.isArray(raw) ? raw : null
})

// 渲染成「已开放 / 未开放」两组而不是只列被开的几项：
// 只列有的，管理员看到「商品管理」会当成全部，看不出「售后其实没给他」
const grantedPermissions = computed(() => {
  const granted = staffPermissions.value
  if (granted === null) return STAFF_PERMISSIONS.map((p) => p.key)
  return STAFF_PERMISSIONS.filter((p) => granted.includes(p.key)).map((p) => p.key)
})

const revokedPermissions = computed(() => {
  const granted = staffPermissions.value
  if (granted === null) return []
  return STAFF_PERMISSIONS.filter((p) => !granted.includes(p.key)).map((p) => p.key)
})

// 详情弹窗「角色」那格：商家要带出店主 / 店员，普通用户与管理员就用角色本身
const detailRoleText = computed(() => {
  const role = detailData.value.role
  if (!role) return '—'
  const base = userRoleLabel(role)
  return role === 'merchant' ? `${base} · ${shopRoleText(detailData.value)}` : base
})

// 「所属商家」那格：只给编号没有意义，补上店铺名（员工账号后端会带 ownerShopName，
// 聚合数据里的 owner.name 是同一家店）
const detailOwnerName = computed(() => {
  const id = detailData.value.merchantId
  if (!id) return ''
  return mch.value?.owner?.name || detailData.value.ownerShopName || String(id)
})

// 商家码属于「店主」：员工账号详情里展示的是所属店主的码，生成 / 重置也必须
// 打到店主身上（后端 generateMerchantCode 只允许对非员工账号生成）
const shopOwnerId = computed(() => mch.value?.shop?.id || detailData.value.id)

// 订单状态按业务流程排序，且只列真正有单的状态 —— 把 6 个状态连 0 一起铺出来
// 反而看不清「这家店的单卡在哪一步」
const ORDER_STATUS_SEQ = ['待付款', '待发货', '待收货', '已完成', '已取消', '已退款']
const orderStatusList = computed(() => {
  const byStatus = mch.value?.stats?.orders?.byStatus || {}
  return ORDER_STATUS_SEQ.filter((s) => Number(byStatus[s]) > 0).map((s) => ({
    name: s,
    count: Number(byStatus[s]) || 0
  }))
})

// 金额统一 ¥ 千分位 + 两位小数：成交额是汇总数，不给小数位容易看成另一个量级
const money = (v) =>
  '¥' +
  (Number(v) || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

// 主营类目可能来自入驻申请申报，也可能是后端按商品分类推的 —— 后者要标出来，
// 否则管理员会把它当成商家自己申报的信息
const categoryText = computed(() => {
  const shop = mch.value?.shop
  if (!shop || !shop.category) return '—'
  return shop.categoryFrom === 'products'
    ? `${shop.category}（按商品推断）`
    : shop.category
})

// 入驻申请状态口径与「商家申请」页保持一致，别两处说法不一
const APP_STATUS = { pending: '待审核', approved: '已通过', rejected: '已驳回' }
const APP_STATUS_TAG = { pending: 'warning', approved: 'success', rejected: 'danger' }
const appStatusText = (s) => APP_STATUS[s] || s || '—'
const appStatusTag = (s) => APP_STATUS_TAG[s] || 'info'

/**
 * 详情里直接重置 / 生成商家码。
 * 与列表「商家码」列那个按钮同一套口径（同一后端接口），只是对象换成当前店铺的店主；
 * 成功后同时更新聚合数据与列表行，避免关掉弹窗后列表还挂着旧码。
 */
const detailCodeLoading = ref(false)
// 商家码只在「还没生成」时可生成一次，生成后不可更改 ——
// 所以既没有二次确认，也没有「重新生成」分支（后端对已有码会直接拒绝）。
const handleGenerateCodeInDetail = async () => {
  const summary = mch.value
  if (!summary) return
  const targetId = shopOwnerId.value

  detailCodeLoading.value = true
  try {
    const res = await generateMerchantCode(targetId)
    const code = res?.merchantCode || ''
    summary.merchantCode = code
    const row = tableData.value.find((u) => u.id === targetId)
    if (row) row.merchantCode = code
    ElMessage.success(`商家码已生成：${code}`)
  } catch (e) {
    // 错误已由响应拦截器统一提示
  } finally {
    detailCodeLoading.value = false
  }
}

// 申请还没处理完时（待审核），管理员多半要过去处理
const goApplicationPage = () => {
  router.push('/admin/merchant-applications')
}

// 描述表列数：手机上必须收成一列。两列时内容列只剩百来像素，
// 邮箱会被断成「ch/en/sh…」竖排、手机号也会被从中间切开（实测过）。
// column 是渲染结构（不是 CSS），只能跟着视口动态给。
const NARROW_MQ = '(max-width: 768px)'
const isNarrow = ref(false)
let narrowMq = null
const syncNarrow = (e) => {
  isNarrow.value = e.matches
}
const descCol = computed(() => (isNarrow.value ? 1 : 2))

// ===== 封禁商家（仅管理员，且必须填理由）=====
// 「封禁」没有做成编辑弹窗里的一个开关，而是独立入口 —— 它是一次带原因的处置动作，
// 理由必须以提交表单的方式强制填写并落库（后端亦会拒绝空理由，见 banMerchant）。
// 入口只给商家列表：管理员之间互相封禁会直接把后台锁死，普通用户也没有店铺可关。
// （isSuperAdmin 定义在下方，computed 惰性求值，用到时已初始化）
const canBan = computed(() => isSuperAdmin.value && currentRole.value === 'merchant')

const banSubmitting = ref(false)
const banTarget = ref({})
const banFormRef = ref()
const banForm = reactive({ reason: '' })

// 封禁会连带把该商家**所有在架商品下架**（后端同一事务里做，见 banMerchant），
// 解封时再把这批原样恢复（只认封禁牵连的那批，见 unbanMerchant 与 Product.delistedByBan），
// 这是个不小的动作，所以打开弹窗时先查一下「会影响到几件」，让管理员在按确认前
// 就看到后果，而不是封完回前台才发现货架空了。
// 复用商品列表接口（merchantId + status=on）只读 total，不新增后端端点。
// 值为 null 表示还没查到（加载中 / 查询失败）—— 此时不报数字，
// 因为「封禁后会下架」是确定会发生的，不该跟着查询一起消失。
const banOnShelf = ref(null)
const banCountLoading = ref(false)

const banRules = {
  reason: [
    { required: true, message: '请填写封禁理由', trigger: 'blur' },
    { max: 200, message: '封禁理由最多 200 个字符', trigger: 'blur' }
  ]
}

// 常用封禁条件：管理员封禁十有八九就是这几种情形，做成可点选的条件省得每次手打，
// 也让措辞统一 —— 理由要落库、要在列表和详情里给人看，写法五花八门反而看不清。
// 点选只是**替你往输入框里写字**，不是枚举字段：选完还能继续编辑，也可以完全不选、只写自定义理由。
const BAN_PRESET_REASONS = [
  '出售假冒或侵权商品',
  '商品与描述严重不符',
  '多次未按期发货',
  '恶意刷单或虚假交易',
  '售后处理消极、拒不退换',
  '发布违禁或违规商品',
  '辱骂买家、服务态度恶劣'
]

// 选中态不单独存一份，而是直接从输入框文本里判定 ——
// 手动把某个词删掉时高亮会自动消失，不会出现「按钮亮着、文字却没了」的错位。
const isBanPresetOn = (text) => banForm.reason.includes(text)

// 多选条件之间用中文分号拼接（理由里本来就少见分号，不会被误拆）
const toggleBanReason = (text) => {
  const parts = banForm.reason
    .split('；')
    .map((s) => s.trim())
    .filter(Boolean)
  const idx = parts.indexOf(text)
  if (idx >= 0) {
    parts.splice(idx, 1)
  } else {
    // 200 是后端上限，超了就直接别往里塞，否则提交时才被拦、还得自己找哪条多余的
    const next = parts.concat(text).join('；')
    if (next.length > 200) {
      ElMessage.warning('封禁理由最多 200 个字符，无法再添加条件')
      return
    }
    parts.push(text)
  }
  banForm.reason = parts.join('；')
  // 点了就说明填了理由，立刻收掉「请填写封禁理由」的红字，别让表单报错挂在那儿
  banFormRef.value?.clearValidate('reason')
}

const loadBanOnShelf = async (merchantId) => {
  banOnShelf.value = null
  banCountLoading.value = true
  try {
    // pageSize 取 1：只要 total 这一个数，不必真把商品拉回来
    const res = await getProductList({ merchantId, status: 'on', page: 1, pageSize: 1 })
    // 连着开两个商家的弹窗时，只认最后一次请求的结果，否则会显示上一个人的件数
    if (banTarget.value.id !== merchantId) return
    banOnShelf.value = Number(res?.total) || 0
  } catch (e) {
    // 查不到就不显示件数（错误提示已由拦截器弹出），不影响封禁本身
    banOnShelf.value = null
  } finally {
    if (banTarget.value.id === merchantId) banCountLoading.value = false
  }
}

const openBanDialog = (row) => {
  banTarget.value = row
  banForm.reason = ''
  openPanel('ban', { id: row.id })
  banFormRef.value?.clearValidate()
  loadBanOnShelf(row.id)
}

const confirmBan = () => {
  if (!banFormRef.value) return
  banFormRef.value.validate(async (valid) => {
    if (!valid) return
    banSubmitting.value = true
    const name = banTarget.value.username
    try {
      const res = await banMerchant(banTarget.value.id, banForm.reason.trim())
      // 件数以后端返回的 delistedCount 为准：弹窗里那个数是「打开弹窗那一刻」的快照，
      // 期间商家可能自己上架/下架过，拿快照报结果会说谎
      const count = Number(res?.delistedCount) || 0
      ElMessage.success(
        count > 0
          ? `已封禁「${name}」，同时下架了 ${count} 件在架商品`
          : `已封禁「${name}」（该商家当前没有在架商品）`
      )
      await closePanel()
      fetchList()
    } catch (e) {
      // 错误提示已由拦截器弹出；弹窗保持打开，方便改完理由重试
    } finally {
      banSubmitting.value = false
    }
  })
}

/**
 * 复制商家码：这个码要发给商家，手抄容易错。
 * 列表已不再铺「商家码」列，码的展示与首次生成都收敛到详情弹窗里
 * （见 handleGenerateCodeInDetail）—— 一行表里塞一串随机码 + 一个生成按钮，
 * 既占宽度又用得极少，不如点开详情一次看完。
 */
const copyMerchantCode = async (code) => {
  try {
    await navigator.clipboard.writeText(code)
    ElMessage.success('商家码已复制')
  } catch {
    ElMessage.warning('复制失败，请手动选中复制')
  }
}

const handleUnban = (row) => {
  // 解封会连带把「封禁时被下架」的那批商品恢复上架（后端同一事务里做）。
  // 但商家自己下架的不会被强行翻上来、库存为 0 的也上不去 —— 先说清楚，
  // 省得解封完回前台发现还有商品停着，以为没生效。
  ElMessageBox.confirm(
    `确定解封商家「${row.username}」吗？解封后该账号可以重新登录商家端。` +
      '封禁时被自动下架的商品会一并恢复上架（商家自己下架的、以及库存为 0 的不受影响）。',
    '解封确认',
    { confirmButtonText: '确定解封', cancelButtonText: '取消', type: 'warning' }
  )
    .then(async () => {
      try {
        const res = await unbanMerchant(row.id)
        const restored = Number(res?.restoredCount) || 0
        const skipped = Number(res?.skippedCount) || 0
        // 件数以后端返回为准：弹窗打开期间商品可能被改动过
        let msg = '已解封'
        if (restored > 0 && skipped > 0) {
          msg = `已解封，自动恢复上架 ${restored} 件；另有 ${skipped} 件因库存为 0 未恢复`
        } else if (restored > 0) {
          msg = `已解封，自动恢复上架 ${restored} 件商品`
        } else if (skipped > 0) {
          msg = `已解封（${skipped} 件商品因库存为 0 未恢复上架）`
        }
        ElMessage.success(msg)
        fetchList()
      } catch (e) {
        // 错误提示已由拦截器弹出
      }
    })
    .catch(() => {})
}

// 详情里的封禁信息：只有「因封禁而停用」时才有理由。
// isActive 与 banReason 一起判 —— 解封时后端会把理由清空，不用额外加状态位
const isBanned = computed(
  () => !detailData.value.isActive && Boolean(detailData.value.banReason)
)

// 详情里的状态文案：因封禁停用与人为停用分开说，别一律显示「已禁用」
const detailStatusText = computed(() => {
  if (detailData.value.isActive) return '启用中'
  return isBanned.value ? '已封禁' : '已禁用'
})

// ===== 用户重置码弹窗 =====
// 「后台把一串码交给对方」的场景只剩这一个：为普通用户现场生成一次性验证码
// （6 位数字 / 30 分钟有效 / 用过即废，用于前台找回密码），所以弹窗里先选人、再生成。
//
// 原本共用这套结构的「商家注册码」按钮已从工具栏撤掉：它是一个全站通用的固定码、
// 与任何具体账号都没有关系，挂在列表顶部对每个列表都说不上关联。
// 现在挪进商家详情弹窗，跟这家店自己的「商家码」挨着显示（见 registerCode），
// 两个码的差异就在那里讲清。
const CODE_META = {
  title: '用户重置码',
  subtitle: '选择一个用户，为他生成一次性重置码',
  copyLabel: '复制重置码',
  successText: '重置码已复制'
}

const isSuperAdmin = computed(() => getRole() === 'admin')

const codeLoading = ref(false)
const codeValue = ref('')
const codeEnabled = ref(false)
const codeTip = ref('')
// 失败原因：请求本身失败（后端未重启 / 接口不通）或后端给出的具体拒绝理由
const codeMessage = ref('')

// --- 用户模式：选人用的状态 ---
const targetUserId = ref(null)
const selectedUser = ref(null)
const userOptions = ref([])
const userSearching = ref(false)
// 远程搜索是异步的，用递增序号只认最后一次请求的结果，
// 否则先发的慢请求回来会盖掉后发的（表现为「搜了半天结果对不上」）
let searchSeq = 0

const userOptionLabel = (u) => {
  const extra = u.email || u.phone || ''
  return extra ? `${u.username}（${extra}）` : u.username
}

// 拉取候选用户：只列 role=user 的账号（后端同样只对这一类开放重置通道）
const fetchUserOptions = async (keyword) => {
  const seq = ++searchSeq
  userSearching.value = true
  try {
    const res = await getUserList({
      role: 'user',
      keyword: keyword || undefined,
      page: 1,
      pageSize: 20
    })
    if (seq !== searchSeq) return
    const list = (res && res.list) || []
    // 已选中的人可能不在新结果里，补回列表，否则下拉框会退化成一串裸 ID
    if (selectedUser.value && !list.some((u) => u.id === selectedUser.value.id)) {
      list.unshift(selectedUser.value)
    }
    userOptions.value = list
  } catch (e) {
    if (seq === searchSeq) userOptions.value = []
  } finally {
    if (seq === searchSeq) userSearching.value = false
  }
}

const handlePickUser = (id) => {
  selectedUser.value = userOptions.value.find((u) => u.id === id) || null
}

// ===== 商家注册码（全站通用的固定码，服务端 .env 的 MERCHANT_REGISTER_CODE）=====
// 商家端注册时**必填**的准入码，与本店的「商家码」是两回事（下面 detail 里会并排讲清）。
// 它是服务端常量、不随账号变，所以同一会话取一次就够；取不到留空，
// 详情里按「无法获取」渲染，不弹错打断查看。
const registerCode = ref('')
const registerCodeLoading = ref(false)
// 缓存为空串也是「已取过」，用 null 区分「还没问过服务端」
let registerCodeCache = null

const loadRegisterCode = async () => {
  if (registerCodeCache !== null) {
    registerCode.value = registerCodeCache
    return
  }
  registerCodeLoading.value = true
  try {
    const res = await authApi.merchantRegisterCode()
    const code = (res && res.registerCode) || ''
    registerCodeCache = code
    registerCode.value = code
  } catch (e) {
    // 错误已由拦截器弹过一次，这里不再叠加提示
    registerCode.value = ''
  } finally {
    registerCodeLoading.value = false
  }
}

// 点「用户重置码」：打开整页并预载候选用户
const handleOpenUserResetCode = () => {
  codeMessage.value = ''
  codeEnabled.value = false
  codeValue.value = ''
  codeTip.value = ''
  selectedUser.value = null
  targetUserId.value = null
  fetchUserOptions('')
  openPanel('code')
}

// 生成完想换个人：退回选人态（已生成的码不回收，下次生成时后端会自动作废旧码）
const handleResetPicker = () => {
  codeEnabled.value = false
  codeValue.value = ''
  codeTip.value = ''
  codeMessage.value = ''
  selectedUser.value = null
  targetUserId.value = null
  fetchUserOptions('')
}

// 为选中的人生成一次性验证码（会作废他之前的码）
const handleGenerateForSelected = async () => {
  const user = selectedUser.value
  if (!user) return
  codeLoading.value = true
  codeMessage.value = ''
  try {
    const res = await generateResetCode(user.id)
    codeValue.value = (res && res.code) || ''
    codeEnabled.value = Boolean(codeValue.value)
    if (codeEnabled.value) {
      codeTip.value = `把这个码告诉 ${(res && res.username) || user.username}，${
        (res && res.ttlMinutes) || 30
      } 分钟内有效，用过即失效。`
    } else {
      codeMessage.value = '生成失败，请稍后重试'
    }
  } catch (e) {
    // 拦截器已弹过 toast，这里再留在弹窗里，免得 toast 一闪而过看不清
    codeMessage.value = (e && e.message) || '生成失败，请稍后重试'
  } finally {
    codeLoading.value = false
  }
}

// 复制当前码到剪贴板（降级用 execCommand，兼容非 https 环境）
const handleCopyCode = async () => {
  if (!codeValue.value) return
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(codeValue.value)
    } else {
      const input = document.createElement('textarea')
      input.value = codeValue.value
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
    }
    ElMessage.success(CODE_META.successText)
  } catch (e) {
    ElMessage.warning('复制失败，请手动选中复制')
  }
}

// 侧边栏在三个角色列表之间切换时，走的仍是同一条路由（只有 query 变），
// 组件不会重建、onMounted 不会重跑 —— 必须 watch 到角色变了再重新拉数据。
// 换列表时把关键词和页码归零：拿着一类列表的搜索词去搜另一类，多半是空结果。
watch(currentRole, (role) => {
  if (role === searchParams.role) return
  searchParams.role = role
  searchParams.keyword = ''
  // 状态下拉只有商家列表有；切到别的列表后这个值必须归零，
  // 否则切回商家时会带着一个「已封禁」的隐形筛选，看着像数据丢了
  searchParams.status = 'all'
  searchParams.page = 1
  fetchList()
})

// 商家列表再拆「店主 / 店员」（?isOwner=true / false）：这两个菜单走同一条路由、
// 角色都是 merchant，上面的 currentRole watch 不触发 —— 必须另 watch isOwnerFilter。
// 只在角色仍是 merchant 时重拉（否则切去别的角色时这里会跟 currentRole watch 抢着发一次）。
watch(isOwnerFilter, () => {
  if (currentRole.value !== 'merchant') return
  searchParams.keyword = ''
  searchParams.status = 'all'
  searchParams.page = 1
  fetchList()
})

// 直接刷新 / 外部链接进来时按 URL 复原当前子页面
const restorePanel = async () => {
  if (!panel.value) return
  if (panel.value === 'form') {
    if (!panelId.value) {
      dialogType.value = 'add'
      resetForm()
      return
    }
    const res = await getUserInfo(panelId.value).catch(() => null)
    if (res) fillEditForm(res)
    return
  }
  if (panel.value === 'detail' && panelId.value) {
    loadDetail(panelId.value)
    return
  }
  if (panel.value === 'ban' && panelId.value) {
    const res = await getUserInfo(panelId.value).catch(() => null)
    if (res) {
      banTarget.value = res
      loadBanOnShelf(res.id)
    }
    return
  }
  if (panel.value === 'code') {
    codeMessage.value = ''
    codeEnabled.value = false
    codeValue.value = ''
    codeTip.value = ''
    fetchUserOptions('')
  }
}

onMounted(() => {
  // 详情描述表的列数跟随视口变化（见 descCol）
  narrowMq = window.matchMedia(NARROW_MQ)
  isNarrow.value = narrowMq.matches
  narrowMq.addEventListener('change', syncNarrow)
  // searchParams.role 初始化时就取了当前角色，这里只需要发一次请求
  fetchList()
  restorePanel()
})

onUnmounted(() => {
  if (narrowMq) narrowMq.removeEventListener('change', syncNarrow)
  narrowMq = null
})
</script>

<template>
  <div class="users-page">
    <!-- 搜索栏（子页面打开时整体隐藏，列表状态保留在内存里） -->
    <div v-show="!panel" class="toolbar">
      <div class="search-group">
        <!-- 三个列表的结构完全一样，这里标一下当前是哪一类，切过去不至于看错 -->
        <el-tag :type="currentRoleTagType" effect="plain" round class="role-chip">
          {{ pageLabel }}
        </el-tag>
        <el-input
          v-model="searchParams.keyword"
          :placeholder="currentRole === 'merchant' ? '请输入用户名 / 店铺名搜索' : '请输入用户名 / 昵称搜索'"
          clearable
          class="search-input"
          :prefix-icon="Search"
          @keyup.enter="handleSearch"
        />
        <!-- 状态查询（仅商家列表）：封禁/解封后不必翻遍整页找人，选「已封禁」直接列出来。
             选完即查（@change），跟关键词一起也被「重置」清空。 -->
        <el-select
          v-if="currentRole === 'merchant'"
          v-model="searchParams.status"
          class="status-select"
          @change="handleSearch"
        >
          <el-option label="全部状态" value="all" />
          <el-option label="正常" value="active" />
          <el-option label="已封禁" value="banned" />
        </el-select>
        <el-button type="primary" :icon="Search" @click="handleSearch">搜索</el-button>
        <el-button :icon="Refresh" @click="handleReset">重置</el-button>
      </div>
      <div class="toolbar-actions">
        <el-button
          v-if="isSuperAdmin"
          :icon="Unlock"
          @click="handleOpenUserResetCode"
        >用户重置码</el-button>
        <el-button type="success" :icon="Plus" @click="handleAdd">新增用户</el-button>
      </div>
    </div>

    <!-- 数据表格 -->
    <div v-show="!panel" class="table-wrapper">
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        border
        style="width: 100%"
      >
        <!-- 列宽分两套。商家列表是 7 列 + 固定 300px 操作列（商家码那一列已收进详情弹窗，
             腾出的宽度让「店铺名 / 注册时间」不用互相挤）。1440 视口下表格可用宽度约 1140
             （1366 下约 1066）：一旦总宽超了就会横向滚动，而滚动时「状态」列会被
             fixed="right" 的操作列盖住（肉眼看着就是「这列没渲染」）—— 实测踩过。 -->
        <el-table-column prop="id" label="ID" :width="currentRole === 'merchant' ? 60 : 80" align="center" />
        <el-table-column
          prop="username"
          label="用户名"
          :min-width="currentRole === 'merchant' ? 100 : 120"
          show-overflow-tooltip
        />
        <!-- 商家列表多一列「店铺名」：对商家来说 nickname 就是店铺名（用户端商品详情的
             店铺展示名取的就是它、空了回退用户名），管理员在这里直接看到买家看到的那个名字。
             店员那一格不显示他自己的昵称 —— 店铺名属于「店」、挂在店主记录上，所以取后端
             一并带出的 ownerShopName（同一列里店员与店主混排，看的是各自所属/自营的店铺）。
             普通用户 / 管理员没有「店铺」概念，这两个列表不渲染这一列。 -->
        <el-table-column
          v-if="currentRole === 'merchant'"
          label="店铺名"
          min-width="118"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <!-- 店员账号：店铺名是「店」的属性、存在店主那条记录上（后端 findAll 一并带出
                 ownerShopName）。这里直接显示所属店主的店铺名 —— 否则这一列对店员来说
                 要么空着、要么显示他自己的昵称，管理员根本看不出他属于哪家店 -->
            <span
              v-if="row.merchantId"
              :title="`所属店铺（店主账号的店铺名）`"
              :class="{ 'muted-text': !row.ownerShopName }"
            >{{ row.ownerShopName || '未设置' }}</span>
            <!-- 店主本人：用自己的 nickname；没设时灰字回退用户名，既与买家端的兜底展示一致，
                 又能让管理员一眼分清「真设了」还是「其实没设」 -->
            <span v-else-if="row.nickname">{{ row.nickname }}</span>
            <!-- 「店员」的身份标记移到旁边的「角色」列统一呈现，这里不再重复挂一个标签 -->
            <span v-else class="muted-text" title="未设置店铺名，买家端显示用户名">{{ row.username }}</span>
          </template>
        </el-table-column>
        <el-table-column
          prop="phone"
          label="手机号"
          :min-width="currentRole === 'merchant' ? 112 : 130"
          show-overflow-tooltip
        />
        <!-- 商家列表不显示邮箱：商家是「注册码 + 用户名/密码/手机号」注册的、本来就没有邮箱
             （库里两位商家该字段都是空），而这一列在商家列表里顶多分到 90px、放不下任何邮箱。
             省下的宽度留给「店铺名」与「状态」—— 详情弹窗里邮箱照常可见。 -->
        <el-table-column
          v-if="currentRole !== 'merchant'"
          prop="email"
          label="邮箱"
          min-width="180"
          show-overflow-tooltip
        />
        <!-- 商家列表这一列显示的是「店主 / 店员」而不是「商家」：整页 role 都是
             merchant，写「商家」信息量为零，真正要区分的是这个账号在主子关系里的
             位置 —— 店主自己开的店，还是用商家码加进来的员工 -->
        <el-table-column label="角色" width="100" align="center">
          <template #default="{ row }">
            <el-tag
              v-if="row.role === 'merchant'"
              :type="shopRoleTagType(row)"
              effect="light"
            >
              {{ shopRoleText(row) }}
            </el-tag>
            <el-tag v-else :type="userRoleTagType(row.role)" effect="light">
              {{ userRoleLabel(row.role) }}
            </el-tag>
          </template>
        </el-table-column>
        <!-- 注册方式：这个账号最初是怎么注册的。老账号无字段，按「历史账号」显示。
             宽度取整列里最长的标签（入驻申请开店）够放，商家列表也不至于因此换行 -->
        <el-table-column label="注册方式" width="104" align="center">
          <template #default="{ row }">
            <el-tag :type="registerMethodTag(row.registerMethod)" effect="plain" size="small">
              {{ registerMethodText(row.registerMethod) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column
          label="注册时间"
          :min-width="currentRole === 'merchant' ? 150 : 174"
          show-overflow-tooltip
        >
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <!-- 状态列只在商家列表出现：其他角色没有封禁入口，这一列会永远是「正常」 -->
        <el-table-column
          v-if="currentRole === 'merchant'"
          label="状态"
          width="88"
          align="center"
        >
          <template #default="{ row }">
            <!-- 鼠标悬停直接看封禁理由，省得为了知道原因再点进详情 -->
            <el-tooltip
              :disabled="row.isActive || !row.banReason"
              :content="row.banReason || ''"
              placement="top"
            >
              <el-tag :type="row.isActive ? 'success' : 'danger'" effect="plain">
                {{ row.isActive ? '正常' : '已封禁' }}
              </el-tag>
            </el-tooltip>
          </template>
        </el-table-column>
        <!-- 商家码**不再占一列**：一串随机码 + 一个「生成」按钮，在列表里几乎没人用，
             却要吃掉 140 多像素（商家列表本来就紧，多这一列之前是要横向滚的）。
             现在点「详情」看 —— 弹窗里同时给出本店商家码、全站通用的商家注册码、
             入驻申请发过的专属码，还有这家店的员工列表。 -->
        <!-- 商家列表多一个「封禁/解封」，4 个带图标的链接按钮在 260px 下会折行
             （「删除」被挤到第二行，像主操作，容易误点）—— 实测需要 300px -->
        <el-table-column
          label="操作"
          :width="currentRole === 'merchant' ? 320 : 250"
          align="center"
          fixed="right"
        >
          <template #default="{ row }">
            <div class="ops-actions">
              <el-button type="primary" link :icon="View" @click="handleView(row)">详情</el-button>
              <el-button type="primary" link :icon="Edit" @click="handleEdit(row)">编辑</el-button>
              <!-- 封禁 / 解封：只有管理员在商家列表看得到（普通用户、管理员列表都没有入口） -->
              <el-button
                v-if="canBan && row.isActive"
                type="warning"
                link
                :icon="Lock"
                @click="openBanDialog(row)"
              >封禁</el-button>
              <el-button
                v-else-if="canBan"
                type="success"
                link
                :icon="Unlock"
                @click="handleUnban(row)"
              >解封</el-button>
              <el-button type="danger" link :icon="Delete" @click="handleDelete(row)">删除</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-wrapper">
        <el-pagination
          v-model:current-page="searchParams.page"
          v-model:page-size="searchParams.pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handleSizeChange"
          @current-change="handlePageChange"
        />
      </div>
    </div>

    <!-- 新增/编辑（整页，不再是弹窗） -->
    <SubPage
      v-if="panel === 'form'"
      :title="dialogType === 'add' ? '新增用户' : '编辑用户'"
      :subtitle="dialogType === 'add' ? '填写账号资料并分配角色' : '修改账号资料，或重置登录密码'"
      @back="closePanel"
    >
      <template #badge>
        <el-tag :type="userRoleTagType(form.role)" effect="light" size="small">
          {{ userRoleLabel(form.role) }}
        </el-tag>
      </template>
      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        label-width="88px"
        class="user-form"
      >
        <p class="section-title">基本信息</p>
        <el-form-item label="用户名" prop="username">
          <el-input
            v-model="form.username"
            placeholder="请输入用户名"
            :disabled="dialogType === 'edit'"
          />
        </el-form-item>
        <!-- 同一个字段（nickname），角色不同叫法不同：商家叫「店铺名」——它会出现在
             用户端商品详情的店铺入口上，叫「昵称」会让管理员以为是个人昵称、直接跳过不填。
             但**店员**是例外：他的昵称是自己的名字、跟店无关，那格跟详情弹窗一样叫「名称」 -->
        <el-form-item :label="formNameLabel" prop="nickname">
          <el-input v-model="form.nickname" :placeholder="formNamePlaceholder" />
        </el-form-item>
        <el-form-item label="手机号" prop="phone">
          <el-input v-model="form.phone" placeholder="请输入手机号" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="form.email" placeholder="请输入邮箱" />
        </el-form-item>
        <!-- 资料字段与详情页「联系方式与资料」对齐，编辑时可补全 -->
        <el-form-item label="性别">
          <el-select v-model="form.gender" placeholder="未设置" clearable style="width: 100%">
            <el-option label="男" value="male" />
            <el-option label="女" value="female" />
          </el-select>
        </el-form-item>
        <el-form-item label="生日">
          <el-date-picker
            v-model="form.birthday"
            type="date"
            placeholder="选择生日"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="所在地区">
          <div class="region-row">
            <el-input v-model="form.province" placeholder="省份" />
            <el-input v-model="form.city" placeholder="城市" />
            <el-input v-model="form.district" placeholder="区县" />
          </div>
        </el-form-item>
        <el-form-item label="个人简介">
          <el-input
            v-model="form.bio"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="选填，最多 500 字"
          />
        </el-form-item>
        <p class="section-title">{{ dialogType === 'add' ? '账号设置' : '密码' }}</p>
        <!-- 角色只在新增时可选：编辑态改角色会让这条从当前列表里消失，
             而且角色决定权限判定，不属于「随手改改」的资料字段。
             编辑态的角色仍在弹窗头部以标签只读展示，看得见、改不了。 -->
        <el-form-item v-if="dialogType === 'add'" label="角色" prop="role">
          <el-select v-model="form.role" placeholder="请选择角色" style="width: 100%">
            <el-option label="管理员" value="admin" />
            <el-option label="普通用户" value="user" />
            <el-option label="商家" value="merchant" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="dialogType === 'add'" label="密码" prop="password">
          <el-input v-model="form.password" type="password" placeholder="请输入密码" show-password />
        </el-form-item>
        <!-- 编辑态：不做「新密码输入框」，直接一键重置成固定初始值 -->
        <el-form-item v-else label="密码">
          <div class="pwd-reset-row">
            <el-button class="pwd-reset-btn" @click="handleResetPassword">重置密码</el-button>
            <span class="pwd-reset-tip">将登录密码重置为 123456</span>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button class="dialog-btn" @click="closePanel">取消</el-button>
        <el-button
          class="dialog-btn"
          type="primary"
          :loading="submitting"
          @click="handleSave"
        >{{ dialogType === 'add' ? '确认新增' : '保存修改' }}</el-button>
      </template>
    </SubPage>

    <!-- 用户详情（整页；普通用户 / 商家 / 管理员三个列表共用） -->
    <SubPage
      v-if="panel === 'detail'"
      :title="isMerchantDetail ? '商家详情' : '用户详情'"
      :subtitle="isMerchantDetail ? '店铺资料、经营数据、码与账号信息' : '账号资料与最近活动记录'"
      :loading="detailLoading"
      @back="closePanel"
    >
      <template #badge>
        <el-tag
          v-if="detailData.role"
          :type="userRoleTagType(detailData.role)"
          effect="light"
          size="small"
        >
          {{ userRoleLabel(detailData.role) }}
        </el-tag>
      </template>

      <div class="detail-body">
        <!-- 概览卡：一眼看清是谁、什么状态 -->
        <div class="user-card">
          <el-avatar :size="52" :src="detailData.avatar" class="user-avatar">
            {{ avatarText(detailData) }}
          </el-avatar>
          <div class="user-card-main">
            <div class="user-card-line">
              <span class="user-card-name">
                {{ detailData.nickname || detailData.username || '—' }}
              </span>
              <el-tag
                :type="detailData.isActive ? 'success' : 'danger'"
                effect="plain"
                size="small"
              >
                {{ detailStatusText }}
              </el-tag>
            </div>
            <div class="user-card-sub">
              <span>ID：{{ dash(detailData.id) }}</span>
              <span>账号：{{ dash(detailData.username) }}</span>
            </div>
          </div>
        </div>

        <!-- 封禁记录放在概览卡正下方 —— 「为什么被停用」是打开详情最想知道的事，
             原本塞在时间记录之后，弹窗要滚动才看得到（实测第一屏完全看不见）。
             解封时后端会清空理由，所以不会出现「已启用 + 挂着封禁原因」的矛盾状态 -->
        <template v-if="isBanned">
          <p class="detail-section-title">封禁记录</p>
          <div class="ban-box">
            <div class="ban-row">
              <span class="ban-label">封禁理由</span>
              <span class="ban-desc">{{ detailData.banReason }}</span>
            </div>
            <div class="ban-row">
              <span class="ban-label">封禁时间</span>
              <span>{{ formatTime(detailData.bannedAt) }}</span>
            </div>
            <div class="ban-row">
              <span class="ban-label">操作人</span>
              <span>{{ detailData.bannedBy ? `管理员 ID ${detailData.bannedBy}` : '—' }}</span>
            </div>
          </div>
        </template>

        <!-- ===== 商家专属区块（仅 role=merchant）=====
             数据来自 /users/:id/merchant-summary 这一个聚合接口（店铺资料 / 经营数据 /
             员工 / 商家码 / 入驻来源）。与上面的基本资料并行加载，失败只让对应 tab 空着。
             账号资料与店铺经营信息分 tab 展示，信息再多也不用一屏滚到底 -->
        <template v-if="isMerchantDetail">
          <el-tabs v-model="merchantTab" class="mch-tabs">
            <!-- 基本信息：账号本身的资料，与店铺经营信息分开 -->
            <el-tab-pane label="基本信息" name="base">
              <div class="mch-pane">
                <p class="detail-section-title">账号信息</p>
                <el-descriptions :column="descCol" border class="detail-desc">
                  <el-descriptions-item label="用户名">{{ dash(detailData.username) }}</el-descriptions-item>
                  <!-- 与编辑表单同口径：商家这一格叫「店铺名」，店员是自己的「名称」 -->
                  <el-descriptions-item :label="detailNameLabel">
                    {{ dash(detailData.nickname) }}
                  </el-descriptions-item>
                  <el-descriptions-item label="角色">
                    <el-tag
                      :type="
                        detailData.role === 'merchant'
                          ? shopRoleTagType(detailData)
                          : userRoleTagType(detailData.role)
                      "
                      effect="light"
                      size="small"
                    >
                      {{ detailRoleText }}
                    </el-tag>
                  </el-descriptions-item>
                  <el-descriptions-item label="注册方式">
                    <el-tag :type="registerMethodTag(detailData.registerMethod)" effect="plain" size="small">
                      {{ registerMethodText(detailData.registerMethod) }}
                    </el-tag>
                  </el-descriptions-item>
                  <el-descriptions-item label="账号状态">
                    <el-tag
                      :type="detailData.isActive ? 'success' : 'danger'"
                      effect="plain"
                      size="small"
                    >
                      {{ detailStatusText }}
                    </el-tag>
                  </el-descriptions-item>
                  <el-descriptions-item label="积分">{{ dash(detailData.points) }}</el-descriptions-item>
                  <!-- 商家账号的 merchantId 指向的是**所属店铺的店主**；只显示一个编号
                       看不出是谁，所以补上店铺名，编号降级成括号里的次要信息 -->
                  <el-descriptions-item :label="detailData.role === 'merchant' ? '所属店铺' : '所属商家'">
                    <span v-if="detailData.merchantId">
                      {{ detailOwnerName }}
                      <span class="muted-text">（ID {{ detailData.merchantId }}）</span>
                    </span>
                    <span v-else class="muted-text">—</span>
                  </el-descriptions-item>
                </el-descriptions>

                <p class="detail-section-title">联系方式与资料</p>
                <el-descriptions :column="descCol" border class="detail-desc">
                  <el-descriptions-item label="手机号">{{ dash(detailData.phone) }}</el-descriptions-item>
                  <el-descriptions-item label="邮箱">{{ dash(detailData.email) }}</el-descriptions-item>
                  <el-descriptions-item label="性别">{{ genderText(detailData.gender) }}</el-descriptions-item>
                  <el-descriptions-item label="生日">{{ formatDate(detailData.birthday) }}</el-descriptions-item>
                  <el-descriptions-item label="所在地区" :span="descCol">
                    {{ regionText(detailData) }}
                  </el-descriptions-item>
                  <el-descriptions-item label="个人简介" :span="descCol">
                    <span :class="{ 'muted-text': !detailData.bio }">{{ dash(detailData.bio) }}</span>
                  </el-descriptions-item>
                </el-descriptions>

                <p class="detail-section-title">联系人资料</p>
                <el-descriptions :column="descCol" border class="detail-desc" v-loading="merchantLoading">
                  <el-descriptions-item label="联系人">{{ dash(contactPerson) }}</el-descriptions-item>
                  <el-descriptions-item label="联系电话">{{ dash(contactPhone) }}</el-descriptions-item>
                  <el-descriptions-item label="联系邮箱">{{ dash(detailData.email) }}</el-descriptions-item>
                  <el-descriptions-item label="联系地址" :span="descCol">
                    {{ dash(contactAddress) }}
                  </el-descriptions-item>
                </el-descriptions>
                <p class="contact-tip">
                  优先展示入驻申请里填写的联系人资料；没有入驻申请时，回退到店主账号的名称、手机号与店铺地址。
                </p>

                <p class="detail-section-title">时间记录</p>
                <el-descriptions :column="descCol" border class="detail-desc">
                  <el-descriptions-item label="注册时间">
                    {{ formatTime(detailData.createdAt) }}
                  </el-descriptions-item>
                  <el-descriptions-item label="最近登录">
                    {{ formatTime(detailData.lastLoginAt) }}
                  </el-descriptions-item>
                  <el-descriptions-item label="资料更新" :span="descCol">
                    {{ formatTime(detailData.updatedAt) }}
                  </el-descriptions-item>
                </el-descriptions>
              </div>
            </el-tab-pane>

            <el-tab-pane label="店铺资料" name="shop">
              <div v-loading="merchantLoading" class="mch-pane">
                <p class="detail-section-title">店铺资料</p>
            <div v-if="mch" class="shop-card">
              <el-avatar :size="52" :src="mch.shop?.avatar" class="shop-avatar">
                {{ (mch.shop?.name || '店').charAt(0) }}
              </el-avatar>
              <div class="shop-main">
                <div class="shop-line">
                  <span class="shop-name">{{ mch.shop?.name || '—' }}</span>
                  <el-tag v-if="mch.isStaff" type="info" effect="plain" size="small">
                    员工账号
                  </el-tag>
                </div>
                <p class="shop-bio" :class="{ 'muted-text': !mch.shop?.bio }">
                  {{ mch.shop?.bio || '未填写店铺简介' }}
                </p>
                <div class="shop-sub">
                  <span>主营类目：{{ categoryText }}</span>
                  <span>店铺账号：{{ dash(mch.shop?.username) }}</span>
                  <span v-if="mch.isStaff && mch.owner">
                    所属店主：{{ mch.owner.name }}（ID {{ mch.owner.id }}）
                  </span>
                </div>
              </div>
            </div>

            <!-- 证照与经营：店主在商家端「店铺信息」页维护的证照 / 营业信息。
                 后台核验主体资质、核对身份用 —— 营业执照 / 信用代码属敏感证照，
                 只在管理端详情展示，买家端公开店铺接口不返回 -->
            <p class="detail-section-title">证照与经营</p>
            <template v-if="mch">
              <div class="license-wrap">
                <div class="license-line">
                  <span class="license-label">营业时间</span>
                  <span v-if="mch.shop?.openTime && mch.shop?.closeTime" class="license-val">
                    {{ mch.shop.openTime }} - {{ mch.shop.closeTime }}
                  </span>
                  <span v-else class="muted-text">未设置</span>
                </div>
                <div class="license-line">
                  <span class="license-label">门店类型</span>
                  <template v-if="mch.shop?.storeType">
                    <span class="license-val">{{ mch.shop.storeType }}</span>
                    <el-tag v-if="mch.shop?.isVerified" type="success" effect="light" size="small" class="license-tag">
                      官方认证
                    </el-tag>
                  </template>
                  <template v-else>
                    <span class="muted-text">—</span>
                    <el-tag v-if="mch.shop?.isVerified" type="success" effect="light" size="small" class="license-tag">
                      官方认证
                    </el-tag>
                  </template>
                </div>
                <div class="license-line">
                  <span class="license-label">统一社会信用代码</span>
                  <span class="license-val license-code">{{ dash(mch.shop?.creditCode) }}</span>
                </div>
                <div class="license-line license-line--stack">
                  <span class="license-label">营业执照</span>
                  <template v-if="mch.shop?.businessLicense">
                    <el-image
                      :src="resolveImage(mch.shop.businessLicense)"
                      fit="cover"
                      class="license-img"
                      :preview-src-list="[resolveImage(mch.shop.businessLicense)]"
                      preview-teleported
                    />
                  </template>
                  <span v-else class="muted-text">未上传</span>
                </div>
              </div>
            </template>

            <!-- 店铺位置：文字地址 + 高德地图。位置属于「店」不属于账号，
                 所以员工账号这里显示的也是所属店的位置（后端已按店铺主体取） -->
            <p class="detail-section-title">店铺位置</p>
            <ShopLocationMap
              v-if="mch"
              :location="mch.location"
              :shop-name="mch.shop?.name || ''"
            />

              </div>
            </el-tab-pane>

            <el-tab-pane label="经营数据" name="stats">
              <div v-loading="merchantLoading" class="mch-pane">
                <p class="detail-section-title">经营数据</p>
            <template v-if="mch">
              <div class="stat-grid">
                <div class="stat-card">
                  <span class="stat-label">商品</span>
                  <strong class="stat-value">{{ mch.stats.products.total }}</strong>
                  <span class="stat-sub">
                    在售 {{ mch.stats.products.on }} · 下架 {{ mch.stats.products.off }}
                  </span>
                </div>
                <div class="stat-card">
                  <span class="stat-label">订单</span>
                  <strong class="stat-value">{{ mch.stats.orders.total }}</strong>
                  <span class="stat-sub">成交 {{ money(mch.stats.orders.salesAmount) }}</span>
                </div>
                <div class="stat-card">
                  <span class="stat-label">售后</span>
                  <strong class="stat-value">{{ mch.stats.afterSales.total }}</strong>
                  <span class="stat-sub" :class="{ 'is-warn': mch.stats.afterSales.pending > 0 }">
                    {{ mch.stats.afterSales.pending > 0 ? `待处理 ${mch.stats.afterSales.pending}` : '无待处理' }}
                  </span>
                </div>
              </div>
              <div v-if="orderStatusList.length" class="status-chips">
                <span class="status-chips-label">订单状态</span>
                <span v-for="s in orderStatusList" :key="s.name" class="status-chip">
                  {{ s.name }}<em>{{ s.count }}</em>
                </span>
              </div>
              <p class="stat-note">
                成交额口径：已付款订单（待发货 / 待收货 / 已完成）的金额之和，不含待付款、已取消与已退款。
              </p>
            </template>

              </div>
            </el-tab-pane>

            <el-tab-pane label="员工与权限" name="staff">
              <div v-loading="merchantLoading" class="mch-pane">
                <p class="detail-section-title">员工账号</p>
            <template v-if="mch">
              <div v-if="mch.employees.total" class="staff-list">
                <div v-for="e in mch.employees.list" :key="e.id" class="staff-row">
                  <span class="staff-name">{{ e.nickname || e.username }}</span>
                  <span class="staff-account">{{ e.username }}</span>
                  <span class="staff-phone">{{ dash(e.phone) }}</span>
                  <el-tag :type="e.isActive ? 'success' : 'danger'" effect="plain" size="small">
                    {{ e.isActive ? '正常' : '已禁用' }}
                  </el-tag>
                  <span class="staff-work-nums">
                    商品 {{ e.productCount ?? 0 }} · 订单 {{ e.orderCount ?? 0 }} · 售后 {{ e.aftersaleCount ?? 0 }}
                  </span>
                  <el-button link type="primary" size="small" @click="openStaffWork(e)">经营明细</el-button>
                  <span class="staff-time">
                    加入于 {{ formatTime(e.createdAt) }} · 最近登录 {{ formatTime(e.lastLoginAt) }}
                  </span>
                </div>
              </div>
              <p v-else class="mch-empty">
                暂无员工账号。员工 = 注册商家时填写了本店「商家码」的账号（见下方）。
              </p>
            </template>

            <!-- 员工账号的功能权限：由店主在商家端分配，后台只做只读展示 -->
            <template v-if="isStaffDetail">
              <p class="detail-section-title">功能权限</p>
              <div class="perm-box">
                <p class="perm-summary">
                  <template v-if="staffPermissions === null">
                    尚未设置限制 —— 等同于全部权限（新员工的默认口径）。
                  </template>
                  <template v-else-if="grantedPermissions.length === 0">
                    全部权限已被店主收回，该店员登录后只剩工作台。
                  </template>
                  <template v-else>
                    已开放 {{ grantedPermissions.length }} / {{ STAFF_PERMISSIONS.length }} 项。
                  </template>
                </p>
                <div class="perm-row">
                  <span class="perm-label">已开放</span>
                  <div class="perm-tags">
                    <el-tag v-for="key in grantedPermissions" :key="key" effect="light" size="small">
                      {{ permissionLabel(key) }}
                    </el-tag>
                    <span v-if="!grantedPermissions.length" class="muted-text">无</span>
                  </div>
                </div>
                <div v-if="staffPermissions !== null" class="perm-row">
                  <span class="perm-label">未开放</span>
                  <div class="perm-tags">
                    <el-tag
                      v-for="key in revokedPermissions"
                      :key="key"
                      type="info"
                      effect="plain"
                      size="small"
                    >
                      {{ permissionLabel(key) }}
                    </el-tag>
                    <span v-if="!revokedPermissions.length" class="muted-text">无（已全部开放）</span>
                  </div>
                </div>
                <p class="perm-tip">权限由店主在商家端「店员管理」页分配，后台这里看得到、改不了。</p>
              </div>
            </template>

              </div>
            </el-tab-pane>

            <el-tab-pane label="商家码与入驻" name="codes">
              <div v-loading="merchantLoading" class="mch-pane">
                <p class="detail-section-title">商家码与注册码</p>
            <template v-if="mch">
              <div class="mch-code-box">
                <div class="mch-code-line">
                  <span class="mch-code-label">本店商家码</span>
                  <template v-if="mch.merchantCode">
                    <code
                      class="mch-code"
                      title="点击复制"
                      @click="copyMerchantCode(mch.merchantCode)"
                    >{{ mch.merchantCode }}</code>
                  </template>
                  <template v-else>
                    <span class="muted-text">未生成</span>
                    <el-button
                      type="primary"
                      link
                      :icon="Plus"
                      :loading="detailCodeLoading"
                      @click="handleGenerateCodeInDetail"
                    >生成</el-button>
                  </template>
                </div>
                <p class="mch-code-tip">
                  <template v-if="mch.isStaff">
                    员工账号没有自己的商家码，上面这张属于所属店主「{{ mch.owner?.name || '—' }}」。
                  </template>
                  <template v-else>
                    注册商家时选填此码即可加入本店、成为可管理本店商品的员工账号；码生成后不可更改，一个店只有一个码。
                  </template>
                </p>
                <!-- 全局「商家注册码」：原先挂在列表工具栏的按钮已取消，改到这里与商家码并排展示 -->
                <div class="mch-code-line mch-code-sub">
                  <span class="mch-code-label">商家注册码</span>
                  <template v-if="registerCode">
                    <code
                      class="mch-code"
                      title="点击复制"
                      @click="copyMerchantCode(registerCode)"
                    >{{ registerCode }}</code>
                  </template>
                  <span v-else class="muted-text">
                    {{ registerCodeLoading ? '加载中…' : '暂未获取，请确认服务端已配置注册码' }}
                  </span>
                </div>
                <p class="mch-code-tip">
                  全站通用的注册门槛码，商家端注册时必填 —— 与上面的商家码不是一个东西：
                  注册码决定「能不能注册成商家」，商家码决定「注册后归属于哪家店」。
                </p>
              </div>
            </template>

            <p class="detail-section-title">入驻来源</p>
            <template v-if="mch">
              <div v-if="mch.application" class="apply-box">
                <div class="apply-head">
                  <span class="apply-no">{{ mch.application.applicationNo }}</span>
                  <el-tag :type="appStatusTag(mch.application.status)" effect="light" size="small">
                    {{ appStatusText(mch.application.status) }}
                  </el-tag>
                  <el-button
                    class="apply-link"
                    type="primary"
                    link
                    :icon="View"
                    @click="goApplicationPage"
                  >打开入驻申请页</el-button>
                </div>
                <div class="apply-grid">
                  <span class="apply-label">申报店铺名</span>
                  <span>{{ dash(mch.application.shopName) }}</span>
                  <span class="apply-label">主营类目</span>
                  <span>{{ dash(mch.application.category) }}</span>
                  <span class="apply-label">信用代码</span>
                  <span class="mono-text">{{ dash(mch.application.creditCode) }}</span>
                  <span class="apply-label">店铺地址</span>
                  <span>{{ dash(mch.application.shopAddress) }}</span>
                  <span class="apply-label">营业执照</span>
                  <span>
                    <el-image
                      v-if="mch.application.businessLicense"
                      :src="mch.application.businessLicense"
                      :preview-src-list="[mch.application.businessLicense]"
                      fit="cover"
                      class="apply-license"
                      preview-teleported
                    />
                    <span v-else class="muted-text">—</span>
                  </span>
                  <span class="apply-label">身份证照片</span>
                  <span>
                    <el-image
                      v-if="mch.application.idCardImage"
                      :src="resolveImage(mch.application.idCardImage)"
                      :preview-src-list="[resolveImage(mch.application.idCardImage)]"
                      fit="cover"
                      class="apply-license"
                      preview-teleported
                    />
                    <span v-else class="muted-text">—</span>
                  </span>
                  <span class="apply-label">人脸照片</span>
                  <span>
                    <el-image
                      v-if="mch.application.faceImage"
                      :src="resolveImage(mch.application.faceImage)"
                      :preview-src-list="[resolveImage(mch.application.faceImage)]"
                      fit="cover"
                      class="apply-license"
                      preview-teleported
                    />
                    <span v-else class="muted-text">—</span>
                  </span>
                  <span class="apply-label">联系人</span>
                  <span>{{ dash(mch.application.contactName) }} · {{ dash(mch.application.phone) }}</span>
                  <span class="apply-label">专属注册码</span>
                  <span>
                    <template v-if="mch.application.grantedCode">
                      <code
                        class="mch-code"
                        title="点击复制"
                        @click="copyMerchantCode(mch.application.grantedCode)"
                      >{{ mch.application.grantedCode }}</code>
                      <span class="apply-state">
                        {{ mch.application.codeUsedAt ? '已使用' : '未使用' }}
                      </span>
                    </template>
                    <span v-else class="muted-text">—</span>
                  </span>
                  <span class="apply-label">提交时间</span>
                  <span>{{ formatTime(mch.application.createdAt) }}</span>
                  <span class="apply-label">审核时间</span>
                  <span>{{ formatTime(mch.application.reviewedAt) }}</span>
                  <template v-if="mch.application.reviewRemark">
                    <span class="apply-label">审核备注</span>
                    <span class="apply-remark">{{ mch.application.reviewRemark }}</span>
                  </template>
                </div>
              </div>
              <p v-else class="mch-empty">
                无入驻申请记录 —— 这家店是通过商家端「商家注册码」直接注册开通的。
              </p>
            </template>
              </div>
            </el-tab-pane>
          </el-tabs>
        </template>
        <template v-else>
        <!-- 普通用户 / 管理员：资料仍按原顺序平铺（只有商家详情用 tab 分组） -->
        <p class="detail-section-title">账号信息</p>
        <el-descriptions :column="descCol" border class="detail-desc">
          <el-descriptions-item label="用户名">{{ dash(detailData.username) }}</el-descriptions-item>
          <!-- 与编辑表单同口径：商家这一格叫「店铺名」，店员是自己的「名称」 -->
          <el-descriptions-item :label="detailNameLabel">
            {{ dash(detailData.nickname) }}
          </el-descriptions-item>
          <el-descriptions-item label="角色">
            <el-tag
              :type="
                detailData.role === 'merchant'
                  ? shopRoleTagType(detailData)
                  : userRoleTagType(detailData.role)
              "
              effect="light"
              size="small"
            >
              {{ detailRoleText }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="注册方式">
            <el-tag :type="registerMethodTag(detailData.registerMethod)" effect="plain" size="small">
              {{ registerMethodText(detailData.registerMethod) }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="账号状态">
            <el-tag
              :type="detailData.isActive ? 'success' : 'danger'"
              effect="plain"
              size="small"
            >
              {{ detailStatusText }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="积分">{{ dash(detailData.points) }}</el-descriptions-item>
          <!-- 商家账号的 merchantId 指向的是**所属店铺的店主**；只显示一个编号
               看不出是谁，所以补上店铺名，编号降级成括号里的次要信息 -->
          <el-descriptions-item :label="detailData.role === 'merchant' ? '所属店铺' : '所属商家'">
            <span v-if="detailData.merchantId">
              {{ detailOwnerName }}
              <span class="muted-text">（ID {{ detailData.merchantId }}）</span>
            </span>
            <span v-else class="muted-text">—</span>
          </el-descriptions-item>
        </el-descriptions>

        <p class="detail-section-title">联系方式与资料</p>
        <el-descriptions :column="descCol" border class="detail-desc">
          <el-descriptions-item label="手机号">{{ dash(detailData.phone) }}</el-descriptions-item>
          <el-descriptions-item label="邮箱">{{ dash(detailData.email) }}</el-descriptions-item>
          <el-descriptions-item label="性别">{{ genderText(detailData.gender) }}</el-descriptions-item>
          <el-descriptions-item label="生日">{{ formatDate(detailData.birthday) }}</el-descriptions-item>
          <el-descriptions-item label="所在地区" :span="descCol">
            {{ regionText(detailData) }}
          </el-descriptions-item>
          <el-descriptions-item label="个人简介" :span="descCol">
            <span :class="{ 'muted-text': !detailData.bio }">{{ dash(detailData.bio) }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- 收货地址：仅普通用户 / 管理员展示；内容脱敏，管理端只做核验 -->
        <template v-if="detailData.role !== 'merchant'">
          <p class="detail-section-title">收货地址（脱敏）</p>
          <el-table
            v-loading="addressesLoading"
            :data="userAddresses"
            size="small"
            border
            class="address-table"
            empty-text="该用户暂无收货地址"
          >
            <el-table-column label="收件人" width="100">
              <template #default="{ row }">{{ maskName(row.name) }}</template>
            </el-table-column>
            <el-table-column label="手机号" width="130">
              <template #default="{ row }">{{ maskPhone(row.phone) }}</template>
            </el-table-column>
            <el-table-column label="所在地区" width="230">
              <template #default="{ row }">{{ addressRegion(row) }}</template>
            </el-table-column>
            <el-table-column label="详细地址（脱敏）" min-width="200">
              <template #default="{ row }">{{ maskDetailAddress(row.detail) }}</template>
            </el-table-column>
            <el-table-column label="默认" width="70" align="center">
              <template #default="{ row }">
                <el-tag v-if="row.isDefault" type="primary" size="small" effect="plain">默认</el-tag>
                <span v-else class="muted-text">—</span>
              </template>
            </el-table-column>
          </el-table>
          <p class="address-tip">姓名、手机号与详细地址已脱敏，省市区保留用于核对。</p>
        </template>

        <p class="detail-section-title">时间记录</p>
        <el-descriptions :column="descCol" border class="detail-desc">
          <el-descriptions-item label="注册时间">
            {{ formatTime(detailData.createdAt) }}
          </el-descriptions-item>
          <el-descriptions-item label="最近登录">
            {{ formatTime(detailData.lastLoginAt) }}
          </el-descriptions-item>
          <el-descriptions-item label="资料更新" :span="descCol">
            {{ formatTime(detailData.updatedAt) }}
          </el-descriptions-item>
        </el-descriptions>
        </template>

      </div>

      <template #footer>
        <el-button class="dialog-btn" @click="closePanel">返回列表</el-button>
        <el-button class="dialog-btn" type="primary" :icon="Edit" @click="handleEditFromDetail">
          {{ isMerchantDetail ? '编辑该商家' : '编辑该用户' }}
        </el-button>
      </template>
    </SubPage>

    <!-- 用户重置码（整页；「商家注册码」已挪进商家详情里） -->
    <SubPage
      v-if="panel === 'code'"
      :title="CODE_META.title"
      :subtitle="CODE_META.subtitle"
      :loading="codeLoading"
      @back="closePanel"
    >
      <div class="code-body">
        <!-- 已生成：展示这串一次性码 -->
        <template v-if="codeEnabled">
          <div class="code-box">
            <span class="code-text">{{ codeValue }}</span>
          </div>
          <p class="code-tip">{{ codeTip }}</p>
          <el-button
            link
            type="primary"
            class="code-again"
            @click="handleResetPicker"
          >换一个用户</el-button>
        </template>
        <!-- 还没生成：先选人（生成失败的原因由下面那个 el-empty 给出） -->
        <template v-else-if="!codeLoading">
          <div class="code-picker">
            <el-select
              v-model="targetUserId"
              class="code-picker-select"
              filterable
              remote
              clearable
              reserve-keyword
              :remote-method="fetchUserOptions"
              :loading="userSearching"
              placeholder="搜索用户名 / 邮箱 / 手机号"
              no-data-text="没有匹配的普通用户"
              @change="handlePickUser"
            >
              <el-option
                v-for="u in userOptions"
                :key="u.id"
                :label="userOptionLabel(u)"
                :value="u.id"
              />
            </el-select>
            <el-button
              type="primary"
              class="code-picker-btn"
              :disabled="!selectedUser"
              @click="handleGenerateForSelected"
            >生成重置码</el-button>
          </div>
          <p class="code-hint">生成后，该用户之前的验证码会立即失效。</p>
          <p v-if="codeMessage" class="code-error">{{ codeMessage }}</p>
        </template>
        <el-empty
          v-else
          :description="codeMessage"
          :image-size="72"
        />
      </div>
      <template #footer>
        <el-button class="dialog-btn" @click="closePanel">关闭</el-button>
        <el-button
          class="dialog-btn"
          type="primary"
          :disabled="!codeEnabled"
          @click="handleCopyCode"
        >{{ CODE_META.copyLabel }}</el-button>
      </template>
    </SubPage>

    <!-- 封禁（整页；仅管理员，理由必填） -->
    <SubPage
      v-if="panel === 'ban'"
      title="封禁商家"
      subtitle="封禁后该账号无法登录商家端，其在架商品会被一并下架（解封时自动恢复）"
      @back="closePanel"
    >
      <div class="ban-body">
        <div class="ban-target">
          <span class="ban-target-name">{{ banTarget.username }}</span>
          <span class="ban-target-id">ID：{{ dash(banTarget.id) }}</span>
        </div>
        <!-- 影响面：封禁是个连带动作，先把「会下架几件」摆出来再让人按确认 -->
        <div class="ban-impact">
          <span class="ban-impact-label">在架商品</span>
          <span v-if="banCountLoading" class="ban-impact-value is-muted">查询中…</span>
          <span v-else-if="banOnShelf === null" class="ban-impact-value is-muted">
            无法获取，封禁仍会自动下架其在架商品
          </span>
          <span v-else-if="banOnShelf > 0" class="ban-impact-value is-strong">
            {{ banOnShelf }} 件，封禁后自动下架、解封后自动恢复
          </span>
          <span v-else class="ban-impact-value is-muted">暂无在架商品</span>
        </div>
        <el-form ref="banFormRef" :model="banForm" :rules="banRules" label-position="top">
          <el-form-item label="封禁理由（必填）" prop="reason">
            <div class="ban-presets">
              <span class="ban-presets-label">常用条件（可多选，选完仍可编辑）</span>
              <div class="ban-preset-list">
                <button
                  v-for="item in BAN_PRESET_REASONS"
                  :key="item"
                  type="button"
                  class="ban-preset"
                  :class="{ 'is-on': isBanPresetOn(item) }"
                  @click="toggleBanReason(item)"
                >{{ item }}</button>
              </div>
            </div>
            <el-input
              v-model="banForm.reason"
              type="textarea"
              :rows="4"
              maxlength="200"
              show-word-limit
              placeholder="可从上方点选条件，也可以直接写：例如多次出售与描述不符的商品，且未按期处理买家投诉"
            />
          </el-form-item>
        </el-form>
        <p class="ban-tip">
          理由会存进该商家的账号资料，之后翻开详情就能看到「为什么被封、什么时候、谁操作的」。
          同时该商家所有在架商品会被自动下架；解封时这批商品会自动恢复上架
          （商家自己下架的、以及库存为 0 的商品不受影响）。
        </p>
      </div>

      <template #footer>
        <el-button class="dialog-btn" @click="closePanel">取消</el-button>
        <el-button
          class="dialog-btn"
          type="danger"
          :loading="banSubmitting"
          @click="confirmBan"
        >确认封禁</el-button>
      </template>
    </SubPage>

    <!-- 店员经营明细：管理员在商家详情「员工与权限」里点开，内容与商家端店员详情同源 -->
    <el-dialog
      v-model="staffWorkVisible"
      :title="`经营明细 · ${staffWorkRow?.nickname || staffWorkRow?.username || ''}`"
      width="780px"
      destroy-on-close
    >
      <div v-loading="staffWorkLoading" class="staff-work-body">
        <p class="detail-section-title">
          上架商品（共 {{ staffWorkRow?.productCount ?? 0 }} 件，展示最近 6 件）
        </p>
        <el-table
          :data="staffWork.products"
          size="small"
          border
          empty-text="该店员还没有上架商品"
        >
          <el-table-column label="商品" min-width="220" show-overflow-tooltip>
            <template #default="{ row }">
              <div class="sw-product">
                <el-image
                  v-if="row.image"
                  :src="resolveImage(row.image)"
                  fit="cover"
                  class="sw-thumb"
                />
                <span>{{ row.name }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="价格" width="100">
            <template #default="{ row }">{{ money(row.price) }}</template>
          </el-table-column>
          <el-table-column label="库存" width="80" align="center" prop="stock" />
          <el-table-column label="状态" width="80" align="center">
            <template #default="{ row }">
              <el-tag :type="row.status === 'on' ? 'success' : 'info'" size="small" effect="light">
                {{ productStatusText(row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="创建时间" width="150">
            <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
          </el-table-column>
        </el-table>

        <p class="detail-section-title">
          处理订单（共 {{ staffWorkRow?.orderCount ?? 0 }} 单，展示最近 6 单）
        </p>
        <el-table
          :data="staffWork.orders"
          size="small"
          border
          empty-text="该店员还没有处理过订单"
        >
          <el-table-column label="订单号" width="170" prop="orderNo" show-overflow-tooltip />
          <el-table-column label="商品" min-width="150" prop="productName" show-overflow-tooltip />
          <el-table-column label="金额" width="100">
            <template #default="{ row }">{{ money(row.totalAmount) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="90" align="center">
            <template #default="{ row }">
              <el-tag size="small" effect="light">{{ dash(row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="处理时间" width="150">
            <template #default="{ row }">{{ formatTime(row.updatedAt || row.createdAt) }}</template>
          </el-table-column>
        </el-table>

        <p class="detail-section-title">
          售后处理（共 {{ staffWorkRow?.aftersaleCount ?? 0 }} 条，展示最近 6 条）
        </p>
        <el-table
          :data="staffWork.aftersales"
          size="small"
          border
          empty-text="该店员还没有处理过售后"
        >
          <el-table-column label="售后单号" width="160" prop="afterSaleNo" show-overflow-tooltip />
          <el-table-column label="商品" min-width="130" prop="productName" show-overflow-tooltip />
          <el-table-column label="类型" width="95" align="center">
            <template #default="{ row }">{{ aftersaleTypeText(row.type) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="85" align="center">
            <template #default="{ row }">
              <el-tag :type="aftersaleStatusTag(row.status)" size="small" effect="light">
                {{ aftersaleStatusText(row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="申请理由" min-width="140" prop="reason" show-overflow-tooltip />
          <el-table-column label="处理时间" width="150">
            <template #default="{ row }">{{ formatTime(row.processedAt || row.createdAt) }}</template>
          </el-table-column>
        </el-table>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供，这里不再重复设置 */
.users-page {
  box-sizing: border-box;
}

/* 搜索栏 */
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #fff;
  border-radius: 12px;
  padding: 18px 20px;
  margin-bottom: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.search-group {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* 当前列表的角色标识（普通用户 / 商家 / 管理员） */
.role-chip {
  flex-shrink: 0;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.search-input {
  width: 260px;
}

/* 状态查询下拉（仅商家列表渲染）。flex-shrink: 0：搜索栏是 flex，
   不写的话窄屏会被输入框挤窄到只剩图标 */
.status-select {
  flex-shrink: 0;
  width: 130px;
}

/* 表格容器 */
.table-wrapper {
  background: #fff;
  border-radius: 12px;
  padding: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
  transition: all 0.3s ease;
}

.table-wrapper:hover {
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1);
}

/* 表格美化 */
:deep(.el-table) {
  border-radius: 8px;
  overflow: hidden;
}

:deep(.el-table th) {
  background: #fafafa;
  color: #606266;
  font-weight: 600;
}

:deep(.el-table .cell) {
  line-height: 1.6;
}

/* 分页 */
.pagination-wrapper {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

/* ===== 表单 / 详情内容 ===== */
.user-form {
  /* 整页后输入框会一路拉到卡片右边，超宽屏下输入框长得没法读，收个宽度 */
  max-width: 760px;
  padding-right: 4px;
}

/* 分组标题 */
.section-title {
  margin: 4px 0 16px;
  padding-left: 10px;
  font-size: var(--app-fs-sm);
  font-weight: 600;
  color: #409eff;
  border-left: 3px solid #409eff;
  line-height: 1.2;
}

.section-title:not(:first-child) {
  margin-top: 24px;
  padding-top: 18px;
  border-top: 1px dashed #ebeef5;
}

.user-form :deep(.el-input),
.user-form :deep(.el-select) {
  width: 100%;
}

/* 输入框圆角与底色 */
.user-form :deep(.el-input__wrapper),
.user-form :deep(.el-select__wrapper) {
  border-radius: 9px;
  background: #f7f9fc;
  box-shadow: 0 0 0 1px #e6ebf2 inset;
  padding: 1px 12px;
  transition: box-shadow 0.22s ease, background 0.22s ease;
}

.user-form :deep(.el-input__wrapper:hover),
.user-form :deep(.el-select__wrapper:hover) {
  background: #fff;
  box-shadow: 0 0 0 1px #a9cdf7 inset;
}

.user-form :deep(.el-input__wrapper.is-focus),
.user-form :deep(.el-select__wrapper.is-focused) {
  background: #fff;
  box-shadow: 0 0 0 2px rgba(64, 158, 255, 0.22) inset;
}

/* 禁用态更淡 */
.user-form :deep(.el-input.is-disabled .el-input__wrapper) {
  background: #f2f3f5;
  box-shadow: 0 0 0 1px #e9eaec inset;
}

/* 表单项间距 */
.user-form :deep(.el-form-item) {
  margin-bottom: 20px;
}

.user-form :deep(.el-form-item__label) {
  color: #4b5563;
  font-weight: 500;
}

/* 编辑态「重置密码」：按钮 + 一句说明，说明要能在窄屏下自然换行、不顶破弹窗 */
.pwd-reset-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex-wrap: wrap;
}

/* 所在地区：省 / 市 / 区 三个输入框一行，窄屏自动换行 */
.region-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  flex-wrap: wrap;
}

.region-row :deep(.el-input) {
  flex: 1 1 120px;
  min-width: 0;
}

.pwd-reset-btn {
  flex: none;
}

.pwd-reset-tip {
  min-width: 0;
  font-size: var(--app-fs-xs);
  color: #9aa3af;
  line-height: 1.5;
}

/* 底部按钮 */
.dialog-btn {
  min-width: 96px;
  height: 38px;
  border-radius: 9px;
  font-size: var(--app-fs-base);
}

/* 工具栏右侧按钮组 */
.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* ===== 用户详情 ===== */
.detail-body {
  padding-right: 4px;
}

.detail-body .detail-section-title:first-child {
  margin-top: 0;
}

/* 分区标题（与订单详情同款：蓝色竖条） */
.detail-section-title {
  margin: 20px 0 12px;
  padding-left: 10px;
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: #303133;
  border-left: 3px solid #409eff;
  line-height: 1.3;
}

/* 概览卡：头像 + 昵称 + 状态 */
.user-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 12px;
  background: #f7f9fd;
  border: 1px solid #e8eefb;
}

.user-avatar {
  flex-shrink: 0;
  background: linear-gradient(135deg, #409eff, #2563eb);
  color: #fff;
  font-weight: 600;
  font-size: var(--app-fs-lg);
}

.user-card-main {
  flex: 1;
  min-width: 0;
}

.user-card-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.user-card-name {
  font-size: var(--app-fs-lg);
  font-weight: 600;
  color: #1f2937;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.user-card-sub {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 4px;
  color: #8a94a6;
  font-size: var(--app-fs-xs);
  font-variant-numeric: tabular-nums;
}

/* 描述表用固定布局 + 标签列定宽，两列才会均分。
   默认的 auto 布局会按内容分配，实测出现过「第 2 列只剩 113px」，
   把 11 位手机号从中间切断（1588828366 / 5）。 */
.detail-desc :deep(.el-descriptions__body .el-descriptions__table) {
  table-layout: fixed;
}

.detail-desc :deep(.el-descriptions__label) {
  width: 88px;
  color: #6b7280;
  font-weight: 500;
  background: #fafbfd;
  /* 标签本身很短，别被挤成竖排（「账号状态」→「账号/状态」） */
  white-space: nowrap;
}

.detail-desc :deep(.el-descriptions__content) {
  color: #303133;
  word-break: break-all;
}

.detail-desc :deep(.el-descriptions__body) {
  background: #fff;
}

.muted-text {
  color: #a8abb2;
}

/* 收货地址（详情页只读）：表格与脱敏说明 */
.address-table {
  width: 100%;
}

.address-table :deep(.el-table__empty-block) {
  min-height: 88px;
}

.address-tip {
  margin: 8px 0 0;
  font-size: var(--app-fs-xs, 12px);
  color: #8a94a6;
}

/* 商家详情「联系人资料」的数据来源说明 */
.contact-tip {
  margin: 8px 0 0;
  font-size: var(--app-fs-xs, 12px);
  color: #8a94a6;
}

/* 码值本体（列表里的商家码列已取消，现在只在详情弹窗里出现） */
.mch-code {
  padding: 2px 8px;
  border-radius: 6px;
  background: #f0f6ff;
  color: #2563eb;
  font-family: 'SFMono-Regular', Consolas, Menlo, monospace;
  font-size: var(--app-fs-xs, 12px);
  letter-spacing: 1px;
  cursor: pointer;
  transition: background 0.2s ease;
}

.mch-code:hover {
  background: #e0edff;
}

/* 窄屏：描述表已由 descCol 收成一列（column 是渲染结构，CSS 改不动），
   这里只需要收紧概览卡的间距 */
@media (max-width: 768px) {
  .user-card-sub {
    gap: 8px;
  }
}

/* ===== 用户重置码弹窗 ===== */
.code-body {
  min-height: 96px;
  /* 整页后选择框会拉到 1100px 宽，像根横条；收窄并居中，成组更像「一件事」 */
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.code-box {
  width: 100%;
  padding: 20px 16px;
  text-align: center;
  border-radius: 12px;
  background: linear-gradient(135deg, #f4f8ff, #f7f2ff);
  border: 1px dashed #c6dcff;
  box-sizing: border-box;
}

.code-text {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: var(--app-fs-display);
  font-weight: 700;
  letter-spacing: 3px;
  color: #2563eb;
  word-break: break-all;
}

.code-tip {
  margin: 14px 0 0;
  font-size: var(--app-fs-xs);
  color: #909399;
  text-align: center;
  line-height: 1.6;
}

/* 用户重置码：选人一行（下拉 + 生成按钮） */
.code-picker {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.code-picker-select {
  flex: 1;
  min-width: 0;
}

.code-picker-btn {
  flex-shrink: 0;
  border-radius: 9px;
}

.code-hint {
  width: 100%;
  margin: 10px 0 0;
  font-size: var(--app-fs-xs);
  color: #9aa3af;
  line-height: 1.5;
}

.code-error {
  width: 100%;
  margin: 8px 0 0;
  font-size: var(--app-fs-xs);
  color: #f56c6c;
  line-height: 1.5;
}

.code-again {
  margin-top: 4px;
}

/* 窄屏：工具栏竖排、选人区换行，避免三个按钮把搜索栏挤爆 */
@media (max-width: 768px) {
  .toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }

  .search-group {
    flex-wrap: wrap;
  }

  .search-input {
    width: 100%;
  }

  .toolbar-actions {
    flex-wrap: wrap;
  }

  .code-picker {
    flex-wrap: wrap;
  }

  .code-picker-select,
  .code-picker-btn {
    flex: 1 1 100%;
    width: 100%;
  }
}

/* ===== 封禁页 / 详情里的封禁记录 ===== */
.ban-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 640px;
}

/* 再报一次「这次封的是谁」：从表格点进来容易看串行 */
.ban-target {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #fdf3f3;
  border: 1px solid #fbdede;
}

.ban-target-name {
  font-weight: 600;
  color: #303133;
}

.ban-target-id {
  font-size: var(--app-fs-xs);
  color: #9aa3af;
}

/* 影响面一行：和「封的是谁」用同一套卡片语言，但底部不留空说明它连着下面的表单 */
.ban-impact {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-top: -4px;
  padding: 0 4px;
  font-size: var(--app-fs-xs);
}

.ban-impact-label {
  color: #9aa3af;
}

.ban-impact-value {
  color: #606266;
}

/* 有商品会被下架：用警示色，这是本次封禁最需要被看见的连带后果 */
.ban-impact-value.is-strong {
  color: #e6a23c;
  font-weight: 600;
}

.ban-impact-value.is-muted {
  color: #9aa3af;
}

.ban-tip {
  margin: 0;
  font-size: var(--app-fs-xs);
  color: #909399;
  line-height: 1.6;
}

/* 常用封禁条件：放在理由输入框上方，先给现成的、再让人补充 */
.ban-presets {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 10px;
}

.ban-presets-label {
  font-size: var(--app-fs-xs);
  color: #909399;
  line-height: 1.4;
}

.ban-preset-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  /* 网格/弹性子项默认 min-width:auto，不写 0 时窄屏会被这排按钮顶宽 */
  min-width: 0;
}

.ban-preset {
  padding: 4px 10px;
  border: 1px solid #e4e7ed;
  border-radius: 999px;
  background: #fff;
  color: #606266;
  font-size: var(--app-fs-xs);
  line-height: 1.5;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s, background-color 0.15s;
}

.ban-preset:hover {
  color: #f56c6c;
  border-color: #fbc4c4;
  background: #fef6f6;
}

/* 选中态用封禁的红，跟「确认封禁」按钮一个语系，一眼看出这些是要写进理由里的 */
.ban-preset.is-on {
  color: #f56c6c;
  border-color: #f56c6c;
  background: #fef0f0;
  font-weight: 600;
}

/* 详情里的封禁记录（只有被封的账号才会渲染这一段） */
.ban-box {
  padding: 14px 16px;
  border-radius: 10px;
  background: #fdf5f5;
  border: 1px solid #fadcdc;
}

.ban-row {
  display: flex;
  gap: 12px;
  color: #303133;
  line-height: 1.7;
}

.ban-row + .ban-row {
  margin-top: 6px;
}

.ban-label {
  flex-shrink: 0;
  width: 64px;
  color: #909399;
}

.ban-desc {
  flex: 1;
  min-width: 0;
  word-break: break-word;
}

/* ===== 商家详情专属区块（店铺资料 / 经营数据 / 员工 / 商家码与入驻来源）===== */
/* 账号资料与店铺经营信息分 tab 展示，长页面不用一滚到底 */
.mch-tabs {
  margin-top: 18px;
}

.mch-tabs :deep(.el-tabs__header) {
  margin-bottom: 4px;
}

.mch-tabs :deep(.el-tabs__item) {
  font-size: var(--app-fs-md);
}

/* 网格与弹性子项默认 min-width:auto，不写 0 时窄屏会被内容顶宽 */
.mch-pane {
  min-width: 0;
}

/* tab 内第一块分区标题不再叠加标题的 20px 上外边距 */
.mch-pane > .detail-section-title:first-child {
  margin-top: 0;
}

/* 店铺资料卡：头像 + 店名 + 简介 + 类目，与上面的「用户概览卡」同一套语言但换绿色系，
   一眼能分出「这是店铺资料」而不是账号资料 */
.shop-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 12px;
  background: #f4fbf8;
  border: 1px solid #dff3ea;
}

.shop-avatar {
  flex-shrink: 0;
  background: linear-gradient(135deg, #34d399, #10b981);
  color: #fff;
  font-weight: 600;
  font-size: var(--app-fs-lg);
}

.shop-main {
  flex: 1;
  min-width: 0;
}

.shop-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.shop-name {
  font-size: var(--app-fs-lg);
  font-weight: 600;
  color: #1f2937;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.shop-bio {
  margin: 6px 0 0;
  font-size: var(--app-fs-xs);
  color: #6b7280;
  line-height: 1.5;
  word-break: break-word;
}

.shop-sub {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 6px;
  color: #8a94a6;
  font-size: var(--app-fs-xs);
}

/* 证照与经营：标签 + 值的对列，营业执照单独成组展示图片 */
.license-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 12px;
  background: #f7f8fb;
  border: 1px solid #eceef5;
}

.license-line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  min-width: 0;
  font-size: var(--app-fs-sm);
}

.license-line--stack {
  align-items: flex-start;
}

.license-label {
  flex: none;
  min-width: 106px;
  color: #8a94a6;
}

.license-val {
  color: #374151;
  word-break: break-word;
}

.license-code {
  font-family: var(--app-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  letter-spacing: 0.4px;
}

.license-tag {
  margin-left: 2px;
}

.license-img {
  width: 150px;
  height: 96px;
  border-radius: 10px;
  border: 1px solid var(--app-border, #e5e7eb);
  box-shadow: 0 4px 14px -8px rgba(15, 41, 77, 0.22);
  cursor: zoom-in;
}

/* 经营数据：三张统计卡 */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: #fafbfd;
  border: 1px solid #eef1f6;
}

.stat-label {
  font-size: var(--app-fs-xs);
  color: #909399;
}

.stat-value {
  font-size: var(--app-fs-xl);
  font-weight: 700;
  color: #2563eb;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.stat-sub {
  font-size: var(--app-fs-xs);
  color: #8a94a6;
  word-break: break-word;
}

/* 有待处理售后：唯一的「要有人管」的数字，给警示色 */
.stat-sub.is-warn {
  color: #e6a23c;
  font-weight: 600;
}

/* 订单状态分布 */
.status-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  min-width: 0;
}

.status-chips-label {
  font-size: var(--app-fs-xs);
  color: #909399;
}

.status-chip {
  padding: 2px 10px;
  border-radius: 999px;
  background: #f2f5fa;
  border: 1px solid #e6ebf2;
  color: #606266;
  font-size: var(--app-fs-xs);
  white-space: nowrap;
}

.status-chip em {
  margin-left: 6px;
  font-style: normal;
  font-weight: 600;
  color: #303133;
  font-variant-numeric: tabular-nums;
}

.stat-note {
  margin: 10px 0 0;
  font-size: var(--app-fs-xs);
  color: #9aa3af;
  line-height: 1.6;
}

/* 员工列表 */
.staff-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.staff-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #fafbfd;
  border: 1px solid #eef1f6;
}

.staff-name {
  font-weight: 600;
  color: #303133;
}

.staff-account,
.staff-phone,
.staff-time,
.staff-work-nums {
  font-size: var(--app-fs-xs);
  color: #8a94a6;
  font-variant-numeric: tabular-nums;
}

/* 员工行上的业务量：用浅色底把三个数字和账号信息分开，扫一眼就能对上 */
.staff-work-nums {
  padding: 2px 8px;
  border-radius: 999px;
  background: #f2f5fa;
  color: #5b6472;
}

/* 店员经营明细弹窗 */
.staff-work-body .detail-section-title {
  margin: 18px 0 8px;
}

.staff-work-body .detail-section-title:first-child {
  margin-top: 0;
}

.sw-product {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sw-thumb {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  flex-shrink: 0;
}

.sw-product span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 时间靠右推到底，让「谁 / 账号 / 手机 / 状态」这一组保持左侧对齐 */
.staff-time {
  margin-left: auto;
}

/* ===== 店员功能权限（详情里的只读展示）===== */
.perm-box {
  padding: 12px 14px;
  border-radius: 12px;
  background: #fafbfd;
  border: 1px solid #eef1f6;
}

.perm-summary {
  margin: 0 0 10px;
  font-size: var(--app-fs-sm);
  font-weight: 600;
  color: #303133;
}

.perm-row {
  display: flex;
  gap: 12px;
  padding: 4px 0;
}

/* 固定标签列：与详情里 el-descriptions 的 88px 竖线不对齐也不打紧，
   这里的内容是自成一格的短标签，宽度跟着文字走即可 */
.perm-label {
  flex-shrink: 0;
  width: 52px;
  color: #909399;
  font-size: var(--app-fs-xs);
  line-height: 22px;
}

.perm-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  /* 弹性子项默认 min-width:auto，不写 0 时窄屏会被这排标签顶宽 */
  min-width: 0;
}

.perm-tip {
  margin: 10px 0 0;
  font-size: var(--app-fs-xs);
  color: #9aa3af;
  line-height: 1.6;
}

/* 空态提示：比 el-empty 轻，与这里的小字排版一致 */
.mch-empty {
  margin: 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: #fafbfd;
  border: 1px dashed #e6ebf2;
  color: #9aa3af;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

/* 商家码块 */
.mch-code-box {
  padding: 12px 14px;
  border-radius: 12px;
  background: #f7f9fd;
  border: 1px solid #e8eefb;
}

.mch-code-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

/* 第二行（商家注册码）：加一条虚线分隔，两个码各自成组，
   不会看成「同一个码的两个名字」 */
.mch-code-sub {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed #e3eaf6;
}

.mch-code-label {
  font-size: var(--app-fs-xs);
  color: #6b7280;
}

.mch-code-tip {
  margin: 8px 0 0;
  font-size: var(--app-fs-xs);
  color: #9aa3af;
  line-height: 1.6;
}

/* 入驻来源：已从「商家码」那个盒子里拆出来独立成节，紧跟自己的小节标题，
   所以不再需要额外的上边距（原来是与码盒子并排时才用的 10px） */
.apply-box {
  padding: 12px 14px;
  border-radius: 12px;
  background: #fffdf6;
  border: 1px solid #f3e7c8;
}

.apply-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}

.apply-no {
  font-family: 'SFMono-Regular', Consolas, Menlo, monospace;
  font-size: var(--app-fs-sm);
  font-weight: 600;
  color: #303133;
}

/* 信用代码等定长字符串：等宽字体更好核对 */
.mono-text {
  font-family: 'SFMono-Regular', Consolas, Menlo, monospace;
}

/* 入驻来源里的营业执照缩略图：点开可看大图 */
.apply-license {
  width: 96px;
  height: 64px;
  border-radius: 6px;
  cursor: zoom-in;
}

.apply-link {
  margin-left: auto;
}

/* 固定 88px 标签列：与上面的 el-descriptions 对齐，扫起来是同一条竖线 */
.apply-grid {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 8px 12px;
  font-size: var(--app-fs-xs);
  color: #303133;
}

.apply-label {
  color: #909399;
}

.apply-state {
  margin-left: 8px;
  font-size: var(--app-fs-xs);
  color: #8a94a6;
}

.apply-remark {
  word-break: break-word;
  color: #606266;
}

/* 操作列：多个带图标的链接按钮固定在一行，避免被列宽挤到第二行 */
.ops-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  white-space: nowrap;
}

.ops-actions :deep(.el-button) {
  flex-shrink: 0;
  margin: 0;
}

/* 窄屏：统计卡收成一列（三列时每张只剩百来像素，「成交 ¥10,479,426.00」会被切断） */
@media (max-width: 768px) {
  .stat-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .apply-grid {
    grid-template-columns: 80px minmax(0, 1fr);
  }

  .staff-time {
    margin-left: 0;
  }
}
</style>
