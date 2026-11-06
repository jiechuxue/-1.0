/**
 * 发货物流的共用常量与工具。
 * 订单列表与订单详情页都要填「快递公司 + 运单号」，这两处必须用同一份候选与生成规则。
 */

export const CARRIER_OPTIONS = [
  '顺丰速运',
  '京东物流',
  '中通快递',
  '圆通速递',
  '韵达快递',
  '申通快递',
  '邮政EMS',
  '极兔速递',
  '德邦快递',
  '其他'
]

// 各快递公司单号的常用前缀（用于自动生成一个形似真实单号的运单号）
const CARRIER_PREFIX = {
  顺丰速运: 'SF',
  京东物流: 'JD',
  中通快递: 'ZT',
  圆通速递: 'YT',
  韵达快递: 'YD',
  申通快递: 'ST',
  邮政EMS: 'EMS',
  极兔速递: 'JT',
  德邦快递: 'DB'
}

/**
 * 自动生成运单号：随承运商取前缀 + 一串数字（EMS 13 位、其余 12 位），
 * 商家确认发货时不用手填，保存前仍可修改或清空重填。
 */
export const genTrackingNo = (carrier = '') => {
  const prefix = CARRIER_PREFIX[carrier] || 'YD'
  const len = prefix === 'EMS' ? 13 : 12
  let digits = ''
  for (let i = 0; i < len; i++) digits += Math.floor(Math.random() * 10)
  return prefix + digits
}
