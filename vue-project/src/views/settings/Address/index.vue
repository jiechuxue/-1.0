<script setup>
import { reactive, ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Location } from '@element-plus/icons-vue'
import {
  createAddress,
  deleteAddress,
  getAddressList,
  updateAddress,
} from '@/api/address'
import { getUserId } from '@/utils/auth'
import AddressMapField from '@/components/AddressMapField.vue'

const userId = getUserId()
const addresses = ref([])
const loading = ref(false)
const submitting = ref(false)
const dialogVisible = ref(false)
const editingId = ref(null)

const emptyForm = () => ({
  name: '',
  phone: '',
  province: '',
  city: '',
  district: '',
  detail: '',
  isDefault: false,
  /* 地图选点坐标（可空）。后端 CreateAddressDto 已放行 latitude/longitude，
     不选点就传 null —— 手填地址的流程完全不依赖地图。 */
  latitude: null,
  longitude: null,
})

const form = reactive(emptyForm())

const rules = {
  name: [{ required: true, message: '请输入收货人姓名', trigger: 'blur' }],
  phone: [
    { required: true, message: '请输入联系电话', trigger: 'blur' },
    { pattern: /^1[3-9]\d{9}$/, message: '请输入正确的手机号', trigger: 'blur' },
  ],
  province: [{ required: true, message: '请输入省份', trigger: 'blur' }],
  city: [{ required: true, message: '请输入城市', trigger: 'blur' }],
  district: [{ required: true, message: '请输入区/县', trigger: 'blur' }],
  detail: [{ required: true, message: '请输入详细地址', trigger: 'blur' }],
}
const formRef = ref()

const loadAddresses = async () => {
  if (!userId) return
  loading.value = true
  try {
    const res = await getAddressList({ userId, page: 1, pageSize: 100 })
    addresses.value = Array.isArray(res.data?.list) ? res.data.list : []
  } catch (error) {
    ElMessage.error(error?.message || '获取地址失败')
  } finally {
    loading.value = false
  }
}

const openCreate = () => {
  editingId.value = null
  Object.assign(form, emptyForm())
  dialogVisible.value = true
}

const openEdit = (address) => {
  editingId.value = address.id
  Object.assign(form, {
    name: address.name || '',
    phone: address.phone || '',
    province: address.province || '',
    city: address.city || '',
    district: address.district || '',
    detail: address.detail || '',
    isDefault: Boolean(address.isDefault),
    // 老地址没有坐标（后端这两列可空），这里要保持 null 而不是 0 —— 0 是合法经纬度值
    latitude: Number.isFinite(Number(address.latitude)) ? Number(address.latitude) : null,
    longitude: Number.isFinite(Number(address.longitude)) ? Number(address.longitude) : null,
  })
  dialogVisible.value = true
}

/* ========== 内嵌地图定位 ========== */
/**
 * 地图选点回填（**边选边生效**，内嵌式没有「使用此位置」确认按钮）：
 * 省市区以地图为准；详细地址这边只在拿到新内容时覆盖，没拿到就保留用户手填的。
 */
const onMapConfirm = (picked) => {
  form.province = picked.province || form.province
  form.city = picked.city || form.city
  form.district = picked.district || form.district
  form.detail = picked.detail || form.detail
  form.longitude = picked.longitude
  form.latitude = picked.latitude
  // 省市区变了要重新校验，否则之前的红色报错会一直挂着
  formRef.value?.clearValidate?.(['province', 'city', 'district', 'detail'])
}

/** 清除定位：只清坐标，不动已填的文字地址 */
const clearCoords = () => {
  form.latitude = null
  form.longitude = null
}

const saveAddress = async () => {
  if (!Number.isInteger(userId) || userId <= 0) {
    ElMessage.warning('登录信息已失效，请重新登录')
    return
  }

  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid || submitting.value) return

  submitting.value = true
  try {
    const payload = { ...form, userId }
    if (editingId.value !== null) {
      await updateAddress(editingId.value, payload)
      ElMessage.success('地址已更新')
    } else {
      await createAddress(payload)
      ElMessage.success('地址添加成功')
    }
    dialogVisible.value = false
    await loadAddresses()
  } catch (error) {
    ElMessage.error(error?.message || '保存地址失败')
  } finally {
    submitting.value = false
  }
}

const removeAddress = async (address) => {
  try {
    await ElMessageBox.confirm(
      `确定删除「${address.name}」的收货地址吗？`,
      '删除地址',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning',
      },
    )
    await deleteAddress(address.id)
    ElMessage.success('地址已删除')
    await loadAddresses()
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      ElMessage.error(error?.message || '删除地址失败')
    }
  }
}

const setDefault = async (address) => {
  if (address.isDefault) return
  try {
    await updateAddress(address.id, { userId, isDefault: true })
    ElMessage.success('默认地址已更新')
    await loadAddresses()
  } catch (error) {
    ElMessage.error(error?.message || '设置默认地址失败')
  }
}

onMounted(loadAddresses)
</script>

<template>
  <div class="address-page">
    <div class="settings-header">
      <div>
        <h2>收货地址</h2>
        <span>管理你的账户地址，默认地址会优先用于下单</span>
      </div>
      <el-button type="primary" @click="openCreate">添加地址</el-button>
    </div>

    <el-skeleton v-if="loading" :rows="4" animated />

    <el-empty v-else-if="!addresses.length" description="还没有收货地址">
      <el-button type="primary" @click="openCreate">添加第一个地址</el-button>
    </el-empty>

    <div v-else class="address-list">
      <div
        v-for="address in addresses"
        :key="address.id"
        class="address-card"
        :class="{ 'is-default': address.isDefault }"
      >
        <div class="address-mark" aria-hidden="true">收</div>
        <div class="address-main">
          <div class="address-top">
            <strong>{{ address.name }}</strong>
            <span>{{ address.phone }}</span>
            <el-tag v-if="address.isDefault" type="danger" size="small">默认地址</el-tag>
          </div>
          <div class="address-text">
            {{ address.province }}{{ address.city }}{{ address.district }}{{ address.detail }}
            <!-- 有经纬度说明在地图上标过点，配送更准；没有就不显示（老数据） -->
            <span v-if="address.latitude && address.longitude" class="address-pin" title="已在地图上标记位置">
              <el-icon :size="12"><Location /></el-icon>已定位
            </span>
          </div>
        </div>
        <div class="address-actions">
          <el-button v-if="!address.isDefault" link type="primary" @click="setDefault(address)">
            设为默认
          </el-button>
          <el-button link type="primary" @click="openEdit(address)">编辑</el-button>
          <el-button link type="danger" @click="removeAddress(address)">删除</el-button>
        </div>
      </div>
    </div>

    <!-- 宽度比原来宽：内嵌地图要横向空间，520px 下地图只有 380px 宽，看着像缩略图。
         用 min() 而不是固定值：窄屏时自动收到 92vw，不至于横向溢出。 -->
    <el-dialog
      v-model="dialogVisible"
      :title="editingId ? '编辑地址' : '新增地址'"
      width="min(760px, 92vw)"
      top="6vh"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="82px">
        <el-form-item label="收货人" prop="name">
          <el-input v-model="form.name" maxlength="50" show-word-limit />
        </el-form-item>
        <el-form-item label="联系电话" prop="phone">
          <el-input v-model="form.phone" maxlength="11" placeholder="11 位手机号" />
        </el-form-item>
        <el-form-item label="省份" prop="province">
          <el-input v-model="form.province" maxlength="50" />
        </el-form-item>
        <el-form-item label="城市" prop="city">
          <el-input v-model="form.city" maxlength="50" />
        </el-form-item>
        <el-form-item label="区/县" prop="district">
          <el-input v-model="form.district" maxlength="50" />
        </el-form-item>
        <el-form-item label="详细地址" prop="detail">
          <el-input v-model="form.detail" type="textarea" maxlength="255" show-word-limit />
        </el-form-item>

        <!-- 地图是**内嵌**的：直接铺在表单里，不弹窗；不点它也不影响手填 -->
        <el-form-item label="地图定位">
          <AddressMapField
            :initial="{
              province: form.province,
              city: form.city,
              district: form.district,
              detail: form.detail,
              longitude: form.longitude,
              latitude: form.latitude,
            }"
            @pick="onMapConfirm"
            @clear="clearCoords"
          />
        </el-form-item>

        <el-form-item label="默认地址">
          <el-switch v-model="form.isDefault" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="saveAddress">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.address-page {
  width: 100%;
}

.settings-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--border);
}

.settings-header h2 {
  margin: 0;
  font-size: 21px;
  line-height: 1.4;
  color: #1f2937;
}

.settings-header span {
  display: block;
  margin-top: 6px;
  font-size: 13px;
  color: #909399;
}

.address-list {
  display: grid;
  gap: 12px;
}

.address-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  position: relative;
  overflow: hidden;
  padding: 20px 22px 20px 18px;
  border: 1px solid #ebeef5;
  border-radius: 12px;
  background: linear-gradient(135deg, #ffffff 0%, #fcfdff 100%);
  box-shadow: 0 3px 12px rgba(31, 41, 55, 0.04);
  transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
}

html.dark .address-card {
  border-color: var(--border);
  background: linear-gradient(135deg, #111827 0%, #0f172a 100%);
  box-shadow: 0 3px 12px rgba(0, 0, 0, 0.3);
}

.address-card:hover {
  border-color: #c6e2ff;
  box-shadow: 0 8px 20px rgba(64, 158, 255, 0.1);
  transform: translateY(-1px);
}

.address-card::before {
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: #dcdfe6;
  content: '';
}

.address-card.is-default::before {
  background: #409eff;
}

.address-mark {
  display: grid;
  flex: 0 0 40px;
  width: 40px;
  height: 40px;
  place-items: center;
  border-radius: 50%;
  background: #edf5ff;
  color: #409eff;
  font-size: 16px;
  font-weight: 600;
}

.address-main {
  min-width: 0;
  flex: 1;
}

.address-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  color: #606266;
}

.address-top strong {
  color: #303133;
  font-size: 15px;
}

.address-text {
  margin-top: 10px;
  color: #606266;
  line-height: 1.6;
  word-break: break-all;
}

/* 已在地图上标点的标记 */
.address-pin {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: 8px;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 12px;
  vertical-align: 1px;
}

/* 内嵌地图那块组件自己带样式（AddressMapField.vue），页内不用再管 */

.address-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
}

:deep(.el-empty) {
  padding: 36px 0 48px;
  border: 1px dashed #dcdfe6;
  border-radius: 12px;
  background: #fcfdff;
}

:deep(.el-button--primary) {
  border-radius: 8px;
}

@media (max-width: 640px) {
  .settings-header {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .settings-header .el-button {
    flex-shrink: 0;
  }

  .address-card {
    align-items: flex-start;
    flex-direction: column;
    padding-right: 18px;
  }

  .address-mark {
    display: none;
  }

  .address-actions {
    align-self: flex-end;
  }
}
</style>
