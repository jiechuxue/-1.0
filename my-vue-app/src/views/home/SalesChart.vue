<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import * as echarts from 'echarts'
import { getSalesStats } from '@/api/dashboard'

// 区间选项：近 7 / 30 / 90 天
const RANGE_OPTIONS = [
  { label: '近7天', value: 7 },
  { label: '近30天', value: 30 },
  { label: '近90天', value: 90 }
]

const rangeDays = ref(7)
// 统计口径：'sales' 销售额 | 'profit' 纯利（= 销售额 × 毛利率）
const metric = ref('sales')
const totalSales = ref(0)
const totalProfit = ref(0)
const totalOrders = ref(0)
const loading = ref(false)

const chartEl = ref(null)
let chart = null
let resizeObserver = null
let lastItems = []

const formatMoney = (n) => '¥' + Number(n || 0).toLocaleString('zh-CN')

const isProfit = () => metric.value === 'profit'

// 拉数据 + 重绘：范围切换时复用同一个实例，不重复 init
const load = async () => {
  loading.value = true
  try {
    const data = await getSalesStats(rangeDays.value)
    const items = Array.isArray(data?.items) ? data.items : []
    lastItems = items
    totalSales.value = items.reduce((s, it) => s + Number(it.amount || 0), 0)
    totalProfit.value = items.reduce((s, it) => s + Number(it.profit || 0), 0)
    totalOrders.value = items.reduce((s, it) => s + Number(it.orderCount || 0), 0)
    render(items)
  } catch (e) {
    // 拉不到就留空图（保持组件不崩）；图表容器由 render 重置
    lastItems = []
    totalSales.value = 0
    totalProfit.value = 0
    totalOrders.value = 0
    render([])
  } finally {
    loading.value = false
  }
}

const render = (items) => {
  if (!chart) return
  const seriesLabel = isProfit() ? '纯利' : '销售额'
  chart.setOption({
    grid: { left: 12, right: 12, top: 28, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const p = params[0]
        const it = items[Number(p.dataIndex)]
        const orderLine = it ? `订单数：${it.orderCount} 笔` : '订单数：0 笔'
        return `${p.name}<br/>${p.marker} ${seriesLabel}：<b>${formatMoney(p.value)}</b><br/>${orderLine}`
      }
    },
    xAxis: {
      type: 'category',
      data: items.map((it) => it.date.slice(5)) // MM-DD：跨年才显示年份，避免标签太挤
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#f0f0f0' } }
    },
    series: [
      {
        name: seriesLabel,
        type: 'bar',
        barMaxWidth: 28,
        data: items.map((it) => Number(isProfit() ? it.profit : it.amount) || 0),
        itemStyle: {
          borderRadius: [4, 4, 0, 0],
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: '#5aa3ff' },
              { offset: 1, color: '#2f80ed' }
            ]
          }
        }
      }
    ]
  }, true)
}

watch(rangeDays, () => load())
// 销售额 ⇄ 纯利 切换：数据已拉过，直接复用 lastItems 仅重绘，不必再请求一次
watch(metric, () => render(lastItems))

onMounted(() => {
  chart = echarts.init(chartEl.value)
  load()
  // 面板容器尺寸变化时图表跟随自适应
  resizeObserver = new ResizeObserver(() => chart && chart.resize())
  resizeObserver.observe(chartEl.value)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  chart?.dispose()
  chart = null
})
</script>

<template>
  <div class="sales-panel">
    <div class="sales-header">
      <span class="panel-title">销售统计</span>
      <div class="sales-tools">
        <el-radio-group v-model="metric" size="small">
          <el-radio-button value="sales">销售额</el-radio-button>
          <el-radio-button value="profit">纯利</el-radio-button>
        </el-radio-group>
        <el-radio-group v-model="rangeDays" size="small">
          <el-radio-button v-for="opt in RANGE_OPTIONS" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </el-radio-button>
        </el-radio-group>
      </div>
    </div>

    <div class="sales-summary" v-if="!loading">
      <div class="summary-item">
        <span class="summary-label">{{ metric === 'profit' ? '区间纯利' : '区间销售额' }}</span>
        <span class="summary-value">{{ metric === 'profit' ? formatMoney(totalProfit) : formatMoney(totalSales) }}</span>
      </div>
      <div class="summary-item">
        <span class="summary-label">区间订单数</span>
        <span class="summary-value">{{ totalOrders.toLocaleString('zh-CN') }} 笔</span>
      </div>
    </div>

    <div ref="chartEl" class="sales-chart" />
  </div>
</template>

<style scoped>
.sales-panel {
  background: #fff;
  border-radius: 12px;
  padding: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.sales-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid #f0f0f0;
}

.panel-title {
  font-size: 16px;
  font-weight: 600;
  color: #303133;
  position: relative;
  padding-left: 10px;
}

.panel-title::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 16px;
  border-radius: 2px;
  background: linear-gradient(180deg, #60a5fa, #2563eb);
}

.sales-tools {
  display: flex;
  gap: 12px;
  align-items: center;
}

.sales-summary {
  display: flex;
  gap: 40px;
  margin-bottom: 12px;
}

.summary-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.summary-label {
  font-size: 12px;
  color: #909399;
}

.summary-value {
  font-size: 22px;
  font-weight: 700;
  color: #303133;
  letter-spacing: 0.5px;
}

.sales-chart {
  width: 100%;
  height: 320px;
}
</style>