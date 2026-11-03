<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Delete } from '@element-plus/icons-vue'
import { getHomeSettings, updateHomeSettings } from '@/api/homeSettings'
import { getProductList } from '@/api/product'
import { uploadImage } from '@/api/product'
import { resolveImage } from '@/utils/image'

const STORAGE_KEY = 'mallHomePromotionSettings'

const createDefaults = () => ({
  hot: { enabled: true, productIds: [] },
  new: { enabled: true, productIds: [], days: 7 },
  // 限时秒杀由独立页面（商品管理 → 限时秒杀）按场次管理，这一页只原样透传。
  // 默认给空场次而不是老的单场字段：万一真的带着空配置提交，后端会明确报
  // 「至少保留一个秒杀场次」，而不是按老结构悄悄把多场覆盖成一场。
  sale: { enabled: true, sessions: [] },
  carousel: []
})

const settings = reactive(createDefaults())
const products = ref([])
const loading = ref(false)
const saving = ref(false)

const applySettings = (source) => {
  for (const key of ['hot', 'new', 'sale', 'carousel']) {
    if (source?.[key] && typeof source[key] === 'object') {
      Object.assign(settings[key], source[key])
    }
  }
}

// ===== 轮播图（第 04 版块） =====
const uploadingCarousel = ref(false)

const addCarousel = () => {
  settings.carousel.push({
    image: '',
    link: '',
    alt: '',
    sort: settings.carousel.length,
    enabled: true
  })
}

const removeCarousel = (index) => {
  settings.carousel.splice(index, 1)
}

// 单图上传：走通用上传接口拿到绝对 URL 写回该项（before-upload 返回 false，禁止 el-upload 自动提交）
const uploadCarouselImage = async (file, index) => {
  if (!file?.type?.startsWith('image/')) {
    ElMessage.warning('请选择图片文件')
    return false
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.warning('图片大小不能超过 5MB')
    return false
  }
  uploadingCarousel.value = true
  try {
    const formData = new FormData()
    formData.append('file', file)
    const res = await uploadImage(formData)
    const url = res?.url || res
    if (url) settings.carousel[index].image = url
    ElMessage.success('图片上传成功')
  } catch {
    // 请求拦截器负责显示失败原因。
  } finally {
    uploadingCarousel.value = false
  }
  return false
}

const loadSettings = async () => {
  try {
    const result = await getHomeSettings()
    applySettings(result?.settings)

    if (!result?.configured) {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
      if (saved && typeof saved === 'object') {
        applySettings(saved)
        await updateHomeSettings(settings)
        localStorage.removeItem(STORAGE_KEY)
      }
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // 请求拦截器会显示 API 错误，保留本机草稿以便之后重试迁移。
  }
}

const loadProducts = async () => {
  loading.value = true
  try {
    const result = await getProductList({ page: 1, pageSize: 200, status: 'on' })
    products.value = Array.isArray(result?.list) ? result.list : []
  } finally {
    loading.value = false
  }
}

const saveSettings = async () => {
  saving.value = true
  try {
    const result = await updateHomeSettings(settings)
    applySettings(result?.settings)
    localStorage.removeItem(STORAGE_KEY)
    ElMessage.success('首页运营配置已同步')
  } catch {
    // 请求拦截器负责显示保存失败原因。
  } finally {
    saving.value = false
  }
}

const resetSettings = async () => {
  saving.value = true
  try {
    // 恢复默认只作用于热销/新品/轮播；限时秒杀由独立页面管理，这里原样保留
    const defaults = createDefaults()
    defaults.sale = { ...settings.sale }
    const result = await updateHomeSettings(defaults)
    applySettings(result?.settings || createDefaults())
    localStorage.removeItem(STORAGE_KEY)
    ElMessage.success('已恢复并同步默认配置')
  } catch {
    // 请求拦截器负责显示保存失败原因。
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  loadSettings()
  loadProducts()
})
</script>

<template>
  <div class="home-settings-page">
    <header class="page-heading">
      <div>
        <p class="eyebrow">商品管理 / 首页运营</p>
        <h1>首页活动版块</h1>
        <p class="page-description">安排用户端首页的热销、新品与轮播图内容（限时秒杀见独立页面）</p>
      </div>
      <div class="heading-actions">
        <el-button @click="resetSettings">恢复默认</el-button>
        <el-button type="primary" :loading="saving" @click="saveSettings">保存并同步</el-button>
      </div>
    </header>

    <el-alert
      class="draft-notice"
      title="配置通过服务端同步到用户端首页"
      description="保存后，管理端与商城首页共享同一份配置；旧的本机草稿会在首次连接时自动迁移。"
      type="success"
      :closable="false"
      show-icon
    />

    <div class="promotion-list" v-loading="loading">
      <section class="promotion-section">
        <div class="section-heading">
          <div class="section-title-wrap">
            <span class="section-index">01</span>
            <div>
              <h2>热销榜</h2>
              <p>设置首页热销版展示的商品</p>
            </div>
          </div>
          <el-switch v-model="settings.hot.enabled" active-text="展示" inactive-text="隐藏" />
        </div>
        <el-form label-position="top">
          <el-form-item label="指定商品">
            <el-select
              v-model="settings.hot.productIds"
              multiple
              filterable
              clearable
              collapse-tags
              collapse-tags-tooltip
              placeholder="不选择时由系统按实际销量展示"
              class="product-select"
            >
              <el-option
                v-for="product in products"
                :key="product.id"
                :label="`${product.name}（${product.productId || product.id}）`"
                :value="product.id"
              />
            </el-select>
          </el-form-item>
        </el-form>
      </section>

      <section class="promotion-section">
        <div class="section-heading">
          <div class="section-title-wrap">
            <span class="section-index">02</span>
            <div>
              <h2>新品发售</h2>
              <p>设置新品版块和新品统计周期</p>
            </div>
          </div>
          <el-switch v-model="settings.new.enabled" active-text="展示" inactive-text="隐藏" />
        </div>
        <el-form label-position="top" class="inline-fields">
          <el-form-item label="指定商品" class="product-field">
            <el-select
              v-model="settings.new.productIds"
              multiple
              filterable
              clearable
              collapse-tags
              collapse-tags-tooltip
              placeholder="不选择时按最新上架时间展示"
              class="product-select"
            >
              <el-option
                v-for="product in products"
                :key="product.id"
                :label="`${product.name}（${product.productId || product.id}）`"
                :value="product.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="新品统计周期">
            <el-input-number v-model="settings.new.days" :min="1" :max="90" />
            <span class="field-suffix">天</span>
          </el-form-item>
        </el-form>
      </section>

      <section class="promotion-section">
        <div class="section-heading">
          <div class="section-title-wrap">
            <span class="section-index">03</span>
            <div>
              <h2>轮播图</h2>
              <p>管理商城首页顶部的轮播横幅</p>
            </div>
          </div>
          <el-button type="primary" plain :icon="Plus" @click="addCarousel">
            添加轮播图
          </el-button>
        </div>

        <div v-if="settings.carousel.length" class="carousel-list">
          <div v-for="(item, i) in settings.carousel" :key="i" class="carousel-row">
            <div class="carousel-thumb">
              <img v-if="item.image" :src="resolveImage(item.image)" alt="" />
              <span v-else class="carousel-thumb-empty">无图</span>
            </div>
            <el-upload
              :show-file-list="false"
              :before-upload="(f) => uploadCarouselImage(f, i)"
              accept="image/*"
              :disabled="uploadingCarousel"
            >
              <el-button size="small" :loading="uploadingCarousel">
                {{ item.image ? '换图' : '上传' }}
              </el-button>
            </el-upload>
            <el-input v-model="item.alt" placeholder="标题（alt）" class="carousel-alt" />
            <el-input v-model="item.link" placeholder="跳转链接（可选）" class="carousel-link" />
            <el-switch v-model="item.enabled" active-text="展示" inactive-text="隐藏" />
            <el-input-number
              v-model="item.sort"
              :min="0"
              :controls="false"
              size="small"
              placeholder="顺序"
              class="carousel-sort"
            />
            <el-button type="danger" link :icon="Delete" @click="removeCarousel(i)">
              删除
            </el-button>
          </div>
        </div>
        <p v-else class="carousel-empty">还没有轮播图，点击「添加轮播图」开始配置</p>
      </section>

      <footer class="page-footer">
        <span>在售商品 {{ products.length }} 件</span>
        <div class="heading-actions">
          <el-button @click="resetSettings">恢复默认</el-button>
          <el-button type="primary" :loading="saving" @click="saveSettings">保存并同步</el-button>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.home-settings-page {
  max-width: 1100px;
  margin: 0 auto;
  color: #172b3a;
}

.page-heading,
.heading-actions,
.section-heading,
.section-title-wrap,
.page-footer,
.time-fields {
  display: flex;
  align-items: center;
}

.page-heading,
.section-heading,
.page-footer {
  justify-content: space-between;
}

.page-heading {
  gap: 24px;
  margin-bottom: 22px;
}

.eyebrow {
  margin: 0 0 8px;
  color: #648092;
  font-size: 13px;
}

h1,
h2,
p {
  margin-top: 0;
}

h1 {
  margin-bottom: 7px;
  font-size: 26px;
  line-height: 1.25;
}

.page-description,
.section-title-wrap p {
  margin-bottom: 0;
  color: #738694;
  font-size: 14px;
}

.heading-actions {
  gap: 10px;
  flex-shrink: 0;
}

.draft-notice {
  margin-bottom: 18px;
}

.promotion-list {
  display: grid;
  gap: 14px;
}

.promotion-section {
  padding: 22px 24px 8px;
  background: #fff;
  border: 1px solid #e4ebee;
  border-radius: 6px;
}

.section-heading {
  gap: 20px;
  margin-bottom: 20px;
}

.section-title-wrap {
  gap: 14px;
}

.section-index {
  color: #168a82;
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

h2 {
  margin-bottom: 5px;
  font-size: 17px;
}

.section-title-wrap p {
  font-size: 13px;
}

.product-select {
  width: min(100%, 620px);
}

.inline-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 24px;
}

.product-field {
  flex: 1 1 420px;
}

.field-suffix {
  margin-left: 8px;
  color: #647886;
}

.time-fields {
  flex-wrap: wrap;
  gap: 12px;
}

.time-fields :deep(.el-date-editor) {
  width: 170px;
}

.time-separator {
  padding-top: 38px;
  color: #738694;
}

/* ---------- 轮播图（第 04 版块） ---------- */
.carousel-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 14px;
}

.carousel-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid #eef1f4;
  border-radius: 6px;
  background: #fafbfc;
}

.carousel-thumb {
  flex: none;
  width: 96px;
  height: 48px;
  border-radius: 4px;
  overflow: hidden;
  background: #eef1f4;
  display: grid;
  place-items: center;
}

.carousel-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.carousel-thumb-empty {
  color: #93a1ad;
  font-size: 12px;
}

.carousel-alt {
  flex: 1 1 140px;
  min-width: 120px;
}

.carousel-link {
  flex: 1 1 200px;
  min-width: 160px;
}

.carousel-sort {
  width: 68px;
}

.carousel-empty {
  color: #93a1ad;
  font-size: 13px;
  padding: 8px 0 16px;
}

.page-footer {
  min-height: 58px;
  padding: 0 2px;
  color: #738694;
  font-size: 13px;
}

@media (max-width: 640px) {
  .page-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .promotion-section {
    padding: 18px 16px 4px;
  }

  .section-heading {
    align-items: flex-start;
  }

  .section-heading :deep(.el-switch) {
    flex-shrink: 0;
  }

  .page-footer {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
    padding: 14px 0;
  }
}
</style>
