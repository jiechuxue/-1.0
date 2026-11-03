<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { useUserStore } from '@/stores/user'
import { uploadFile } from '@/api/upload'
import { PROVINCE_OPTIONS, citiesOf } from '@/config/regions'
import { toStoredUrl } from '@/utils/image'

const router = useRouter()
const userStore = useUserStore()

const formRef = ref()
const loading = ref(false)
const saving = ref(false)

/**
 * 表单模型。
 * gender 用 '' 表示「保密」—— 但提交时会归一化成 null（见 blankToNull）。
 * 原页面直接把 '' 发给后端，而后端 DTO 是 @IsIn(['male','female'])，必然 1001。
 *
 * 邮箱已从这里移到「安全设置」：它和手机号同属"联系方式"，
 * 放在一起既能对照，也避免同一字段在两页各存一份、改了一处另一处不刷新。
 *
 * province / city = 「所在地」。后端 User 实体早就有这两列，但 UpdateUserDto 之前没声明，
 * 而全局 ValidationPipe 开了 whitelist —— 未声明字段会被静默剔除（接口 200 却什么都没存）。
 * 本页新增这两个字段时，后端 DTO 已同步放行。
 *
 * birthday = 补充资料。同样要求后端 UpdateUserDto 放行该字段，
 * 否则保存会 200 却没存上。birthday 传 'YYYY-MM-DD' 字符串，后端按 Date 列接收。
 *
 * district = 区县（所在地第三级）。User 实体这一列的注释原文是
 * 「区县（所在地第三级，用户端「我的信息」维护）」—— 也就是后端早就为这一页留好了位置，
 * 只是前端一直没接。原实现只有省 / 市两级，填完「广东省 深圳市」就到头了。
 * ⚠ config/regions.js 只有省市两级数据（数据源 pcaTextArr 剔掉了区县），
 *   所以这里用文本输入而不是第三级下拉 —— 与「收货地址」页的区县输入保持同一形态。
 */
const form = reactive({
  nickname: '',
  gender: '',
  bio: '',
  province: '',
  city: '',
  district: '',
  birthday: '',
})

/**
 * 最近一次从服务端同步下来的值（已归一化），用来判断表单是否被改动过。
 * ⚠ 必须是 ref：isDirty 是 computed，而 computed 只追踪响应式依赖。
 * 用普通 let 变量时它不会触发重算，保存成功后按钮会一直停在「保存修改」。
 */
const snapshot = ref({
  nickname: null,
  gender: null,
  bio: null,
  province: null,
  city: null,
  district: null,
  birthday: null,
})

/**
 * 空字符串 → null。
 *
 * 后端 UpdateUserDto 里 nickname / email / gender / avatar / bio 都带 @IsOptional()，
 * 而 class-validator 的 @IsOptional() **只放过 null 与 undefined，不放过空字符串**。
 * 所以：
 *   gender: '' → gender must be one of the following values: male, female
 *   nickname: '' → 昵称至少 2 个字符
 * 反之传 null 会跳过全部校验并写回 NULL，这正是「清空某个字段」的正确姿势。
 * 原页面在这几处都会 1001，其中性别只要动过选择框就必然失败。
 */
const blankToNull = (value) => {
  if (value === null || value === undefined) return null
  const s = String(value).trim()
  return s === '' ? null : s
}

const toModel = (p) => ({
  nickname: p?.nickname ?? '',
  gender: p?.gender ?? '',
  bio: p?.bio ?? '',
  province: p?.province ?? '',
  city: p?.city ?? '',
  district: p?.district ?? '',
  birthday: p?.birthday ?? '',
})

const buildPayload = () => ({
  nickname: blankToNull(form.nickname),
  gender: blankToNull(form.gender),
  bio: blankToNull(form.bio),
  province: blankToNull(form.province),
  city: blankToNull(form.city),
  district: blankToNull(form.district),
  birthday: blankToNull(form.birthday),
})

/* ========== 所在地（省 / 市 / 区县） ========== */
const provinceOptions = PROVINCE_OPTIONS
/** 市级选项跟着省走；没选省时为空（市下拉此时禁用） */
const cityOptions = computed(() => citiesOf(form.province))

/**
 * 换省时清掉原来的市（连带区县）。
 * 不清的话会出现「河北省 + 广州市」这种跨省组合并原样存进库 ——
 * 省市之间是派生关系，不是两个独立字段。
 */
const onProvinceChange = () => {
  if (form.city && !cityOptions.value.includes(form.city)) {
    form.city = ''
    form.district = ''
  }
}

/** 区县是市的下级：换市就把区县清掉，避免「深圳市 + 朝阳区」这种跨市组合 */
const onCityChange = () => {
  form.district = ''
}

/** 清空省时把市和区县一并清掉（只剩市没有省是无意义的） */
const clearProvince = () => {
  form.province = ''
  form.city = ''
  form.district = ''
}

const syncFromStore = () => {
  Object.assign(form, toModel(userStore.profile))
  snapshot.value = buildPayload()
}

const isDirty = computed(() => {
  const payload = buildPayload()
  return Object.keys(payload).some((k) => payload[k] !== snapshot.value[k])
})

/* ========== 校验（规则与后端 DTO 完全对齐，保证前端放行的后端一定接受） ========== */
const rules = {
  nickname: [
    {
      trigger: 'blur',
      validator: (_rule, value, callback) => {
        const v = blankToNull(value)
        if (v === null) return callback() // 留空 = 清除昵称，允许
        if (v.length < 2) return callback(new Error('昵称至少 2 个字符'))
        if (v.length > 20) return callback(new Error('昵称最多 20 个字符'))
        return callback()
      },
    },
  ],
  bio: [{ max: 500, message: '个人简介最多 500 个字符', trigger: 'blur' }],
  /* 后端 UpdateUserDto（= PartialType(CreateUserDto)）对 district 是 @MaxLength(100)。
     前端按 100 卡，保证「前端放行的后端一定接受」。 */
  district: [{ max: 100, message: '区县最多 100 个字符', trigger: 'blur' }],
  birthday: [
    {
      trigger: 'change',
      validator: (_rule, value, callback) => {
        const v = blankToNull(value)
        if (v === null) return callback() // 留空
        const ts = Date.parse(v)
        if (Number.isNaN(ts)) return callback(new Error('日期格式不正确'))
        if (ts > Date.now()) return callback(new Error('生日不能晚于今天'))
        return callback()
      },
    },
  ],
}

/** 接口失败时 request.js 已经统一弹过提示，这里再弹一次会变成两条 */
const isApiError = (err) => !!err && typeof err === 'object' && ('code' in err || 'response' in err)

/* ========== 头像 ========== */
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
const MAX_MB = 10

const avatarUploading = ref(false)
const uploadPercent = ref(0)
const avatarRemoving = ref(false)

const beforeAvatarUpload = (file) => {
  if (!AVATAR_TYPES.includes(file.type)) {
    ElMessage.warning('头像仅支持 JPG / PNG / GIF / WebP 格式')
    return false
  }
  if (file.size > MAX_MB * 1024 * 1024) {
    ElMessage.warning(`头像不能超过 ${MAX_MB}MB`)
    return false
  }
  return true
}

/**
 * 自定义上传：先传文件拿到完整 URL，再写回用户资料。
 * 必须存完整 URL —— 后端 avatar 字段有 @IsUrl() 校验，相对路径 /uploads/x.png 会被拒。
 *
 * 但后端返回的 host 可能是 127.0.0.1:3000（它按请求头拼的），存进库下一个用户还是看不到，
 * 所以先用 toStoredUrl 改写成「当前站点 origin + /uploads/...」再提交。
 */
const customUpload = async (options) => {
  avatarUploading.value = true
  uploadPercent.value = 0
  try {
    const res = await uploadFile(options.file, (p) => {
      uploadPercent.value = p
    })
    const url = res?.data?.url
    if (!url) throw new Error('上传成功但没有拿到文件地址')
    await userStore.patchProfile({ avatar: toStoredUrl(url) })
    syncFromStore()
    ElMessage.success('头像已更新')
  } catch (err) {
    if (!isApiError(err)) ElMessage.error(err?.message || '头像上传失败，请重试')
  } finally {
    avatarUploading.value = false
  }
}

const removeAvatar = async () => {
  if (avatarRemoving.value) return
  avatarRemoving.value = true
  try {
    await userStore.patchProfile({ avatar: null })
    syncFromStore()
    ElMessage.success('已移除头像')
  } catch (err) {
    if (!isApiError(err)) ElMessage.error(err?.message || '移除头像失败')
  } finally {
    avatarRemoving.value = false
  }
}

/* ========== 加载 / 保存 ========== */
onMounted(async () => {
  if (!userStore.isLogin) {
    ElMessage.error('请先登录')
    router.push('/login')
    return
  }
  loading.value = true
  try {
    await userStore.fetchProfile(true)
    syncFromStore()
  } catch (err) {
    if (!isApiError(err)) ElMessage.error('获取用户信息失败')
  } finally {
    loading.value = false
  }
})

const save = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid || saving.value) return

  saving.value = true
  try {
    await userStore.patchProfile(buildPayload())
    syncFromStore()
    ElMessage.success('资料已保存')
  } catch (err) {
    if (!isApiError(err)) ElMessage.error(err?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

const reset = () => {
  syncFromStore()
  formRef.value?.clearValidate()
}

/**
 * 选完生日立即回显到侧边栏身份卡：只做本地即时反映（不发起请求），
 * 保存后 patchProfile 会用后端返回的实体覆盖 profile，改回来或者保持一致都无碍。
 */
watch(
  () => form.birthday,
  (v) => {
    if (!userStore.profile) return
    userStore.profile.birthday = v || null
  },
)
</script>

<template>
  <div class="profile-page">
    <div class="settings-header">
      <h2>基本资料</h2>
      <span>完善资料后，订单与评价会显示你的昵称和头像</span>
    </div>

    <el-skeleton v-if="loading" :rows="6" animated />

    <template v-else>
      <!-- 头像 -->
      <section class="avatar-block">
        <el-upload
          class="avatar-uploader"
          accept="image/jpeg,image/png,image/gif,image/webp"
          :show-file-list="false"
          :before-upload="beforeAvatarUpload"
          :http-request="customUpload"
        >
          <div class="avatar-frame" :class="{ 'is-busy': avatarUploading }">
            <el-avatar :size="88" :src="userStore.avatar || undefined" class="avatar-img">
              {{ userStore.initial }}
            </el-avatar>
            <div class="avatar-mask">
              <el-icon :size="20"><Plus /></el-icon>
              <span>{{ avatarUploading ? `${uploadPercent}%` : '更换' }}</span>
            </div>
          </div>
        </el-upload>

        <div class="avatar-side">
          <strong>头像</strong>
          <p>支持 JPG / PNG / GIF / WebP，不超过 {{ MAX_MB }}MB。点击头像即可上传。</p>
          <div class="avatar-actions">
            <el-button link type="danger" :disabled="!userStore.avatar" :loading="avatarRemoving" @click="removeAvatar">
              移除头像
            </el-button>
          </div>
        </div>
      </section>

      <!-- 账号信息（只读）：账号名取 profile.username，注册时间取 createdAt（store.joinedAt）。 -->
      <section class="account-meta">
        <div class="meta-item">
          <span class="meta-label">账号</span>
          <strong class="meta-value">{{ userStore.profile?.username || '—' }}</strong>
        </div>
        <div class="meta-item">
          <span class="meta-label">注册时间</span>
          <strong class="meta-value">{{ userStore.joinedAt }}</strong>
        </div>
      </section>

      <!-- 表单 -->
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" class="profile-form">
        <div class="form-grid">
          <el-form-item label="昵称" prop="nickname">
            <el-input v-model="form.nickname" maxlength="20" show-word-limit placeholder="2-20 个字符，留空则显示用户名" />
          </el-form-item>

          <el-form-item label="性别">
            <el-radio-group v-model="form.gender">
              <el-radio value="male">男</el-radio>
              <el-radio value="female">女</el-radio>
              <el-radio value="">保密</el-radio>
            </el-radio-group>
          </el-form-item>

          <el-form-item label="所在地">
            <div class="region-row">
              <el-select
                v-model="form.province"
                class="region-select"
                placeholder="省份"
                filterable
                clearable
                @change="onProvinceChange"
                @clear="clearProvince"
              >
                <el-option v-for="p in provinceOptions" :key="p" :label="p" :value="p" />
              </el-select>

              <el-select
                v-model="form.city"
                class="region-select"
                :placeholder="form.province ? '城市' : '请先选省份'"
                filterable
                clearable
                :disabled="!form.province"
                @change="onCityChange"
              >
                <el-option v-for="c in cityOptions" :key="c" :label="c" :value="c" />
              </el-select>

              <!-- 区县：第三级。省 / 市 是下拉（有数据源），区县用手填
                   （regions.js 不含区县数据），与「收货地址」页的区县输入形态一致。
                   未选城市时禁用 —— 没有市就谈不上区县归属。 -->
              <el-input
                v-model="form.district"
                class="region-select"
                :placeholder="form.city ? '区 / 县' : '请先选城市'"
                :disabled="!form.city"
                maxlength="100"
                clearable
              />
            </div>
          </el-form-item>

          <el-form-item label="生日" prop="birthday">
            <el-date-picker
              v-model="form.birthday"
              type="date"
              value-format="YYYY-MM-DD"
              format="YYYY-MM-DD"
              placeholder="请选择生日"
              class="fill"
              :clearable="true"
            />
          </el-form-item>

          <el-form-item label="个人简介" prop="bio" class="span-2">
            <el-input
              v-model="form.bio"
              type="textarea"
              :rows="3"
              maxlength="500"
              show-word-limit
              placeholder="介绍一下自己吧"
            />
          </el-form-item>
        </div>

        <div class="form-actions">
          <el-button type="primary" :loading="saving" :disabled="!isDirty" @click="save">
            {{ isDirty ? '保存修改' : '暂无修改' }}
          </el-button>
          <el-button :disabled="!isDirty || saving" @click="reset">重置</el-button>
        </div>
      </el-form>
    </template>
  </div>
</template>

<style scoped>
.profile-page {
  width: 100%;
}

.settings-header {
  margin-bottom: 22px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--border);
}

.settings-header h2 {
  margin: 0;
  font-size: 21px;
  line-height: 1.4;
  color: var(--text-1);
}

.settings-header span {
  display: block;
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-3);
}

/* ---------- 头像 ---------- */
.avatar-block {
  display: flex;
  align-items: center;
  gap: 20px;
  margin-bottom: 26px;
  padding: 18px 20px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: linear-gradient(135deg, #fafcff 0%, #ffffff 70%);
}

html.dark .avatar-block {
  background: linear-gradient(135deg, #1f2937 0%, #111827 70%);
}

.avatar-frame {
  position: relative;
  width: 88px;
  height: 88px;
  border-radius: 50%;
  /* 环形描边：让头像和背景之间有明确边界，无头像时也不显得空 */
  box-shadow: 0 0 0 3px #fff, 0 0 0 4px var(--border);
  transition: box-shadow 0.2s ease;
}

.avatar-uploader:hover .avatar-frame {
  box-shadow: 0 0 0 3px #fff, 0 0 0 4px var(--brand);
}

.avatar-img {
  font-size: 30px;
  font-weight: 600;
  background: var(--brand);
  color: #fff;
}

.avatar-mask {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  font-size: 12px;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.avatar-mask span {
  line-height: 1;
}

.avatar-uploader:hover .avatar-mask,
.avatar-frame.is-busy .avatar-mask {
  opacity: 1;
}

.avatar-side {
  min-width: 0;
}

.avatar-side strong {
  display: block;
  font-size: 14px;
  color: var(--text-1);
}

.avatar-side p {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}

.avatar-actions {
  margin-top: 6px;
}

/* ---------- 表单 ---------- */
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 20px;
}

/* 账号信息（只读）条：四项等分，窄屏两行 */
.account-meta {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 22px;
  padding: 16px 18px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.meta-label {
  font-size: 12px;
  color: var(--text-3);
}

.meta-value {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
  /* 用户名 / 时间都可能较长，超宽省略而不是撑破栅格 */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}


.form-grid .span-2 {
  grid-column: 1 / -1;
}

/* 所在地：省 + 市 + 区县 并排。el-select 默认 width:100%，靠 flex 平分即可。
   加了第三级之后半宽栅格会比较紧，给一个 96px 的下限：放不下就换行，
   而不是把「新疆维吾尔自治区」压成一个字一行。 */
.region-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  width: 100%;
}

.region-select {
  /* min-width:0 必须留：否则长省名（如「新疆维吾尔自治区」）会把 flex 项撑破、顶出栅格 */
  flex: 1 1 96px;
  min-width: 0;
}

/* 日期选择器默认不自撑满，显式铺满栅格单元；:deep 修补内部 input 宽度 */
.el-form-item .fill {
  width: 100%;
}

.profile-form :deep(.el-form-item__label) {
  color: var(--text-2);
  font-weight: 500;
}

.form-actions {
  display: flex;
  gap: 10px;
  margin-top: 22px;
  padding-top: 20px;
  border-top: 1px solid var(--border);
}

.form-actions :deep(.el-button) {
  border-radius: 8px;
}

@media (max-width: 640px) {
  .avatar-block {
    align-items: flex-start;
    flex-direction: column;
    gap: 14px;
  }

  .form-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .form-grid .span-2 {
    grid-column: auto;
  }

  /* 窄屏四列挤成一列会很高，两列最舒服 */
  .account-meta {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
