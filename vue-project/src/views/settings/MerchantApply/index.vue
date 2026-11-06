<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, Plus, Upload } from '@element-plus/icons-vue'
import { CATEGORIES } from '@/config/categories'
import { applyMerchant, getMyMerchantApplications } from '@/api/merchantApplication'
import { uploadFile } from '@/api/upload'

const router = useRouter()
const formRef = ref()
const submitting = ref(false)
const loadingPrev = ref(false)
const latest = ref(null)

const form = reactive({
  shopName: '',
  contactName: '',
  phone: '',
  creditCode: '',
  shopAddress: '',
  businessLicense: '',
  idCardImage: '',
  faceImage: '',
  category: '',
  intro: '',
  // 品牌认证申请（选填）：填了品牌名就必须传材料
  brandName: '',
  brandAuthFile: '',
  brandAuthFileType: '',
})

const licenseList = ref([])
const idCardList = ref([])
const faceList = ref([])
const brandFileList = ref([])
const uploadingLicense = ref(false)
const uploadingIdCard = ref(false)
const uploadingFace = ref(false)
const uploadingBrand = ref(false)

/** 只有「没申请过」或「上次被驳回」才允许提交；审核中 / 已通过不再重复申请 */
const canApply = computed(
  () => !latest.value || latest.value.status === 'rejected',
)

const rules = {
  shopName: [{ required: true, message: '请填写店铺名称', trigger: 'blur' }],
  contactName: [{ required: true, message: '请填写联系人', trigger: 'blur' }],
  phone: [
    { required: true, message: '请填写联系电话', trigger: 'blur' },
    // 后端 @Matches(/^1[3-9]\d{9}$/)：前端先兜住，别让用户白跑一趟接口
    { pattern: /^1[3-9]\d{9}$/, message: '请输入 11 位有效的手机号', trigger: 'blur' },
  ],
  // 统一社会信用代码：营业执照上的 18 位代码，后端同规则校验
  creditCode: [
    { required: true, message: '请填写统一社会信用代码', trigger: 'blur' },
    {
      pattern: /^[0-9a-zA-Z]{18}$/,
      message: '统一社会信用代码为 18 位字母或数字',
      trigger: 'blur',
    },
  ],
  shopAddress: [{ required: true, message: '请填写店铺地址', trigger: 'blur' }],
  // 营业执照先上传拿 URL，校验只认这个字段有没有值
  businessLicense: [
    {
      validator: (_rule, _value, callback) =>
        form.businessLicense ? callback() : callback(new Error('请上传营业执照')),
      trigger: 'change',
    },
  ],
  category: [{ required: true, message: '请选择主营类目', trigger: 'change' }],
  // 身份证 / 人脸照片同样是先上传拿 URL，再校验字段有没有值
  idCardImage: [
    {
      validator: (_rule, _value, callback) =>
        form.idCardImage ? callback() : callback(new Error('请上传身份证照片')),
      trigger: 'change',
    },
  ],
  faceImage: [
    {
      validator: (_rule, _value, callback) =>
        form.faceImage ? callback() : callback(new Error('请上传人脸照片')),
      trigger: 'change',
    },
  ],
  // 品牌认证是选填：不填不拦；填了品牌名就必须有材料
  brandAuthFile: [
    {
      validator: (_rule, _value, callback) => {
        if (!form.brandName.trim()) return callback()
        return form.brandAuthFile
          ? callback()
          : callback(new Error('填写品牌名称后必须上传认证材料'))
      },
      trigger: 'change',
    },
  ],
}

/** 营业执照 / 身份证 / 人脸照片共用的上传前校验（10MB 图片） */
const beforePhotoUpload = (file) => {
  if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) {
    ElMessage.warning('请上传 JPG / PNG / GIF / WEBP 图片')
    return false
  }
  if (file.size > 10 * 1024 * 1024) {
    ElMessage.warning('图片不能超过 10MB')
    return false
  }
  return true
}

const uploadLicense = async (options) => {
  uploadingLicense.value = true
  try {
    const res = await uploadFile(options.file, (p) => {
      options.onProgress?.({ percent: p })
    })
    const url = res?.data?.url
    if (!url) throw new Error('上传成功但没有拿到图片地址')
    form.businessLicense = url
    options.onSuccess(res)
    formRef.value?.validateField?.('businessLicense')?.catch(() => {})
  } catch (err) {
    options.onError?.(err)
    if (!err?.response) ElMessage.error(err?.message || '营业执照上传失败')
  } finally {
    uploadingLicense.value = false
  }
}

const handleLicenseRemove = (file) => {
  // 新上传的文件地址在 response 里；回填的旧执照只有一个 url
  const url = file?.response?.data?.url || file?.url
  if (url && form.businessLicense === url) form.businessLicense = ''
}

/** 身份证 / 人脸照片上传：与营业执照同一套逻辑，只是写回不同字段 */
const makePhotoUpload = (key, loadingRef) => async (options) => {
  loadingRef.value = true
  try {
    const res = await uploadFile(options.file, (p) => {
      options.onProgress?.({ percent: p })
    })
    const url = res?.data?.url
    if (!url) throw new Error('上传成功但没有拿到图片地址')
    form[key] = url
    options.onSuccess(res)
    formRef.value?.validateField?.(key)?.catch(() => {})
  } catch (err) {
    options.onError?.(err)
    if (!err?.response) ElMessage.error(err?.message || '图片上传失败')
  } finally {
    loadingRef.value = false
  }
}

const uploadIdCard = makePhotoUpload('idCardImage', uploadingIdCard)
const uploadFace = makePhotoUpload('faceImage', uploadingFace)

const makePhotoRemove = (key) => (file) => {
  const url = file?.response?.data?.url || file?.url
  if (url && form[key] === url) form[key] = ''
}

const handleIdCardRemove = makePhotoRemove('idCardImage')
const handleFaceRemove = makePhotoRemove('faceImage')

/* ---------- 品牌认证材料（图片或文档） ---------- */
const brandBeforeUpload = (file) => {
  const isImage = /^image\/(jpeg|png|gif|webp)$/.test(file.type)
  const isDoc =
    /^(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/.test(
      file.type,
    )
  if (!isImage && !isDoc) {
    ElMessage.warning('请上传 JPG / PNG / PDF / DOC / DOCX 文件')
    return false
  }
  if (file.size > 10 * 1024 * 1024) {
    ElMessage.warning('文件不能超过 10MB')
    return false
  }
  return true
}

const uploadBrand = async (options) => {
  uploadingBrand.value = true
  try {
    const res = await uploadFile(options.file, (p) => {
      options.onProgress?.({ percent: p })
    })
    const url = res?.data?.url
    if (!url) throw new Error('上传成功但没有拿到文件地址')
    form.brandAuthFile = url
    // 图片可直接预览，其余（PDF / Word）按文档处理，管理端给下载链接
    form.brandAuthFileType = /^image\//.test(options.file.type)
      ? 'image'
      : 'document'
    options.onSuccess(res)
    formRef.value?.validateField?.('brandAuthFile')?.catch(() => {})
  } catch (err) {
    options.onError?.(err)
    if (!err?.response) ElMessage.error(err?.message || '材料上传失败')
  } finally {
    uploadingBrand.value = false
  }
}

const handleBrandRemove = (file) => {
  const url = file?.response?.data?.url || file?.url
  if (url && form.brandAuthFile === url) {
    form.brandAuthFile = ''
    form.brandAuthFileType = ''
  }
}

/** 品牌名被清空时顺手清掉材料，避免留下「有材料、没名字」的无主文件 */
const onBrandNameBlur = () => {
  if (!form.brandName.trim() && form.brandAuthFile) {
    form.brandAuthFile = ''
    form.brandAuthFileType = ''
    brandFileList.value = []
    return
  }
  if (form.brandName.trim()) {
    formRef.value?.validateField?.('brandAuthFile')?.catch(() => {})
  }
}

/** 被驳回后重新申请：把上次填过的资料回填，用户只改有问题的那几项即可 */
const fillFrom = (prev) => {
  form.shopName = prev?.shopName || ''
  form.contactName = prev?.contactName || ''
  form.phone = prev?.phone || ''
  form.creditCode = prev?.creditCode || ''
  form.shopAddress = prev?.shopAddress || ''
  form.businessLicense = prev?.businessLicense || ''
  form.idCardImage = prev?.idCardImage || ''
  form.faceImage = prev?.faceImage || ''
  form.category = prev?.category || ''
  form.intro = prev?.intro || ''
  form.brandName = prev?.brandName || ''
  form.brandAuthFile = prev?.brandAuthFile || ''
  form.brandAuthFileType = prev?.brandAuthFileType || ''
  // 已上传的图片回填到上传列表里，否则表单有值但缩略图是空的
  licenseList.value = prev?.businessLicense
    ? [{ name: '营业执照', url: prev.businessLicense }]
    : []
  idCardList.value = prev?.idCardImage
    ? [{ name: '身份证照片', url: prev.idCardImage }]
    : []
  faceList.value = prev?.faceImage
    ? [{ name: '人脸照片', url: prev.faceImage }]
    : []
  brandFileList.value = prev?.brandAuthFile
    ? [{ name: prev.brandName || '品牌认证材料', url: prev.brandAuthFile }]
    : []
}

const loadPrevious = async () => {
  loadingPrev.value = true
  try {
    const res = await getMyMerchantApplications()
    const list = Array.isArray(res.data?.list) ? res.data.list : []
    latest.value = list[0] || null
    if (latest.value?.status === 'rejected') fillFrom(latest.value)
  } catch (e) {
    // 拉不到就按「未申请」展示，不挡住提交入口
    latest.value = null
  } finally {
    loadingPrev.value = false
  }
}

const goBack = () => router.push('/set/general')

const submit = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid || submitting.value) return

  submitting.value = true
  try {
    const res = await applyMerchant({
      shopName: form.shopName.trim(),
      contactName: form.contactName.trim(),
      phone: form.phone.trim(),
      creditCode: form.creditCode.trim().toUpperCase(),
      shopAddress: form.shopAddress.trim(),
      businessLicense: form.businessLicense,
      idCardImage: form.idCardImage,
      faceImage: form.faceImage,
      category: form.category,
      // 空串不发：后端 @IsOptional + @Transform，传 undefined 最干净
      intro: form.intro.trim() || undefined,
      // 品牌认证为选填：没填品牌名就整组不传
      brandName: form.brandName.trim() || undefined,
      brandAuthFile: form.brandAuthFile || undefined,
      brandAuthFileType: form.brandAuthFileType || undefined,
    })
    ElMessage.success(res?.message || '申请已提交，请等待管理员审核')
    // 回通用设置，那里的商家入驻卡片会自动刷新成「审核中」
    router.push('/set/general')
  } catch (e) {
    // 失败提示（含「已有申请在审核中」这类）由响应拦截器统一弹出
  } finally {
    submitting.value = false
  }
}

onMounted(loadPrevious)
</script>

<template>
  <div class="apply-page">
    <div class="page-head">
      <div class="page-head-text">
        <h2>申请注册商家</h2>
        <p>提交店铺资料后由管理员审核，通过后会发放专属注册码，凭码到商家端完成开通。</p>
      </div>
      <el-button :icon="ArrowLeft" @click="goBack">返回</el-button>
    </div>

    <div v-loading="loadingPrev" class="apply-body">
      <template v-if="canApply">
        <el-form
          ref="formRef"
          :model="form"
          :rules="rules"
          label-width="120px"
          class="apply-form"
        >
          <el-form-item label="店铺名称" prop="shopName">
            <el-input v-model="form.shopName" maxlength="50" placeholder="例如：星河数码专营店" />
          </el-form-item>
          <el-form-item label="联系人" prop="contactName">
            <el-input v-model="form.contactName" maxlength="20" placeholder="请填写联系人姓名" />
          </el-form-item>
          <el-form-item label="联系电话" prop="phone">
            <el-input v-model="form.phone" maxlength="11" placeholder="11 位手机号" />
          </el-form-item>
          <el-form-item label="统一社会信用代码" prop="creditCode">
            <el-input
              v-model="form.creditCode"
              maxlength="18"
              placeholder="营业执照上的 18 位代码"
              @input="form.creditCode = form.creditCode.toUpperCase()"
            />
          </el-form-item>
          <el-form-item label="店铺地址" prop="shopAddress">
            <el-input
              v-model="form.shopAddress"
              type="textarea"
              :rows="2"
              maxlength="200"
              placeholder="例如：浙江省杭州市西湖区文三路 90 号"
            />
          </el-form-item>
          <el-form-item label="营业执照" prop="businessLicense">
            <div class="license-field">
              <el-upload
                v-model:file-list="licenseList"
                :class="{ 'is-full': licenseList.length > 0 }"
                list-type="picture-card"
                :limit="1"
                :http-request="uploadLicense"
                :before-upload="beforePhotoUpload"
                :on-remove="handleLicenseRemove"
                accept="image/jpeg,image/png,image/gif,image/webp"
              >
                <el-icon><Plus /></el-icon>
              </el-upload>
              <p class="license-tip">支持 JPG / PNG / GIF / WEBP，不超过 10MB</p>
            </div>
          </el-form-item>
          <el-form-item label="身份证照片" prop="idCardImage">
            <div class="license-field">
              <el-upload
                v-model:file-list="idCardList"
                :class="{ 'is-full': idCardList.length > 0 }"
                list-type="picture-card"
                :limit="1"
                :http-request="uploadIdCard"
                :before-upload="beforePhotoUpload"
                :on-remove="handleIdCardRemove"
                accept="image/jpeg,image/png,image/gif,image/webp"
              >
                <el-icon><Plus /></el-icon>
              </el-upload>
              <p class="license-tip">请上传身份证人像面，信息清晰、无遮挡</p>
            </div>
          </el-form-item>
          <el-form-item label="人脸照片" prop="faceImage">
            <div class="license-field">
              <el-upload
                v-model:file-list="faceList"
                :class="{ 'is-full': faceList.length > 0 }"
                list-type="picture-card"
                :limit="1"
                :http-request="uploadFace"
                :before-upload="beforePhotoUpload"
                :on-remove="handleFaceRemove"
                accept="image/jpeg,image/png,image/gif,image/webp"
              >
                <el-icon><Plus /></el-icon>
              </el-upload>
              <p class="license-tip">请上传本人正脸自拍，用于身份核验</p>
            </div>
          </el-form-item>
          <el-form-item label="主营类目" prop="category">
            <el-select v-model="form.category" placeholder="请选择主营类目" style="width: 100%">
              <el-option v-for="c in CATEGORIES" :key="c.name" :label="c.short" :value="c.short" />
            </el-select>
          </el-form-item>
          <el-form-item label="店铺简介" prop="intro">
            <el-input
              v-model="form.intro"
              type="textarea"
              :rows="3"
              maxlength="200"
              show-word-limit
              placeholder="选填：经营品类、货源优势等"
            />
          </el-form-item>

          <!-- 选填：品牌认证申请。填了品牌名就必须上传材料（图片或文档） -->
          <div class="form-section-label">品牌认证申请（选填）</div>
          <el-form-item label="品牌名称" prop="brandName">
            <el-input
              v-model="form.brandName"
              maxlength="100"
              placeholder="选填：需要认证的品牌名称"
              @blur="onBrandNameBlur"
            />
          </el-form-item>
          <el-form-item v-if="form.brandName.trim()" label="认证材料" prop="brandAuthFile">
            <div class="license-field">
              <el-upload
                v-model:file-list="brandFileList"
                :limit="1"
                :http-request="uploadBrand"
                :before-upload="brandBeforeUpload"
                :on-remove="handleBrandRemove"
                accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              >
                <el-button :icon="Upload" :loading="uploadingBrand">上传图片或文档</el-button>
              </el-upload>
              <p class="license-tip">
                支持 JPG / PNG / PDF / DOC / DOCX，不超过 10MB；填写品牌名称后必须上传
              </p>
              <el-image
                v-if="form.brandAuthFile && form.brandAuthFileType === 'image'"
                :src="form.brandAuthFile"
                :preview-src-list="[form.brandAuthFile]"
                preview-teleported
                fit="cover"
                class="brand-preview"
              />
              <el-link
                v-else-if="form.brandAuthFile"
                type="primary"
                :href="form.brandAuthFile"
                target="_blank"
                rel="noopener"
              >
                查看已上传文档
              </el-link>
            </div>
          </el-form-item>
        </el-form>

        <div class="apply-actions">
          <el-button @click="goBack">取消</el-button>
          <el-button type="primary" :loading="submitting" @click="submit">提交申请</el-button>
        </div>
      </template>

      <el-empty v-else description="当前已有入驻申请，无需重复提交">
        <el-button type="primary" @click="goBack">返回通用设置</el-button>
      </el-empty>
    </div>
  </div>
</template>

<style scoped>
.apply-page {
  width: 100%;
}

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--border);
}

.page-head h2 {
  margin: 0;
  font-size: 21px;
  line-height: 1.4;
  color: var(--text-1);
}

.page-head p {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-3);
}

.apply-body {
  min-height: 240px;
}

.apply-form {
  max-width: 720px;
}

.apply-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 8px;
  padding-top: 18px;
  border-top: 1px solid var(--border);
}

/* 营业执照 / 身份证 / 人脸照片上传：上传后隐藏加号，只留一张证件图 */
.license-field {
  width: 100%;
}

.license-field :deep(.el-upload--picture-card) {
  width: 120px;
  height: 120px;
  border-radius: 10px;
}

.license-field :deep(.el-upload-list--picture-card .el-upload-list__item) {
  width: 120px;
  height: 120px;
  border-radius: 10px;
}

.license-field.is-full :deep(.el-upload--picture-card) {
  display: none;
}

.license-tip {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}

.form-section-label {
  margin: 26px 0 14px;
  padding-left: 10px;
  border-left: 3px solid var(--brand, #2563eb);
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
}

.brand-preview {
  width: 120px;
  height: 120px;
  margin-top: 10px;
  border-radius: 10px;
  border: 1px solid var(--border);
}

@media (max-width: 520px) {
  .page-head {
    flex-direction: column;
  }

  .apply-form :deep(.el-form-item) {
    flex-direction: column;
    align-items: flex-start;
  }

  .apply-form :deep(.el-form-item__label) {
    width: auto !important;
    padding-bottom: 4px;
  }

  .apply-form :deep(.el-form-item__content) {
    margin-left: 0 !important;
  }
}
</style>
