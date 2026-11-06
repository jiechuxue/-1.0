<script lang="js" setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  getMerchantApplicationList,
  getMerchantApplicationDetail,
  reviewMerchantApplication
} from '@/api/merchantApplication'
import { Search, Refresh, View, CopyDocument, InfoFilled } from '@element-plus/icons-vue'
import { formatTime } from '@/utils/format'
import { resolveUserNames } from '@/utils/userNames'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'
import SubPage from '@/components/SubPage.vue'
import { useSubPage } from '@/composables/useSubPage'

// 详情 / 审核是同一路由下的一层页面（?panel=detail|review&id=xx），不再是弹窗
const { panel, panelId, openPanel, switchPanel, closePanel } = useSubPage()

/* ========== 口径字典（与后端 merchant-applications 的 status 一一对应） ========== */
const STATUS_LABEL = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回'
}
const STATUS_TAG = { pending: 'warning', approved: 'success', rejected: 'danger' }

const statusLabel = (s) => STATUS_LABEL[s] || s || '—'
const statusTag = (s) => STATUS_TAG[s] || 'info'

/* ========== 查询参数 ========== */
const queryParams = reactive({
  keyword: '',
  status: '',
  page: 1,
  pageSize: loadPageSize()
})

/* ========== 表格数据 ========== */
const tableData = ref([])
const total = ref(0)
const loading = ref(false)

const fetchList = async () => {
  loading.value = true
  try {
    // 空筛选整条剔除，别把空串发给后端
    const params = { ...queryParams }
    if (!params.keyword) delete params.keyword
    if (!params.status) delete params.status
    const res = await getMerchantApplicationList(params)
    tableData.value = res?.list || []
    total.value = res?.total || 0
  } catch (e) {
    // 错误提示已由响应拦截器统一处理
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  queryParams.page = 1
  fetchList()
}

const handleReset = () => {
  queryParams.keyword = ''
  queryParams.status = ''
  queryParams.page = 1
  fetchList()
}

const handleSizeChange = (size) => {
  queryParams.pageSize = size
  queryParams.page = 1
  savePageSize(size)
  fetchList()
}

const handleCurrentChange = (page) => {
  queryParams.page = page
  fetchList()
}

/* ========== 复制注册码 ==========
   非 https / 浏览器不给 clipboard 权限时降级到 execCommand，
   免得管理员在这里点了半天没反应 */
const copyText = async (text, tip = '已复制') => {
  if (!text) return
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
    } else {
      const input = document.createElement('textarea')
      input.value = text
      input.style.position = 'fixed'
      input.style.opacity = '0'
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
    }
    ElMessage.success(`${tip}：${text}`)
  } catch (e) {
    ElMessage.warning('复制失败，请手动选中复制')
  }
}

/* ========== 详情 ========== */
const detailData = ref(null)
const detailLoading = ref(false)
/** 审核人姓名（实体只存 reviewedBy，名字要现查） */
const reviewerName = ref('')
/** 注册码核销账号的姓名（实体只存 codeUsedByUserId） */
const codeUsedByName = ref('')

const router = useRouter()

/** 详情页 → 品牌管理：带上品牌名做关键词筛选 */
const goBrands = () => {
  router.push({
    path: '/admin/brands',
    query: { keyword: detailData.value?.brandName || '' }
  })
}

const loadDetail = async (id, fallback = null) => {
  if (fallback) detailData.value = { ...fallback }
  detailLoading.value = true
  try {
    const res = await getMerchantApplicationDetail(id)
    if (res) detailData.value = { ...(fallback || {}), ...res }
  } catch (e) {
    // 详情拉取失败就沿用列表快照，不打断查看
  } finally {
    detailLoading.value = false
  }
  // 审核人 / 核销账号只存了 id，补一次名字解析（查不到就由模板退回显示 ID）
  reviewerName.value = ''
  codeUsedByName.value = ''
  const map = await resolveUserNames([
    detailData.value?.reviewedBy,
    detailData.value?.codeUsedByUserId
  ])
  reviewerName.value = map.get(Number(detailData.value?.reviewedBy)) || ''
  codeUsedByName.value = map.get(Number(detailData.value?.codeUsedByUserId)) || ''
}

const handleView = (row) => {
  detailData.value = { ...row }
  openPanel('detail', { id: row.id })
  loadDetail(row.id, row)
}

/* 注册码的使用情况：未使用 → 可引导申请人去注册；已使用 → 显示是谁用掉的 */
const codeUsedText = computed(() => {
  const r = detailData.value
  if (!r?.grantedCode) return ''
  if (!r.codeUsedAt) return '尚未使用'
  const who = r.codeUsedByUserId
    ? codeUsedByName.value
      ? `${codeUsedByName.value}（账号 #${r.codeUsedByUserId}）`
      : `账号 #${r.codeUsedByUserId}`
    : '某账号'
  return `已由 ${who} 于 ${formatTime(r.codeUsedAt)} 完成注册`
})

/* ========== 审核进度时间线 ========== */
const timeline = computed(() => {
  const r = detailData.value
  if (!r) return []
  const items = [
    {
      title: '提交入驻申请',
      time: formatTime(r.createdAt),
      desc: `${r.applicantName || r.username || '申请人'} 提交了「${r.shopName || '—'}」的开店资料`
    }
  ]
  if (r.status === 'pending') {
    items.push({ title: '等待管理员审核', time: '—', desc: '审核通过后会生成一次性商家注册码', pending: true })
  } else {
    items.push({
      title: statusLabel(r.status),
      time: formatTime(r.reviewedAt),
      desc: r.reviewRemark || ''
    })
    if (r.grantedCode) {
      items.push({
        title: '生成专属注册码',
        time: formatTime(r.reviewedAt),
        desc: `${r.grantedCode}（${codeUsedText.value}）`
      })
    }
  }
  return items
})

/* ========== 审核 ========== */
const reviewing = ref(false)
const reviewFormRef = ref()
const reviewForm = reactive({
  id: null,
  applicationNo: '',
  shopName: '',
  action: 'approve',
  remark: ''
})

const reviewRules = {
  remark: [
    {
      // 通过时备注选填（给申请人的说明），驳回时是必填（申请人得知道为什么）
      validator: (_rule, value, callback) => {
        if (reviewForm.action === 'reject' && !String(value || '').trim()) {
          return callback(new Error('驳回时必须填写理由，申请人需要知道原因'))
        }
        return callback()
      }
    }
  ]
}

const openReview = (row, action) => {
  reviewForm.id = row.id
  reviewForm.applicationNo = row.applicationNo
  reviewForm.shopName = row.shopName
  reviewForm.action = action
  reviewForm.remark = ''
  // 审核总是从详情页进来，完成后也回详情
  switchPanel('review', { id: row.id })
  reviewFormRef.value?.clearValidate?.()
}

/** 弹窗里切换「通过 / 驳回」时，校验提示要跟着换，重新校验一次备注框 */
const onActionChange = () => {
  reviewFormRef.value?.validateField?.('remark').catch(() => {})
}

const submitReview = async () => {
  const valid = await reviewFormRef.value?.validate().catch(() => false)
  if (!valid || reviewing.value) return

  reviewing.value = true
  try {
    const res = await reviewMerchantApplication(reviewForm.id, {
      action: reviewForm.action,
      // 空串不发给后端：后端 @IsOptional + @Transform 已兜底，前端也保持干净
      remark: reviewForm.remark.trim() || undefined
    })
    if (reviewForm.action === 'approve') {
      ElMessage.success(`已通过审核，专属注册码：${res?.grantedCode || '—'}`)
    } else {
      ElMessage.success('已驳回该申请')
    }
    await fetchList()
    // 详情页存着同一条就同步刷新，免得还显示「待审核」和旧按钮
    if (detailData.value?.id === reviewForm.id) {
      const fresh = await getMerchantApplicationDetail(reviewForm.id).catch(() => null)
      if (fresh) detailData.value = { ...detailData.value, ...fresh }
    }
    await switchPanel('detail', { id: reviewForm.id })
  } catch (e) {
    // 错误提示已由响应拦截器统一处理
  } finally {
    reviewing.value = false
  }
}

// 直接刷新 / 外部链接进来时按 id 复原（审核页先把店铺名与单号取回来当抬头）
const restorePanel = async () => {
  if (!panelId.value) return
  await loadDetail(panelId.value)
  if (panel.value === 'review' && detailData.value) {
    reviewForm.id = detailData.value.id
    reviewForm.applicationNo = detailData.value.applicationNo || ''
    reviewForm.shopName = detailData.value.shopName || ''
    reviewForm.action = 'approve'
    reviewForm.remark = ''
  }
}

onMounted(() => {
  fetchList()
  restorePanel()
})
</script>

<template>
  <div class="applications-page">
    <!-- 搜索筛选栏 -->
    <div v-show="!panel" class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="关键词">
          <el-input
            v-model="queryParams.keyword"
            placeholder="申请单号 / 店铺 / 联系人 / 电话"
            clearable
            style="width: 240px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="queryParams.status" placeholder="全部" clearable style="width: 140px">
            <el-option label="待审核" value="pending" />
            <el-option label="已通过" value="approved" />
            <el-option label="已驳回" value="rejected" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" @click="handleSearch">搜索</el-button>
          <el-button :icon="Refresh" @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 数据表格 -->
    <div v-show="!panel" class="table-panel">
      <div class="panel-header">
        <span class="panel-title">商家入驻申请</span>
        <div class="total-chip">申请总数 <b>{{ total }}</b> 条</div>
      </div>
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        style="width: 100%"
        empty-text="暂无入驻申请"
      >
        <el-table-column prop="applicationNo" label="申请单号" min-width="140" show-overflow-tooltip />
        <el-table-column prop="shopName" label="店铺名称" min-width="120" show-overflow-tooltip />
        <el-table-column label="申请人" min-width="100" show-overflow-tooltip>
          <template #default="{ row }">
            <span>{{ row.applicantName || row.username || `用户#${row.userId}` }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="contactName" label="联系人" min-width="80" show-overflow-tooltip />
        <el-table-column prop="creditCode" label="信用代码" min-width="170" show-overflow-tooltip />
        <el-table-column prop="phone" label="联系电话" min-width="115" show-overflow-tooltip />
        <el-table-column prop="category" label="主营类目" min-width="90" show-overflow-tooltip />
        <el-table-column label="状态" min-width="80" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTag(row.status)" effect="light" size="small">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="申请时间" min-width="150">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right" align="center">
          <template #default="{ row }">
            <el-button type="primary" link :icon="View" @click="handleView(row)">详情</el-button>
            <el-button
              v-if="row.status === 'pending'"
              type="success"
              link
              @click="openReview(row, 'approve')"
            >
              审核
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-wrap">
        <el-pagination
          v-model:current-page="queryParams.page"
          v-model:page-size="queryParams.pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>

    <!-- 入驻申请详情（整页，不再是弹窗） -->
    <SubPage
      v-if="panel === 'detail'"
      title="入驻申请详情"
      :subtitle="`申请单号：${detailData?.applicationNo || '—'}`"
      :loading="detailLoading"
      @back="closePanel"
    >
      <template #badge>
        <el-tag v-if="detailData" :type="statusTag(detailData.status)" effect="light" size="small">
          {{ statusLabel(detailData.status) }}
        </el-tag>
      </template>

      <div v-if="detailData" class="detail-body">
        <!-- 店铺 + 状态概览 -->
        <div class="hero-card">
          <div class="hero-left">
            <span class="hero-label">申请店铺</span>
            <span class="hero-status">{{ detailData.shopName || '—' }}</span>
          </div>
          <div class="hero-amount">
            <span class="hero-amount-label">提交时间</span>
            <span class="hero-amount-value is-muted">{{ formatTime(detailData.createdAt) }}</span>
          </div>
        </div>

        <!-- ① 申请信息 -->
        <div class="detail-section-title">申请信息</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="申请单号" :span="2">
            <span class="mono-text">{{ detailData.applicationNo || '—' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="店铺名称" :span="2">{{ detailData.shopName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="信用代码">
            <span v-if="detailData.creditCode" class="mono-text">{{ detailData.creditCode }}</span>
            <span v-else class="muted-text">未填写</span>
          </el-descriptions-item>
          <el-descriptions-item label="联系人">{{ detailData.contactName || '—' }}</el-descriptions-item>
          <el-descriptions-item v-if="detailData.realName" label="实名">{{ detailData.realName }}</el-descriptions-item>
          <el-descriptions-item label="店铺地址" :span="2">
            <span v-if="detailData.shopAddress">{{ detailData.shopAddress }}</span>
            <span v-else class="muted-text">未填写</span>
          </el-descriptions-item>
          <el-descriptions-item label="联系电话">{{ detailData.phone || '—' }}</el-descriptions-item>
          <el-descriptions-item label="主营类目">{{ detailData.category || '—' }}</el-descriptions-item>
          <el-descriptions-item label="申请时间" :span="2">{{ formatTime(detailData.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="营业执照" :span="2">
            <el-image
              v-if="detailData.businessLicense"
              :src="detailData.businessLicense"
              :preview-src-list="[detailData.businessLicense]"
              fit="cover"
              class="license-thumb"
              preview-teleported
            />
            <span v-else class="muted-text">未上传</span>
          </el-descriptions-item>
          <el-descriptions-item label="身份证照片" :span="2">
            <el-image
              v-if="detailData.idCardImage"
              :src="detailData.idCardImage"
              :preview-src-list="[detailData.idCardImage]"
              fit="cover"
              class="license-thumb"
              preview-teleported
            />
            <span v-else class="muted-text">未上传</span>
          </el-descriptions-item>
          <el-descriptions-item label="人脸照片" :span="2">
            <el-image
              v-if="detailData.faceImage"
              :src="detailData.faceImage"
              :preview-src-list="[detailData.faceImage]"
              fit="cover"
              class="license-thumb"
              preview-teleported
            />
            <span v-else class="muted-text">未上传</span>
          </el-descriptions-item>
          <el-descriptions-item label="店铺简介" :span="2">
            <span v-if="detailData.intro">{{ detailData.intro }}</span>
            <span v-else class="muted-text">未填写</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- ② 品牌认证申请（选填）：材料图片可直接预览，文档给下载链接 -->
        <template v-if="detailData.brandName">
          <div class="detail-section-title">
            品牌认证申请
            <span class="muted-text section-note">审核结果同步至「品牌管理」</span>
          </div>
          <el-descriptions :column="2" border class="detail-desc">
            <el-descriptions-item label="品牌名称" :span="2">{{ detailData.brandName }}</el-descriptions-item>
            <el-descriptions-item label="品牌审核状态">
              <el-tag
                v-if="detailData.brandStatus"
                size="small"
                :type="statusTag(detailData.brandStatus)"
              >
                {{ statusLabel(detailData.brandStatus) }}
              </el-tag>
              <span v-else class="muted-text">跟随本申请审核</span>
            </el-descriptions-item>
            <el-descriptions-item label="品牌记录">
              <el-link
                v-if="detailData.brandId"
                type="primary"
                :underline="false"
                @click="goBrands"
              >
                查看品牌管理 #{{ detailData.brandId }}
              </el-link>
              <span v-else class="muted-text">未生成</span>
            </el-descriptions-item>
            <el-descriptions-item label="认证材料" :span="2">
              <el-image
                v-if="detailData.brandAuthFile && detailData.brandAuthFileType === 'image'"
                :src="detailData.brandAuthFile"
                :preview-src-list="[detailData.brandAuthFile]"
                fit="cover"
                class="license-thumb"
                preview-teleported
              />
              <el-link
                v-else-if="detailData.brandAuthFile"
                type="primary"
                :href="detailData.brandAuthFile"
                target="_blank"
                rel="noopener"
              >
                查看 / 下载材料
              </el-link>
              <span v-else class="muted-text">未上传</span>
            </el-descriptions-item>
          </el-descriptions>
        </template>

        <!-- ③ 申请账号 -->
        <div class="detail-section-title">申请账号</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="申请人">
            {{ detailData.applicantName || detailData.username || `用户#${detailData.userId}` }}
          </el-descriptions-item>
          <el-descriptions-item label="账号">
            <span class="mono-text">@{{ detailData.username || '—' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="用户ID">{{ detailData.userId ?? '—' }}</el-descriptions-item>
        </el-descriptions>

        <!-- ③ 商家注册码（通过后才有） -->
        <template v-if="detailData.grantedCode">
          <div class="detail-section-title">商家注册码</div>
          <div class="code-block">
            <div class="code-main">
              <span class="code-value">{{ detailData.grantedCode }}</span>
              <el-button
                type="primary"
                link
                :icon="CopyDocument"
                @click="copyText(detailData.grantedCode, '注册码已复制')"
              >
                复制
              </el-button>
            </div>
            <p class="code-hint">
              一次性专属码：申请人在商家端登录页用提交申请时的账号登录，系统识别到申请后只需填入该码即可开通商家账号，开通后自动失效。
            </p>
            <p class="code-used" :class="{ 'is-used': !!detailData.codeUsedAt }">{{ codeUsedText }}</p>
          </div>
        </template>

        <!-- ④ 审核信息 -->
        <div class="detail-section-title">审核信息</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="审核状态">{{ statusLabel(detailData.status) }}</el-descriptions-item>
          <el-descriptions-item label="审核时间">{{ formatTime(detailData.reviewedAt) }}</el-descriptions-item>
          <el-descriptions-item label="审核人">
            <template v-if="detailData.reviewedBy">
              <span v-if="reviewerName">{{ reviewerName }}</span>
              <span v-else class="muted-text">ID {{ detailData.reviewedBy }}</span>
            </template>
            <span v-else class="muted-text">{{ detailData.status === 'pending' ? '尚未审核' : '未记录' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="审核备注">
            <span v-if="detailData.reviewRemark">{{ detailData.reviewRemark }}</span>
            <span v-else class="muted-text">{{ detailData.status === 'pending' ? '尚未审核' : '无' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="最后更新">{{ formatTime(detailData.updatedAt) }}</el-descriptions-item>
        </el-descriptions>

        <!-- ⑤ 申请进度 -->
        <div class="detail-section-title">申请进度</div>
        <ul class="timeline">
          <li v-for="(item, i) in timeline" :key="i" :class="{ waiting: item.pending }">
            <span class="tl-dot"></span>
            <div class="tl-main">
              <span class="tl-title">{{ item.title }}</span>
              <span class="tl-time">{{ item.time }}</span>
              <p v-if="item.desc" class="tl-desc">{{ item.desc }}</p>
            </div>
          </li>
        </ul>

        <div v-if="detailData.status === 'pending'" class="review-tip">
          <el-icon class="review-icon"><InfoFilled /></el-icon>
          <div>
            <p class="review-main">通过后系统会自动生成专属商家注册码，申请人凭码到商家端登录页完成开通。</p>
            <p class="review-sub">开通时会新建独立商家账号并与原用户账号绑定，原账号仍可正常登录用户端。</p>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="closePanel">返回列表</el-button>
        <template v-if="detailData?.status === 'pending'">
          <el-button type="danger" plain @click="openReview(detailData, 'reject')">驳回</el-button>
          <el-button type="primary" @click="openReview(detailData, 'approve')">通过并生成注册码</el-button>
        </template>
      </template>
    </SubPage>

    <!-- 审核入驻申请（整页） -->
    <SubPage
      v-if="panel === 'review'"
      title="审核入驻申请"
      :subtitle="`${reviewForm.shopName} · ${reviewForm.applicationNo}`"
      @back="switchPanel('detail', { id: reviewForm.id })"
    >
      <el-form
        ref="reviewFormRef"
        :model="reviewForm"
        :rules="reviewRules"
        label-width="88px"
        class="review-form"
      >
        <el-form-item label="审核结果">
          <el-radio-group v-model="reviewForm.action" @change="onActionChange">
            <el-radio-button value="approve">通过</el-radio-button>
            <el-radio-button value="reject">驳回</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="审核备注" prop="remark">
          <el-input
            v-model="reviewForm.remark"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            :placeholder="
              reviewForm.action === 'reject'
                ? '请填写驳回理由（会展示给申请人）'
                : '选填：给申请人的说明'
            "
          />
        </el-form-item>
      </el-form>

      <div class="review-notice" :class="{ 'is-danger': reviewForm.action === 'reject' }">
        {{ reviewForm.action === 'reject'
          ? '驳回后申请人可修改资料重新提交；本条申请将不再受理。'
          : '通过后会生成一次性专属商家注册码，申请人凭码到商家端注册开店。' }}
      </div>

      <template #footer>
        <el-button @click="switchPanel('detail', { id: reviewForm.id })">取消</el-button>
        <el-button
          :type="reviewForm.action === 'reject' ? 'danger' : 'primary'"
          :loading="reviewing"
          @click="submitReview"
        >
          {{ reviewForm.action === 'reject' ? '确认驳回' : '确认通过' }}
        </el-button>
      </template>
    </SubPage>
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供 */
.applications-page {
  box-sizing: border-box;
}

.search-bar {
  background: #fff;
  border-radius: 12px;
  padding: 18px 20px 2px 20px;
  margin-bottom: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.search-form .el-form-item {
  margin-bottom: 16px;
}

.table-panel {
  background: #fff;
  border-radius: 12px;
  padding: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid #f0f0f0;
}

.panel-title {
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: var(--app-text);
}
:deep(.el-table) {
  border-radius: 8px;
  overflow: hidden;
}

:deep(.el-table th) {
  background: #fafafa;
  color: #606266;
  font-weight: 600;
}

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

/* ===== 详情（整页） ===== */
.detail-body {
  min-width: 0;
}

.hero-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 18px;
  margin-bottom: 16px;
  border-radius: 10px;
  background: #f7f9fd;
  border: 1px solid #e8eefb;
}

.hero-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.hero-label {
  color: #909399;
  font-size: var(--app-fs-xs);
}

.hero-status {
  font-size: var(--app-fs-xl);
  font-weight: 700;
  color: #1f2937;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hero-amount {
  text-align: right;
  flex-shrink: 0;
}

.hero-amount-label {
  display: block;
  color: #909399;
  font-size: var(--app-fs-xs);
}

.hero-amount-value {
  margin-top: 2px;
  color: #fa8c16;
  font-size: var(--app-fs-xl);
  font-weight: 700;
}

.hero-amount-value.is-muted {
  color: #606266;
  font-size: var(--app-fs-md);
}

.detail-section-title {
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: #303133;
  margin: 18px 0 12px;
  padding-left: 10px;
  border-left: 3px solid #409eff;
}

.section-note {
  margin-left: 10px;
  font-size: var(--app-fs-xs);
  font-weight: 400;
}

.detail-desc :deep(.el-descriptions__label) {
  width: 96px;
  color: #6b7280;
  font-weight: 500;
  background: #fafbfd;
}

.detail-desc :deep(.el-descriptions__content) {
  color: #303133;
}

/* 注册码块 */
.code-block {
  padding: 14px 16px;
  border-radius: 10px;
  background: #f6f9ff;
  border: 1px solid #dbe8ff;
}

.code-main {
  display: flex;
  align-items: center;
  gap: 12px;
}

.code-value {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: var(--app-fs-xxl);
  font-weight: 700;
  letter-spacing: 2px;
  color: #2563eb;
}

.code-hint {
  margin: 8px 0 0;
  color: #6b7280;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.code-used {
  margin: 6px 0 0;
  color: #16a34a;
  font-size: var(--app-fs-xs);
}

.code-used.is-used {
  color: #909399;
}

/* 时间线 */
.timeline {
  margin: 0;
  padding: 0;
  list-style: none;
}

.timeline li {
  position: relative;
  display: flex;
  gap: 12px;
  padding: 0 0 18px 4px;
}

.timeline li:last-child {
  padding-bottom: 0;
}

.timeline li::before {
  content: '';
  position: absolute;
  left: 7px;
  top: 16px;
  bottom: -2px;
  width: 2px;
  background: #eceef1;
}

.timeline li:last-child::before {
  display: none;
}

.tl-dot {
  flex-shrink: 0;
  width: 12px;
  height: 12px;
  margin-top: 4px;
  border-radius: 50%;
  background: #409eff;
  border: 2px solid #fff;
  box-shadow: 0 0 0 2px rgba(64, 158, 255, 0.25);
  z-index: 1;
}

.timeline li.waiting .tl-dot {
  background: #e6a23c;
  box-shadow: 0 0 0 2px rgba(230, 162, 60, 0.25);
}

.tl-main {
  min-width: 0;
}

.tl-title {
  font-size: var(--app-fs-sm);
  font-weight: 600;
  color: #303133;
}

.timeline li.waiting .tl-title {
  color: #e6a23c;
}

.tl-time {
  margin-left: 8px;
  font-size: var(--app-fs-xs);
  color: #a8abb2;
  font-variant-numeric: tabular-nums;
}

.tl-desc {
  margin: 6px 0 0;
  padding: 8px 11px;
  border-radius: 8px;
  background: #fafafa;
  color: #4b5563;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
  word-break: break-all;
}

/* 待审核说明 */
.review-tip {
  display: flex;
  gap: 8px;
  margin-top: 18px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #fdf8ec;
  border: 1px solid #f5e6c8;
}

.review-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: #e6a23c;
}

.review-main {
  margin: 0;
  color: #8a6d3b;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.review-sub {
  margin: 4px 0 0;
  color: #a08b6a;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

/* 审核弹窗提示条 */
.review-form,
.review-notice {
  max-width: 640px;
}

.review-notice {
  margin-top: 4px;
  padding: 9px 12px;
  border-radius: 8px;
  background: #f6f9ff;
  border: 1px solid #dbe8ff;
  color: #3b6ea5;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.review-notice.is-danger {
  background: #fef0f0;
  border-color: #fbd6d6;
  color: #b4534f;
}

.muted-text {
  color: #a8abb2;
}

.mono-text {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
}

.license-thumb {
  width: 96px;
  height: 96px;
  border-radius: 8px;
  border: 1px solid #e5e7eb;
  cursor: zoom-in;
}

/* 窄屏：概览条收成一列 */
@media (max-width: 768px) {
  .detail-desc :deep(.el-descriptions__body .el-descriptions__table) {
    table-layout: auto;
  }

  .hero-card {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }

  .hero-amount {
    text-align: left;
  }
}
</style>
