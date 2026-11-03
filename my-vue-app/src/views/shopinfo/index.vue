<script setup>
/**
 * 店铺设置
 * ---------------------------------------------------------------------------
 * 设置本店信息（店铺名 = profile.nickname，买家端商品详情的店铺入口展示它）。
 * 仅店主可见（路由 ownerOnly）。资料改动通过 PATCH /auth/profile 保存，
 * 与「设置 → 个人信息」同一份数据 —— 顶栏店铺名的 shared ref 也会同步刷新。
 */
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import {
  Shop,
  Phone,
  Message,
  Location,
  CircleCheck,
  Management
} from '@element-plus/icons-vue'
import authApi from '@/api/auth'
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
  email: ''
})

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
  email: [{ type: 'email', message: '请输入正确的邮箱', trigger: 'blur' }]
}

// 字段配置：图标 + 占位符 + 说明，集中在数组里渲染，避免模板一大坨
const fields = [
  {
    key: 'nickname',
    icon: Management,
    label: '店铺名称',
    placeholder: '输入店铺名称，展示给顾客',
    tip: '顾客在商品详情的店铺入口会看到它',
    rulesKey: 'nickname'
  },
  {
    key: 'phone',
    icon: Phone,
    label: '联系电话',
    placeholder: '用于顾客联系的手机号',
    tip: '可留空，展示在店铺信息里供顾客拨打',
    rulesKey: 'phone'
  },
  {
    key: 'email',
    icon: Message,
    label: '联系邮箱',
    placeholder: '输入联系邮箱',
    tip: '用于接收顾客咨询与订单通知',
    rulesKey: 'email'
  }
]

const applyProfile = (res) => {
  form.nickname = res?.nickname || ''
  form.phone = res?.phone || ''
  form.email = res?.email || ''
  const parts = resolveShopAddressParts(res)
  shopAddress.province = parts.province
  shopAddress.city = parts.city
  shopAddress.detail = parts.detail
  // 原值透出：该纠正的是展示侧，这里悄悄换算会让用户以为自己存的坐标被改了
  coords.latitude = res?.latitude ?? null
  coords.longitude = res?.longitude ?? null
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
        longitude: hasCoords.value ? coords.longitude : null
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
    <!-- 头图横幅：店招视觉，左上角圆形店标 + 标题，右侧放当前店铺名占位 -->
    <header class="hero">
      <div class="hero-blur" aria-hidden="true"></div>
      <div class="hero-icon">
        <el-icon><Shop /></el-icon>
      </div>
      <div class="hero-text">
        <h1 class="hero-title">店铺设置</h1>
        <p class="hero-sub">
          维护店铺对外展示的信息。店铺名称就是顾客在商品详情看到的入口，联系方式与地址便于顾客联系与找店。
        </p>
      </div>
      <div class="hero-badge">
        <span v-if="form.nickname" class="hero-name">{{ form.nickname }}</span>
        <el-button
          type="primary"
          class="hero-save"
          :loading="saving"
          :icon="CircleCheck"
          @click="save"
        >
          保存店铺信息
        </el-button>
      </div>
    </header>

    <!-- 表单卡片：每条字段一个分组，图标 + 说明，拉开层次 -->
    <section class="form-card" v-loading="loading">
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        class="shop-form"
      >
        <div
          v-for="f in fields"
          :key="f.key"
          class="field-row"
          :class="{ 'field-row--wide': f.textarea }"
        >
          <div class="field-icon">
            <el-icon><component :is="f.icon" /></el-icon>
          </div>
          <div class="field-body">
            <el-form-item :prop="f.key" class="field-item">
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
                :rows="3"
                maxlength="255"
                show-word-limit
                :placeholder="f.placeholder"
                class="field-input"
              />
            </el-form-item>
            <p class="field-tip">{{ f.tip }}</p>
          </div>
        </div>

        <!-- 店铺地址：省市两级联动 + 详细地址，单独一行渲染（不再是一个自由文本框） -->
        <div class="field-row field-row--wide">
          <div class="field-icon">
            <el-icon><Location /></el-icon>
          </div>
          <div class="field-body">
            <div class="field-regions">
              <el-select
                v-model="shopAddress.province"
                placeholder="选择省份"
                clearable
                filterable
                class="region-select"
                @change="onProvinceChange"
              >
                <el-option
                  v-for="p in provinceOptions()"
                  :key="p"
                  :label="p"
                  :value="p"
                />
              </el-select>
              <el-select
                v-model="shopAddress.city"
                placeholder="选择城市"
                clearable
                filterable
                class="region-select"
                :disabled="!shopAddress.province"
              >
                <el-option
                  v-for="c in cityList"
                  :key="c"
                  :label="c"
                  :value="c"
                />
              </el-select>
            </div>

            <!-- 高德选点：直接在地图上点门店位置，顺带回填省市区与详细地址 -->
            <div class="field-geo">
              <el-button
                v-if="AMAP_ENABLED"
                :icon="Location"
                @click="mapVisible = true"
              >
                在地图上定位
              </el-button>
              <span v-if="hasCoords" class="geo-text">
                已定位：{{ Number(coords.latitude).toFixed(6) }},
                {{ Number(coords.longitude).toFixed(6) }}
              </span>
              <span v-else-if="!AMAP_ENABLED" class="geo-hint">
                未配置高德 Key（src/config/amap.js），只能手动选择省市
              </span>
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
              class="field-input field-input--full"
            />
            <p class="field-tip">
              选填，方便顾客线下找店。填了就要三件套齐全，省市来自标准行政区划下拉，买家端店铺页按「省 + 市 + 详细地址」拼出完整地址。
            </p>
          </div>
        </div>

        <div class="form-footer">
          <el-button
            type="primary"
            class="save-btn"
            :loading="saving"
            :icon="CircleCheck"
            @click="save"
          >
            保存店铺信息
          </el-button>
          <span class="footer-hint">保存后立即同步到店铺展示，未保存的改动不会生效</span>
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
}

/* ---------- 头图横幅 ---------- */
.hero {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 26px 28px;
  color: #fff;
  background: linear-gradient(135deg, #2f80ed 0%, #1f6fd9 60%, #3aa0ff 100%);
  border-radius: 18px;
  box-shadow: 0 10px 28px rgba(47, 128, 237, 0.28);
}

.hero-blur {
  position: absolute;
  top: -40px;
  right: -30px;
  width: 220px;
  height: 220px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.22), transparent 70%);
  pointer-events: none;
}

.hero-icon {
  flex: none;
  width: 62px;
  height: 62px;
  display: grid;
  place-items: center;
  border-radius: 18px;
  font-size: 30px;
  color: #2f80ed;
  background: #fff;
  box-shadow: 0 8px 18px rgba(0, 40, 90, 0.24);
}

.hero-text {
  flex: 1;
  min-width: 0;
}

.hero-title {
  margin: 0 0 6px;
  font-size: calc(24px * var(--fs-scale));
  font-weight: 800;
  letter-spacing: 0.2px;
}

.hero-sub {
  margin: 0;
  max-width: 640px;
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.7;
  color: rgba(255, 255, 255, 0.85);
}

.hero-badge {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.hero-name {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: calc(13px * var(--fs-scale));
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
}

.hero-save {
  border: none;
  border-radius: 10px;
  font-weight: 700;
  background: #fff;
  color: #2f80ed;
}
.hero-save:hover,
.hero-save:focus {
  background: #f2f7ff;
  color: #1e6bd6;
}

/* ---------- 表单卡片 ---------- */
.form-card {
  padding: 10px 26px 24px;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 2px 14px rgba(15, 41, 77, 0.06);
}

.shop-form {
  max-width: 760px;
}

.field-row {
  display: flex;
  gap: 16px;
  padding: 22px 0;
  border-bottom: 1px dashed #eef2f7;
}
.field-row:first-child {
  padding-top: 26px;
}
.field-row:last-of-type {
  border-bottom: none;
}

.field-icon {
  flex: none;
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  font-size: 19px;
  color: var(--c-brand);
  background: var(--c-brand-50);
  border: 1px solid var(--c-brand-100);
}

.field-body {
  flex: 1;
  min-width: 0;
}

.field-item {
  margin-bottom: 8px;
}

.field-input {
  max-width: 520px;
}

.field-input--full {
  max-width: 640px;
  margin-top: 10px;
}

.field-regions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.field-geo {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 12px;
}

.geo-text {
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--c-brand);
}

.geo-hint {
  font-size: calc(12.5px * var(--fs-scale));
  color: #a4b0c0;
}

.geo-clear {
  font-size: calc(12.5px * var(--fs-scale));
}

.region-select {
  width: calc(180px * var(--fs-scale));
}

.field-tip {
  margin: 0;
  font-size: calc(12.5px * var(--fs-scale));
  color: #93a3b8;
  line-height: 1.6;
}

/* ---------- 底部保存 ---------- */
.form-footer {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 22px 0 4px 58px;
}

.save-btn {
  height: 40px;
  padding: 0 30px;
  border: none;
  border-radius: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  background: linear-gradient(135deg, var(--c-brand-bright), var(--c-brand));
  box-shadow: 0 8px 18px var(--c-brand-ring);
}

.footer-hint {
  font-size: calc(12.5px * var(--fs-scale));
  color: #a4b0c0;
}

@media (max-width: 640px) {
  .hero {
    flex-wrap: wrap;
    padding: 20px;
  }
  .hero-badge {
    width: 100%;
    align-items: flex-start;
    flex-direction: row;
    justify-content: space-between;
  }
  .form-footer {
    padding-left: 0;
    flex-wrap: wrap;
  }
}
</style>