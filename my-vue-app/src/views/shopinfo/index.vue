<script setup>
/**
 * 店铺信息
 * ---------------------------------------------------------------------------
 * 设置本店信息（店铺名 = profile.nickname，买家端商品详情的店铺入口展示它）。
 * 仅店主可见（路由 ownerOnly）。资料改动通过 PATCH /auth/profile 保存，
 * 与「设置 → 个人信息」同一份数据 —— 顶栏店铺名的 shared ref 也会同步刷新。
 */
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Shop, Location, CircleCheck, Document } from '@element-plus/icons-vue'
import authApi from '@/api/auth'
import { uploadImage } from '@/api/product'
import { toDisplayUrl } from '@/utils/image'
import { setAccountProfile } from '@/utils/account'
import { provinceOptions, cityOptions, resolveShopAddressParts } from '@/utils/address'
import MapPicker from './MapPicker.vue'
import { AMAP_ENABLED } from '@/config/amap'

const loading = ref(false)
const saving = ref(false)
const formRef = ref(null)

const form = reactive({
  nickname: '',
  phone: '',
  email: '',
  // 营业执照：图片地址（相对 /uploads/xxx，sp家端自持，不上买家端公开展示）
  businessLicense: '',
  // 统一社会信用代码：营业执照上的 18 位主体代码，仅店主留存 / 管理员核验
  creditCode: '',
  // 营业时间（HH:mm，成对填写；买家端店铺页展示营业时段）
  openTime: '',
  closeTime: '',
  // 门店简介：与「我的信息」共享 bio 列 —— 买家端店铺页本来就把 bio 当简介展示
  bio: ''
})

// 营业执照上传中状态
const licenseUploading = ref(false)
const licenseChanged = ref(false)

/**
 * 店铺地址三件套（省 / 市 / 详细地址）。
 *
 * ⚠ 不再是那个自由文本框：省市来自 `config/regions.js` 的固定字典，
 *   保存时分别落到 users.province / users.city / users.storeAddress ——
 *   省出来了一件事：以前这里写的是 users.**address**（用户自己的收货地址列），
 *   店主改一次收货地址，店铺对外展示的地址就跟着变了。
 *   买家端店铺页拼的是 province + city + storeAddress，与这里的口径一致。
 */
const shopAddress = reactive({ province: '', city: '', detail: '' })

/**
 * 门店坐标（高德选点）。
 *
 * ⚠ 顺序：lat 在前、lng 在后。库里那家把经纬度写反的店（lat=113.95 / lng=22.535）
 *   就是这里没守住，后端 `buildShopLocation` 还得反过来纠一遍 —— 省油田的是：
 *   后端 DTO 现在也加了值域校验（纬度 ±90 / 经度 ±180），传错顺序会直接报错。
 */
const coords = reactive({ latitude: null, longitude: null })
const mapVisible = ref(false)
const hasCoords = computed(
  () => Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)
)

// 城市选项随省份联动；换省时先把旧城市清掉，否则会留下「广东省 + 郑州市」这种错配
const cityList = computed(() => cityOptions(shopAddress.province))
const onProvinceChange = () => {
  if (shopAddress.city && !cityList.value.includes(shopAddress.city)) {
    shopAddress.city = ''
  }
}

const rules = {
  nickname: [
    { required: true, message: '请输入店铺名称', trigger: 'blur' },
    { max: 100, message: '店铺名称最多 100 个字符', trigger: 'blur' }
  ],
  phone: [
    {
      pattern: /^1[3-9]\d{9}$/,
      message: '请输入正确的手机号',
      trigger: 'blur'
    }
  ],
  email: [{ type: 'email', message: '请输入正确的邮箱', trigger: 'blur' }],
  // 统一社会信用代码：与后端 DTO 同一套字符集（USCC 不含 I/O/S/V/Z），留空合法
  creditCode: [
    {
      pattern: /^[0-9A-HJ-NPQRTUWXY]{15,20}$/i,
      message: '统一社会信用代码为 15~20 位数字/大写字母',
      trigger: 'blur'
    }
  ],
  bio: [{ max: 60, message: '门店简介最多 60 个字', trigger: 'blur' }]
}

// 字段配置：标签 + 占位 + 说明，集中在数组里渲染，避免模板一大坨
const fields = [
  {
    key: 'nickname',
    label: '店铺名称',
    placeholder: '输入店铺名称，展示给顾客',
    tip: '顾客在商品详情的店铺入口会看到它'
  },
  {
    key: 'phone',
    label: '联系电话',
    placeholder: '用于顾客联系的手机号',
    tip: '可留空，展示在店铺信息里供顾客拨打'
  },
  {
    key: 'email',
    label: '联系邮箱',
    placeholder: '输入联系邮箱',
    tip: '用于接收顾客咨询与订单通知'
  }
]

const applyProfile = (res) => {
  form.nickname = res?.nickname || ''
  form.phone = res?.phone || ''
  form.email = res?.email || ''
  form.businessLicense = res?.businessLicense || ''
  form.creditCode = res?.creditCode || ''
  form.openTime = res?.openTime || ''
  form.closeTime = res?.closeTime || ''
  form.bio = res?.bio || ''
  const parts = resolveShopAddressParts(res)
  shopAddress.province = parts.province
  shopAddress.city = parts.city
  shopAddress.detail = parts.detail
  // 原值透出：该纠正的是展示侧，这里悄悄换算会让用户以为自己存的坐标被改了
  coords.latitude = res?.latitude ?? null
  coords.longitude = res?.longitude ?? null
}

/** 营业执照上传（复用商品图片通道 /products/upload/image，返回 { url }） */
const onLicenseUpload = async (file) => {
  if (!file?.type?.startsWith('image/')) {
    ElMessage.warning('请选择图片文件')
    return false
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.warning('图片大小不能超过 5MB')
    return false
  }
  const formData = new FormData()
  formData.append('file', file)
  licenseUploading.value = true
  try {
    const res = await uploadImage(formData)
    form.businessLicense = res?.url || res
    ElMessage.success('营业执照已上传')
    return true
  } catch (e) {
    // 拦截器已提示
    return false
  } finally {
    licenseUploading.value = false
  }
}

/** 删除已上传的营业执照（重置为空，保存时按「清空」处理） */
const onLicenseRemove = async () => {
  await ElMessageBox.confirm('确定清空营业执照吗？保存后生效。', '提示', {
    type: 'warning',
    confirmButtonText: '清空',
    cancelButtonText: '取消'
  })
  form.businessLicense = ''
  ElMessage.success('已移除，请保存生效')
}

/** 地图选点回来：省市认不了的就留空让用户手选，坐标一定有值 */
const onMapConfirm = (payload) => {
  coords.latitude = payload.latitude
  coords.longitude = payload.longitude
  shopAddress.province = payload.province || shopAddress.province
  shopAddress.city = payload.city || shopAddress.city
  if (payload.detail) shopAddress.detail = payload.detail
}

const load = async () => {
  loading.value = true
  try {
    const res = await authApi.profile()
    applyProfile(res)
  } catch {
    // 错误已由响应拦截器统一提示
  } finally {
    loading.value = false
  }
}

/**
 * 店铺地址要么**三件套都填**，要么**整个留空** —— 只填一半存进去，
 * 买家端店铺页显示的就是一条残缺地址（「广东省科技园南路 88 号」这种）。
 */
const validateShopAddress = () => {
  const { province, city, detail } = shopAddress
  const hasAny = !!(province || city || detail.trim())
  const full = !!(province && city && detail.trim())
  if (hasAny && !full) {
    ElMessage.warning('店铺地址请填完整：省份、城市、详细地址缺一不可（不想展示就全部留空）')
    return false
  }
  return true
}

const save = async () => {
  if (!formRef.value) return
  if (!validateShopAddress()) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return
    saving.value = true
    try {
      const res = await authApi.updateProfile({
        nickname: form.nickname.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        // 店铺地址三件套：留空即清空（后端语义：传 '' = 清空该项）
        province: shopAddress.province,
        city: shopAddress.city,
        storeAddress: shopAddress.detail.trim(),
        // 门店坐标：不清就传原值；传 null = 把之前的定位清掉
        latitude: hasCoords.value ? coords.latitude : null,
        longitude: hasCoords.value ? coords.longitude : null,
        // 店铺证照与经营信息：传 '' = 清空对应证照；营业时间成对填才有展示意义
        businessLicense: form.businessLicense.trim(),
        creditCode: form.creditCode.trim(),
        openTime: form.openTime.trim(),
        closeTime: form.closeTime.trim(),
        // 门店简介（与「我的信息」共享 bio 列，买家端店铺页展示）
        bio: form.bio.trim()
      })
      // 顶栏店铺名立刻刷新
      setAccountProfile(res)
      applyProfile(res)
      ElMessage.success('店铺信息已保存')
    } catch {
      // 拦截器已提示
    } finally {
      saving.value = false
    }
  })
}

onMounted(load)
</script>

<template>
  <div class="shopinfo-page">
    <!-- 头图横幅：极简店招卡，左侧品牌图标 + 标题，右侧当前店铺名 / 公开标识 -->
    <header class="hero">
      <div class="hero-acc" aria-hidden="true"></div>
      <div class="hero-icon">
        <el-icon><Shop /></el-icon>
      </div>
      <div class="hero-text">
        <div class="hero-kicker">SHOP PROFILE</div>
        <h1 class="hero-title">店铺信息</h1>
        <p class="hero-sub">
          维护顾客看到的一切。名称、联系方式、门店地址与核心经营资料，保存后立即同步到店铺展示。
        </p>
      </div>
      <div class="hero-badge">
        <span class="hero-vis">公开可见</span>
        <span v-if="form.nickname" class="hero-name">{{ form.nickname }}</span>
      </div>
    </header>

    <!-- 表单卡片：按语义分组，每组一个区块标题，留白干净 -->
    <section class="form-card" v-loading="loading">
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        class="shop-form"
      >
        <!-- 基本信息 -->
        <div class="form-section">
          <div class="form-section__head">
            <h3 class="form-section__title">基本信息</h3>
            <p class="form-section__desc">顾客在商品详情 / 店铺页看到的主入口信息</p>
          </div>
          <div class="form-grid">
            <el-form-item
              v-for="f in fields"
              :key="f.key"
              :prop="f.key"
              :label="f.label"
              class="field-item"
            >
              <el-input
                v-if="!f.textarea"
                v-model="form[f.key]"
                maxlength="100"
                :placeholder="f.placeholder"
                class="field-input"
              />
              <el-input
                v-else
                v-model="form[f.key]"
                type="textarea"
                :rows="4"
                maxlength="255"
                show-word-limit
                :placeholder="f.placeholder"
                class="field-input"
              />
              <p class="field-tip">{{ f.tip }}</p>
            </el-form-item>
          </div>
        </div>

        <!-- 店铺地址 -->
        <div class="form-section">
          <div class="form-section__head">
            <h3 class="form-section__title">店铺地址</h3>
            <p class="form-section__desc">顾客线下到店找路用；填了就要省市与详细地址齐全</p>
          </div>
          <div class="field-regions">
            <el-select
              v-model="shopAddress.province"
              placeholder="省份"
              clearable
              filterable
              class="region-select"
              @change="onProvinceChange"
            >
              <el-option v-for="p in provinceOptions()" :key="p" :label="p" :value="p" />
            </el-select>
            <el-select
              v-model="shopAddress.city"
              placeholder="城市"
              clearable
              filterable
              class="region-select"
              :disabled="!shopAddress.province"
            >
              <el-option v-for="c in cityList" :key="c" :label="c" :value="c" />
            </el-select>
          </div>
          <div class="field-geo">
            <el-button v-if="AMAP_ENABLED" :icon="Location" @click="mapVisible = true">
              在地图上定位
            </el-button>
            <span v-if="hasCoords" class="geo-text">
              已定位 · {{ Number(coords.latitude).toFixed(6) }},
              {{ Number(coords.longitude).toFixed(6) }}
            </span>
            <span v-else-if="!AMAP_ENABLED" class="geo-hint">未配置高德 Key（src/config/amap.js），只能手动选择省市</span>
            <span v-else class="geo-hint">还没定位，地图上的门店位置可以点出来</span>
            <el-button
              v-if="hasCoords"
              link
              type="danger"
              class="geo-clear"
              @click="coords.latitude = null; coords.longitude = null"
            >
              清除定位
            </el-button>
          </div>
          <el-input
            v-model="shopAddress.detail"
            type="textarea"
            :rows="3"
            maxlength="255"
            show-word-limit
            placeholder="详细地址（街道 / 门牌号）"
            class="field-input"
          />
          <p class="field-tip">买家端店铺页按「省 + 市 + 详细地址」拼出完整地址。</p>
        </div>

        <!-- 证照与经营 -->
        <div class="form-section">
          <div class="form-section__head">
            <h3 class="form-section__title">证照与经营</h3>
            <p class="form-section__desc">仅店主本人与管理端可见，不展示给顾客</p>
          </div>
          <div class="form-grid">
            <el-form-item prop="businessLicense" label="营业执照" class="field-item">
              <div class="license-box">
                <el-upload
                  :show-file-list="false"
                  :http-request="({ file }) => onLicenseUpload(file)"
                  accept="image/*"
                >
                  <el-button class="license-btn" :icon="Document" :loading="licenseUploading">
                    {{ form.businessLicense ? '重新上传' : '上传营业执照' }}
                  </el-button>
                </el-upload>
                <div v-if="form.businessLicense" class="license-preview">
                  <el-image
                    :src="toDisplayUrl(form.businessLicense)"
                    fit="cover"
                    class="license-img"
                    :preview-src-list="[toDisplayUrl(form.businessLicense)]"
                    preview-teleported
                  />
                  <el-button link type="danger" @click="onLicenseRemove">移除</el-button>
                </div>
              </div>
              <p class="field-tip">JPG / PNG，≤5MB。仅店主本人与管理端可见。</p>
            </el-form-item>

            <el-form-item prop="creditCode" label="统一社会信用代码" class="field-item">
              <el-input
                v-model="form.creditCode"
                maxlength="20"
                placeholder="请输入统一社会信用代码"
                class="field-input"
              />
              <p class="field-tip">对应营业执照上的 18 位主体代码，留作资质备案。</p>
            </el-form-item>

            <el-form-item prop="openTime" class="field-item block-col">
              <template #label>
                <span>营业时间</span>
                <span v-if="form.openTime && form.closeTime" class="label-sync">
                  {{ form.openTime }} - {{ form.closeTime }}
                </span>
              </template>
              <div class="time-pair">
                <el-time-select
                  v-model="form.openTime"
                  start="00:00"
                  end="24:00"
                  step="00:30"
                  placeholder="开始时间"
                  clearable
                  class="time-select"
                />
                <span class="time-sep">至</span>
                <el-time-select
                  v-model="form.closeTime"
                  start="00:00"
                  end="24:00"
                  step="00:30"
                  placeholder="结束时间"
                  clearable
                  class="time-select"
                />
              </div>
              <p class="field-tip">开始结束成对填才展示，清空即不展示。</p>
            </el-form-item>

            <el-form-item prop="bio" label="门店简介" class="field-item block-col">
              <el-input
                v-model="form.bio"
                type="textarea"
                :rows="3"
                maxlength="60"
                show-word-limit
                placeholder="一句话介绍你的店铺，如主营类目、入驻多久等"
                class="field-input"
              />
              <p class="field-tip">顾客进店优先看到的介绍，最多 60 字。</p>
            </el-form-item>
          </div>
        </div>

        <div class="form-footer">
          <span class="footer-hint">保存后立即同步到店铺展示，未保存的改动不会生效</span>
          <el-button
            type="primary"
            class="save-btn"
            :loading="saving"
            :icon="CircleCheck"
            @click="save"
          >
            保存店铺信息
          </el-button>
        </div>
      </el-form>
    </section>

    <MapPicker
      v-model:visible="mapVisible"
      :initial="{
        province: shopAddress.province,
        city: shopAddress.city,
        detail: shopAddress.detail,
        latitude: coords.latitude,
        longitude: coords.longitude
      }"
      @confirm="onMapConfirm"
    />
  </div>
</template>

<style scoped>
.shopinfo-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
  max-width: 880px;
  width: 100%;
  margin: 0 auto;
}

/* ---------- 头图横幅（极简店招卡） ---------- */
.hero {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 30px 32px;
  color: var(--t-1);
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: 0 10px 28px -18px rgba(16, 42, 74, 0.25);
}

/* 右侧一团极淡的品牌光晕，避免大块留白发闷 */
.hero-acc {
  position: absolute;
  top: -80px;
  right: -50px;
  width: 260px;
  height: 260px;
  border-radius: 50%;
  background: radial-gradient(circle, var(--c-brand-200), transparent 68%);
  opacity: 0.5;
  pointer-events: none;
}

.hero-icon {
  flex: none;
  width: 56px;
  height: 56px;
  display: grid;
  place-items: center;
  border-radius: 16px;
  font-size: 26px;
  color: #fff;
  background: linear-gradient(135deg, var(--c-brand-bright), var(--c-brand));
  box-shadow: 0 10px 22px -8px var(--c-brand-ring);
}

.hero-text {
  flex: 1;
  min-width: 0;
  position: relative;
  z-index: 1;
}

.hero-kicker {
  font-size: calc(11px * var(--fs-scale));
  font-weight: 600;
  letter-spacing: 1.6px;
  color: var(--c-brand);
  margin-bottom: 6px;
}

.hero-title {
  margin: 0 0 8px;
  font-size: calc(26px * var(--fs-scale));
  font-weight: 800;
  letter-spacing: 0.2px;
}

.hero-sub {
  margin: 0;
  max-width: 560px;
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.7;
  color: var(--t-3);
}

.hero-badge {
  flex: none;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.hero-vis {
  font-size: calc(12px * var(--fs-scale));
  font-weight: 500;
  padding: 3px 10px;
  border-radius: 999px;
  color: var(--c-brand);
  background: var(--c-brand-50);
  border: 1px solid var(--c-brand-100);
}

.hero-name {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: calc(13px * var(--fs-scale));
  font-weight: 600;
  padding: 4px 12px;
  border-radius: 999px;
  background: #f4f6fb;
  color: var(--t-2);
}

/* ---------- 表单卡片 ---------- */
.form-card {
  padding: 14px 32px 28px;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: 0 2px 14px -8px rgba(15, 41, 77, 0.12);
}

.shop-form {
  max-width: 720px;
}

/* 区块标题：分组语义，拉开层次 */
.form-section {
  padding: 26px 0;
  border-bottom: 1px solid #eef1f6;
}
.form-section:first-child {
  padding-top: 18px;
}
.form-section:last-child {
  border-bottom: none;
  padding-bottom: 4px;
}

.form-section__head {
  margin-bottom: 16px;
}

.form-section__title {
  margin: 0 0 3px;
  font-size: calc(15px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
}

.form-section__desc {
  margin: 0;
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--t-3);
}

/* 双列网格：窄屏 / 长控件自动回退单列 */
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 26px;
  align-items: start;
}

.field-item {
  min-height: 0;
}

/* 跨整行的控件（营业时间、门店简介） */
.field-item.block-col {
  grid-column: 1 / -1;
}

.field-input {
  width: 100%;
}

/* element-plus 顶部标签：细腻字号与间距 */
.field-item :deep(.el-form-item__label) {
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  line-height: 1.6;
  padding-bottom: 6px;
}

.field-item :deep(.el-input__wrapper),
.field-item :deep(.el-textarea__inner) {
  border-radius: 10px;
  box-shadow: 0 0 0 1px var(--line) inset;
  transition: box-shadow 0.2s var(--ease);
}

.field-item :deep(.el-input__wrapper:hover),
.field-item :deep(.el-textarea__inner:hover) {
  box-shadow: 0 0 0 1px var(--c-brand-200) inset;
}

.field-item :deep(.el-input__wrapper.is-focus),
.field-item :deep(.el-textarea__inner:focus) {
  box-shadow: 0 0 0 1px var(--c-brand) inset, 0 0 0 3px var(--c-brand-50);
}

.field-tip {
  margin: 7px 0 0;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-4);
  line-height: 1.6;
}

/* ---------- 店铺地址 ---------- */
.field-regions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.region-select {
  width: calc(210px * var(--fs-scale));
}

.field-geo {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.geo-text {
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--c-brand);
}

.geo-hint {
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--t-4);
}

.geo-clear {
  font-size: calc(12.5px * var(--fs-scale));
}

/* ---------- 营业执照 ---------- */
.license-box {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.license-btn {
  border-radius: 10px;
}

.license-preview {
  display: flex;
  align-items: center;
  gap: 12px;
}

.license-img {
  width: 132px;
  height: 88px;
  border-radius: 12px;
  border: 1px solid var(--line);
  box-shadow: 0 4px 14px -8px rgba(15, 41, 77, 0.2);
}

/* ---------- 营业时间 ---------- */
.time-pair {
  display: flex;
  align-items: center;
}

.time-select {
  width: calc(160px * var(--fs-scale));
}

.time-sep {
  margin: 0 12px;
  color: var(--t-3);
  font-size: calc(13px * var(--fs-scale));
}

.label-sync {
  margin-left: 10px;
  font-weight: 500;
  color: var(--c-brand);
}

/* ---------- 底部保存 ---------- */
.form-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 24px 0 6px;
}

.save-btn {
  height: 42px;
  min-width: 160px;
  padding: 0 30px;
  border: none;
  border-radius: 12px;
  font-weight: 700;
  letter-spacing: 0.5px;
  background: linear-gradient(135deg, var(--c-brand-bright), var(--c-brand));
  box-shadow: 0 10px 22px -10px var(--c-brand-ring);
}

.footer-hint {
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--t-4);
}

@media (max-width: 640px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
  .hero {
    flex-wrap: wrap;
    padding: 22px;
  }
  .hero-badge {
    width: 100%;
    align-items: flex-start;
    flex-direction: row;
    justify-content: space-between;
  }
  .form-footer {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
}
</style>