<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import * as echarts from 'echarts'
import { TrendCharts } from '@element-plus/icons-vue'
import { getSalesStats } from '@/api/dashboard'

// 区间选项：近 7 / 30 / 90 天
const RANGE_OPTIONS = [
  { label: '近7天', value: 7 },
  { label: '近30天', value: 30 },
  { label: '近90天', value: 90 }
]

const rangeDays = ref(7)
const totalSales = ref(0)
const totalOrders = ref(0)
// 区间内是否真的有成交（金额或订单数任一不为 0）
const hasData = ref(false)

const chartEl = ref(null)
let chart = null
let resizeObserver = null

const rangeLabel = computed(
  () => RANGE_OPTIONS.find((o) => o.value === rangeDays.value)?.label || ''
)

const formatMoney = (n) =>
  '¥' +
  Number(n || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

/** 日均销售额 = 区间总额 / 区间天数 */
const dailyAvg = computed(() => (rangeDays.value ? totalSales.value / rangeDays.value : 0))

// 拉数据 + 重绘：范围切换时复用同一个实例，不重复 init
const load = async () => {
  try {
    const data = await getSalesStats(rangeDays.value)
    const items = Array.isArray(data?.items) ? data.items : []
    totalSales.value = items.reduce((s, it) => s + Number(it.amount || 0), 0)
    totalOrders.value = items.reduce((s, it) => s + Number(it.orderCount || 0), 0)
    hasData.value = items.some((it) => Number(it.amount || 0) > 0 || Number(it.orderCount || 0) > 0)
    render(items)
  } catch (e) {
    // 拉不到就留空图（保持组件不崩）
    totalSales.value = 0
    totalOrders.value = 0
    hasData.value = false
    render([])
  }
}

const render = (items) => {
  if (!chart) return
  chart.setOption(
    {
      grid: { left: 4, right: 8, top: 20, bottom: 2, containLabel: true },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(107,142,236,0.06)' } },
        backgroundColor: 'rgba(255,255,255,0.98)',
        borderColor: '#eef0f4',
        borderWidth: 1,
        padding: [9, 12],
        textStyle: { color: '#1d2129', fontSize: 12 },
        extraCssText: 'border-radius:10px;box-shadow:0 8px 24px rgba(20,30,50,.08);',
        formatter: (params) => {
          const p = params[0]
          const it = items[Number(p.dataIndex)]
          const orderLine = it ? `订单数：${it.orderCount} 笔` : '订单数：0 笔'
          return `${p.name}<br/>${p.marker} 销售额：<b>${formatMoney(p.value)}</b><br/>${orderLine}`
        }
      },
      xAxis: {
        type: 'category',
        data: items.map((it) => String(it.date || '').slice(5)), // MM-DD：跨年才显示年份，避免标签太挤
        axisLine: { lineStyle: { color: '#eef0f4' } },
        axisLabel: { color: '#a1a7b3', fontSize: 11, margin: 12 },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f4f6f9' } },
        axisLabel: { color: '#a1a7b3', fontSize: 11 }
      },
      series: [
        {
          name: '销售额',
          type: 'bar',
          barMaxWidth: 18,
          data: items.map((it) => Number(it.amount || 0)),
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: '#6b8eec'
          },
          emphasis: { itemStyle: { color: '#4f78e6' } }
        }
      ]
    },
    true
  )
}

watch(rangeDays, () => load())

onMounted(() => {
  chart = echarts.init(chartEl.value)
  load()
  // 面板容器尺寸变化时图表跟随自适应（侧边栏折叠 / 窗口缩放都会触发）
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
  <section class="sales-panel">
    <header class="panel-head">
      <h3 class="panel-title">销售额统计</h3>
      <div class="seg" role="tablist" aria-label="统计区间">
        <button
          v-for="opt in RANGE_OPTIONS"
          :key="opt.value"
          type="button"
          role="tab"
          class="seg-item"
          :class="{ active: rangeDays === opt.value }"
          :aria-selected="rangeDays === opt.value"
          @click="rangeDays = opt.value"
        >
          {{ opt.label }}
        </button>
      </div>
    </header>

    <div class="sales-body">
      <!-- 左：区间汇总 -->
      <div class="sales-summary">
        <div class="sum-label">{{ rangeLabel }}销售额</div>
        <div class="sum-value">{{ formatMoney(totalSales) }}</div>
        <div class="sum-grid">
          <div class="sum-item">
            <div class="sum-num">{{ totalOrders.toLocaleString('zh-CN') }} <span>笔</span></div>
            <div class="sum-cap">成交笔数</div>
          </div>
          <div class="sum-item">
            <div class="sum-num">{{ formatMoney(dailyAvg) }}</div>
            <div class="sum-cap">日均销售额</div>
          </div>
        </div>
      </div>

      <!-- 右：趋势图 / 空状态 -->
      <div class="chart-wrap" :class="{ empty: !hasData }">
        <div v-show="hasData" ref="chartEl" class="sales-chart"></div>
        <div v-if="!hasData" class="chart-empty">
          <span class="empty-badge">
            <el-icon><TrendCharts /></el-icon>
          </span>
          <p class="empty-title">{{ rangeLabel }}暂无成交数据</p>
          <p class="empty-desc">用户下单后，这里会展示每日销售趋势</p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sales-panel {
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-lg);
  padding: 18px 20px 20px;
  box-shadow: var(--app-card-shadow);
  min-width: 0;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.panel-title {
  margin: 0;
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: var(--app-text);
  letter-spacing: 0.01em;
}

/* 分段控件：浅灰底 + 选中白块 */
.seg {
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  background: #f4f6f9;
  flex: none;
}

.seg-item {
  border: 1px solid transparent;
  background: transparent;
  color: var(--app-text-muted);
  font-size: var(--app-fs-xs);
  line-height: 1;
  padding: 6px 14px;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.seg-item:hover {
  color: var(--app-text);
}

.seg-item.active {
  background: var(--app-surface);
  border-color: var(--app-border);
  color: var(--app-text);
  font-weight: 500;
  box-shadow: 0 1px 2px rgba(20, 30, 50, 0.05);
}

.sales-body {
  display: grid;
  grid-template-columns: 236px minmax(0, 1fr);
  gap: 24px;
  align-items: stretch;
}

/* ---- 左侧数字 ---- */
.sales-summary {
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  padding: 6px 0 0 2px;
}

.sum-label {
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
  line-height: 1.2;
}

.sum-value {
  margin: 8px 0 16px;
  font-size: calc(var(--app-fs-base) + 16px);
  font-weight: 600;
  line-height: 1.1;
  color: var(--app-text);
  letter-spacing: -0.4px;
  font-variant-numeric: tabular-nums;
  word-break: break-all;
}

.sum-grid {
  display: flex;
  gap: 22px;
  flex-wrap: wrap;
}

.sum-num {
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: var(--app-text);
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.sum-num span {
  font-size: var(--app-fs-xs);
  font-weight: 400;
  color: var(--app-text-muted);
  margin-left: 1px;
}

.sum-cap {
  margin-top: 4px;
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
  line-height: 1.2;
}

/* ---- 右侧图表：直接铺在卡片里，不再套一层灰底小框（参考画风） ---- */
.chart-wrap {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 216px;
  overflow: hidden;
}

.sales-chart {
  flex: 1 1 auto;
  width: 100%;
  height: 216px;
  min-width: 0;
}

.chart-wrap.empty {
  display: flex;
  align-items: center;
  justify-content: center;
}

.chart-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 16px;
  text-align: center;
}

.empty-badge {
  width: 36px;
  height: 36px;
  margin-bottom: 8px;
  border-radius: 50%;
  background: #f4f6f9;
  border: 1px solid var(--app-border);
  color: #a1a7b3;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
}

.empty-title {
  margin: 0;
  font-size: var(--app-fs-sm);
  font-weight: 500;
  color: var(--app-text-regular);
}

.empty-desc {
  margin: 0;
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
}

/* 窄屏：上下排布，图表区自适应 */
@media screen and (max-width: 900px) {
  .sales-body {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .sum-value {
    margin: 6px 0 12px;
  }

  .chart-wrap {
    min-height: 200px;
  }

  .sales-chart {
    height: 200px;
  }
}

@media screen and (max-width: 480px) {
  .sales-panel {
    padding: 16px;
  }

  .seg-item {
    padding: 7px 10px;
  }
}
</style>
