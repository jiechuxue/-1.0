/**
 * 评价档位口径（**唯一事实来源**）。
 *
 * 评价表只有 rating(1~5) 一个维度，档位是从它推出来的：
 *   好评 = 4~5 星 / 中评 = 3 星 / 差评 = 1~2 星
 * 详情页的筛选 tab 与各档条数都按这里算，改口径只改这一处。
 *
 * ⚠ 表里没有「2 星」评价是正常的（数据分布使然），不要因此把档位改成按固定星数分组，
 *   分档的意义之一正是让空档位不出现。
 */
export const REVIEW_TIER_KEYS = ['all', 'good', 'mid', 'bad'] as const;

export type ReviewTier = (typeof REVIEW_TIER_KEYS)[number];

/** 需要过滤的档位（all 表示不过滤，没有对应条件） */
export type ReviewTierFilter = Exclude<ReviewTier, 'all'>;

/**
 * 把任意输入收敛成合法档位。
 * 认不出来一律当 all —— 这是**公开的只读接口**，一个拼错的筛选参数不值得回 400，
 * 让用户看到全部评价比看到报错好。
 */
export function normalizeReviewTier(input?: string): ReviewTier {
  const key = String(input ?? '')
    .trim()
    .toLowerCase();
  return (REVIEW_TIER_KEYS as readonly string[]).includes(key)
    ? (key as ReviewTier)
    : 'all';
}

/** 各档位对应的查询条件（实参是 QueryBuilder 的别名 review） */
export const REVIEW_TIER_WHERE: Record<ReviewTierFilter, string> = {
  good: 'review.rating >= 4',
  mid: 'review.rating = 3',
  bad: 'review.rating <= 2',
};
