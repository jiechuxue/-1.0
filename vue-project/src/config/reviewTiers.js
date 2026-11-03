// src/config/reviewTiers.js
// 商品评价「档位筛选」的 tab 定义（有哪些档、叫什么、什么顺序）。
//
// ⚠ 区间口径不在这里 —— 「好评 = 4~5 星 / 中评 = 3 星 / 差评 = 1~2 星」
//    定义在后端 shop-admin-server/src/modules/reviews/review-tiers.ts，改口径只改那一处。
//    这里刻意不重复写区间，只声明 tab 的展示信息，避免前后端两套口径悄悄跑偏。
//
// value 必须与后端的 ReviewTier 一致（all / good / mid / bad），
// 写错了后端会把它归一化成 all —— 表现为「点了筛选没反应」，不会报错。

export const REVIEW_TIERS = [
  { value: 'all', label: '全部' },
  { value: 'good', label: '好评' },
  { value: 'mid', label: '中评' },
  { value: 'bad', label: '差评' },
]
