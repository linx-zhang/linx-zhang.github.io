/**
 * 双人价 / 单人价 → 踩坑档位。所有数字都从 dining.config.ts 读，这里不写死任何阈值。
 *
 * 边界是「低于」而不是「低于等于」：宝安 hard=100 时，正好 100 元属于谨慎档，
 * 和「双人 ＜100 元」的原口径一致。
 */

import {
  AREAS,
  CATEGORIES,
  CITIES,
  RISK,
  type AreaEntry,
  type Band,
  type CategoryDef,
  type CategoryId,
  type Tier,
} from './dining.config'

export interface Verdict {
  price: number
  tier: Tier
  band: Band
  risk: (typeof RISK)[Tier]
  /** 区间的中点，只用于热力格深浅，不对外显示成精确值 */
  mid: number
  title: string
  reason: string
  /** 「比硬红线还低 28 元」这类相对位置 */
  gap: string
}

export function categoryById(id: CategoryId): CategoryDef {
  return CATEGORIES.find((item) => item.id === id) ?? CATEGORIES[0]
}

export function cityById(id: string) {
  return CITIES.find((item) => item.id === id) ?? CITIES[0]
}

/** 某个城市下的区域：深圳是 6 个区，其余城市只有一条「全市」 */
export function areasOfCity(cityId: string): AreaEntry[] {
  return AREAS.filter((area) => area.cityId === cityId)
}

export function areaById(id: string): AreaEntry | undefined {
  return AREAS.find((area) => area.id === id)
}

/** 取某区某品类的红线；没收录就返回 undefined，UI 走「未收录」分支而不是硬算 */
export function bandOf(areaId: string, catId: CategoryId): Band | undefined {
  return areaById(areaId)?.bands[catId]
}

export function tierOf(price: number, band: Band): Tier {
  if (price < band.hard) return 'hard'
  if (price < band.caution) return 'caution'
  if (price < band.normal) return 'normal'
  return 'pricey'
}

/** 计价单位：正餐看双人合计，快餐看单人 */
export function unitText(cat: CategoryDef): string {
  return cat.basis === 'double' ? '双人合计' : '单人'
}

export function judge(price: number, band: Band, cat: CategoryDef): Verdict {
  const tier = tierOf(price, band)
  const risk = RISK[tier]

  let gap = ''
  if (tier === 'hard') {
    gap = `比硬红线还低 ${Math.round(band.hard - price)} 元`
  } else if (tier === 'caution') {
    gap = `离硬红线还有 ${Math.round(price - band.hard)} 元，但没到正常区间`
  } else if (tier === 'normal') {
    gap = `比谨慎线上限高 ${Math.round(price - band.caution)} 元`
  } else {
    gap = `比正常区间上限高 ${Math.round(price - band.normal)} 元`
  }

  return {
    price,
    tier,
    band,
    risk,
    mid: (risk.min + risk.max) / 2,
    title: risk.label,
    reason: cat.reasons[tier],
    gap,
  }
}

/** 横轴每一格的边界，步长由品类决定（正餐 10 元、快餐 5 元） */
export function axisBounds(cat: CategoryDef): number[] {
  const out: number[] = []
  for (let v = cat.axis.min; v <= cat.axis.max; v += cat.axis.step) out.push(v)
  return out
}

export interface MatrixCell {
  from: number
  to: number
  tier: Tier
}

export interface MatrixRow {
  area: AreaEntry
  band?: Band
  cells: MatrixCell[]
}

/**
 * 每一格用左边界定档。步长取 5 / 10 时所有阈值都落在格边上，左边界、中点、右边界
 * 算出来完全一致；万一以后有人改了步长导致阈值落在格内，用左边界也是偏保守的那侧，
 * 宁可让格子显得更危险，也不让针落在浅格里、结论却是深档。
 */
export function buildMatrix(cityId: string, catId: CategoryId): MatrixRow[] {
  const cat = categoryById(catId)
  const bounds = axisBounds(cat)

  return areasOfCity(cityId).map((area) => {
    const band = area.bands[catId]
    if (!band) return { area, cells: [] }

    const cells: MatrixCell[] = []
    for (let i = 0; i < bounds.length - 1; i += 1) {
      const from = bounds[i]
      const to = bounds[i + 1]
      cells.push({ from, to, tier: tierOf(from, band) })
    }
    return { area, band, cells }
  })
}

/** 价格在横轴上的位置（0–1），超出轴范围夹到两端 */
export function needlePercent(price: number, cat: CategoryDef): number {
  const span = cat.axis.max - cat.axis.min
  const raw = (price - cat.axis.min) / span
  return Math.min(1, Math.max(0, raw))
}

/**
 * 热力格填充色：风险越高越深。
 * 纯灰阶在浅色页面里几乎看不出层次，所以换成同一族的低饱和陶土色（同一色相、只改明度），
 * 既跳得出背景，也不会像红黄绿那样抢眼。
 */
export function tierColor(tier: Tier): string {
  switch (tier) {
    case 'hard':
      return '#87554a'
    case 'caution':
      return '#b18d80'
    case 'normal':
      return '#ded0c9'
    default:
      return '#f0e7e2'
  }
}