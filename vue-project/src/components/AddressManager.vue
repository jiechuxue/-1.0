<!-- src/components/AddressManager.vue
     收货地址管理（可复用块）
     ---------------------------------------------------------------------------
     复刻「我的 → 收货地址」页的整套能力：列表 / 新增 / 编辑 / 删除 / 设为默认，
     内置地图选点（AddressMapField）。订单页等想复用的人直接把本组件塞进页面，
     增删改后派发 `changed` 事件，父级可据此同步自己的地址副本。

     与设置页保持同源：字段、校验、对话框宽度都从那边照搬，避免两处越写越偏。 -->
<script setup>
import { reactive, ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Location, Plus } from '@element-plus/icons-vue'
import {
  createAddress,
  deleteAddress,
  getAddressList,
  updateAddress,
} from '@/api/address'
import { getUserId } from '@/utils/auth'
import AddressMapField from '@/components/AddressMapField.vue'

const emit = defineEmits(['changed'])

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
    emit('changed')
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
    latitude: Number.isFinite(Number(address.latitude)) ? Number(address.latitude) : null,
    longitude: Number.isFinite(Number(address.longitude)) ? Number(address.longitude) : null,
  })
  dialogVisible.value = true
}

/* ========== 内嵌地图定位 ========== */
const onMapConfirm = (picked) => {
  form.province = picked.province || form.province
  form.city = picked.city || form.city
  form.district = picked.district || form.district
  form.detail = picked.detail || form.detail
  form.longitude = picked.longitude
  form.latitude = picked.latitude
  formRef.value?.clearValidate?.(['province', 'city', 'district', 'detail'])
}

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
  <section class="am">
    <header class="am-head">
      <div>
        <h2>收货地址</h2>
        <span>默认地址在结算时优先选中</span>
      </div>
      <el-button type="primary" :icon="Plus" @click="openCreate">新增地址</el-button>
    </header>

    <el-skeleton v-if="loading" :rows="3" animated />

    <el-empty v-else-if="!addresses.length" description="还没有收货地址">
      <el-button type="primary" @click="openCreate">添加第一个地址</el-button>
    </el-empty>

    <div v-else class="am-list">
      <div
        v-for="address in addresses"
        :key="address.id"
        class="am-card"
        :class="{ 'is-default': address.isDefault }"
      >
        <div class="am-mark" aria-hidden="true">收</div>
        <div class="am-main">
          <div class="am-top">
            <strong>{{ address.name }}</strong>
            <span>{{ address.phone }}</span>
            <el-tag v-if="address.isDefault" type="danger" size="small">默认地址</el-tag>
          </div>
          <div class="am-text">
            {{ address.province }}{{ address.city }}{{ address.district }}{{ address.detail }}
            <span v-if="address.latitude && address.longitude" class="am-pin" title="已在地图上标记位置">
              <el-icon :size="12"><Location /></el-icon>已定位
            </span>
          </div>
        </div>
        <div class="am-actions">
          <el-button v-if="!address.isDefault" link type="primary" @click="setDefault(address)">
            设为默认
          </el-button>
          <el-button link type="primary" @click="openEdit(address)">编辑</el-button>
          <el-button link type="danger" @click="removeAddress(address)">删除</el-button>
        </div>
      </div>
    </div>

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
          <!-- 校验规则只认 /^1[3-9]\d{9}$/（11 位手机号），这里直接把输入掐在 11 位，
               免得能敲第 12 位却过不了校验，白填 -->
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
  </section>
</template>

<style scoped>
.am {
  width: 100%;
}

.am-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
}

.am-head h2 {
  margin: 0;
  font-size: 17px;
  line-height: 1.4;
  color: var(--text-1);
}

.am-head span {
  display: block;
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--text-3);
}

.am-list {
  display: grid;
  gap: 12px;
}

.am-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  position: relative;
  overflow: hidden;
  padding: 16px 18px 16px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md, 10px);
  background: #fff;
  transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
}

html.dark .am-card {
  background: var(--bg-card-strong, #1f2937);
}

.am-card:hover {
  border-color: var(--brand);
  box-shadow: 0 6px 18px rgba(64, 158, 255, 0.1);
  transform: translateY(-1px);
}

.am-card::before {
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: var(--border);
  content: '';
}

.am-card.is-default::before {
  background: var(--brand, #409eff);
}

.am-mark {
  display: grid;
  flex: 0 0 38px;
  width: 38px;
  height: 38px;
  place-items: center;
  border-radius: 50%;
  background: var(--brand-soft, #edf5ff);
  color: var(--brand, #409eff);
  font-size: 15px;
  font-weight: 600;
}

.am-main {
  min-width: 0;
  flex: 1;
}

.am-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.am-top strong {
  color: var(--text-1);
  font-size: 14px;
}

.am-top > span {
  font-size: 13px;
  color: var(--text-2);
}

.am-text {
  margin-top: 8px;
  color: var(--text-2);
  line-height: 1.6;
  word-break: break-all;
}

.am-pin {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: 8px;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 12px;
}

.am-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
}

@media (max-width: 640px) {
  .am-head {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .am-card {
    align-items: flex-start;
    flex-direction: column;
  }

  .am-mark {
    display: none;
  }

  .am-actions {
    align-self: flex-end;
  }
}
</style>