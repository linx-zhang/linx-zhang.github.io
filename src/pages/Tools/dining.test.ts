import { describe, expect, it } from 'vitest'
import { AREAS, CATEGORIES, CITIES, RISK, type Tier } from './dining.config'
import {
  areasOfCity,
  axisBounds,
  bandOf,
  buildMatrix,
  categoryById,
  cityById,
  judge,
  needlePercent,
  tierColor,
  tierOf,
  unitText,
} from './dining'

const MEAL = categoryById('meal')
const FAST = categoryById('fastfood')
const BAOAN_MEAL = bandOf('sz-baoan', 'meal')!
const BAOAN_FAST = bandOf('sz-baoan', 'fastfood')!
const NS_MEAL = bandOf('sz-nanshan', 'meal')!

describe('区域与城市', () => {
  it('深圳是 6 个区，其余城市只有一条全市', () => {
    expect(areasOfCity('shenzhen')).toHaveLength(6)
    expect(areasOfCity('guangzhou')).toHaveLength(1)
    expect(areasOfCity('dongguan')).toHaveLength(1)
    expect(areasOfCity('beijing')).toHaveLength(1)
    expect(areasOfCity('shanghai')).toHaveLength(1)
  })

  it('每个城市都能解析出来，未知 id 回落到第一个', () => {
    CITIES.forEach((city) => {
      expect(areasOfCity(city.id).length).toBeGreaterThan(0)
    })
    expect(cityById('nowhere').id).toBe(CITIES[0].id)
  })

  it('取不到的红线返回 undefined，不抛错', () => {
    expect(bandOf('sz-baoan', 'meal')).toBeDefined()
    expect(bandOf('nowhere', 'meal')).toBeUndefined()
  })
})

describe('tierOf', () => {
  it('正餐边界取「低于」', () => {
    expect(tierOf(99, BAOAN_MEAL)).toBe('hard')
    expect(tierOf(100, BAOAN_MEAL)).toBe('caution')
    expect(tierOf(129, BAOAN_MEAL)).toBe('caution')
    expect(tierOf(130, BAOAN_MEAL)).toBe('normal')
    expect(tierOf(199, BAOAN_MEAL)).toBe('normal')
    expect(tierOf(200, BAOAN_MEAL)).toBe('pricey')
  })

  it('快餐量级完全不同：28 元只是谨慎，不是硬红线', () => {
    expect(tierOf(17, BAOAN_FAST)).toBe('hard')
    expect(tierOf(18, BAOAN_FAST)).toBe('caution')
    expect(tierOf(45, BAOAN_FAST)).toBe('pricey')
  })

  it('同一个价在两个区可能差一档', () => {
    expect(tierOf(105, BAOAN_MEAL)).toBe('caution')
    expect(tierOf(105, NS_MEAL)).toBe('hard')
  })
})

describe('judge', () => {
  it('给出档位、区间中点与相对位置', () => {
    const v = judge(72, BAOAN_MEAL, MEAL)
    expect(v.tier).toBe('hard')
    expect(v.risk.source).toBe('user')
    expect(v.gap).toContain('28')
    expect(v.mid).toBeGreaterThan(0.88)
    expect(v.mid).toBeLessThan(0.95)
  })

  it('理由按品类取，正餐说茶位、快餐说料理包', () => {
    expect(judge(50, BAOAN_MEAL, MEAL).reason).toContain('茶位')
    expect(judge(10, BAOAN_FAST, FAST).reason).toContain('料理包')
  })

  it('计价单位跟着品类走', () => {
    expect(unitText(MEAL)).toBe('双人合计')
    expect(unitText(FAST)).toBe('单人')
  })
})

describe('axisBounds', () => {
  it('正餐 60–260 步长 10，快餐 10–60 步长 5', () => {
    const meal = axisBounds(MEAL)
    expect(meal[0]).toBe(60)
    expect(meal[meal.length - 1]).toBe(260)
    expect(meal).toHaveLength(21)

    const fast = axisBounds(FAST)
    expect(fast[0]).toBe(10)
    expect(fast[fast.length - 1]).toBe(60)
    expect(fast).toHaveLength(11)
  })

  it('两端的值都能被步长整除，格子才不会切在半个格上', () => {
    CATEGORIES.forEach((cat) => {
      expect((cat.axis.max - cat.axis.min) % cat.axis.step).toBe(0)
    })
  })
})

describe('buildMatrix', () => {
  it('深圳 6 行，每行 20 格', () => {
    const rows = buildMatrix('shenzhen', 'meal')
    expect(rows).toHaveLength(6)
    rows.forEach((row) => {
      expect(row.band).toBeDefined()
      expect(row.cells).toHaveLength(20)
    })
  })

  it('只有一条全市的城市是 1 行', () => {
    expect(buildMatrix('beijing', 'meal')).toHaveLength(1)
  })

  it('同一行从西到东风险只降不升', () => {
    const order: Tier[] = ['hard', 'caution', 'normal', 'pricey']
    buildMatrix('shenzhen', 'meal').forEach((row) => {
      const idx = row.cells.map((cell) => order.indexOf(cell.tier))
      expect(idx).toEqual([...idx].sort((a, b) => a - b))
    })
  })

  it('格子的颜色不会比格内真实价位更乐观', () => {
    const order: Tier[] = ['hard', 'caution', 'normal', 'pricey']
    ;(['meal', 'fastfood'] as const).forEach((catId) => {
      buildMatrix('shenzhen', catId).forEach((row) => {
        const band = row.band!
        row.cells.forEach((cell) => {
          const mid = (cell.from + cell.to) / 2
          expect(order.indexOf(cell.tier)).toBeLessThanOrEqual(order.indexOf(tierOf(mid, band)))
          expect(order.indexOf(cell.tier)).toBeLessThanOrEqual(
            order.indexOf(tierOf(cell.to - 0.01, band)),
          )
        })
      })
    })
  })

  it('针所在格的档位与结论一致', () => {
    ;[
      { price: 128, area: 'sz-baoan' },
      { price: 128, area: 'sz-nanshan' },
      { price: 175, area: 'sz-longgang' },
      { price: 85, area: 'sz-nanshan' },
    ].forEach(({ price, area }) => {
      const band = bandOf(area, 'meal')!
      const row = buildMatrix('shenzhen', 'meal').find((item) => item.area.id === area)!
      const cell = row.cells.find((c) => price >= c.from && price < c.to)!
      expect(cell.tier).toBe(tierOf(price, band))
    })
  })
})

describe('needlePercent', () => {
  it('按品类各自的轴换算，轴外夹到两端', () => {
    expect(needlePercent(60, MEAL)).toBe(0)
    expect(needlePercent(260, MEAL)).toBe(1)
    expect(needlePercent(160, MEAL)).toBeCloseTo(0.5, 5)
    expect(needlePercent(10, FAST)).toBe(0)
    expect(needlePercent(35, FAST)).toBeCloseTo(0.5, 5)
    expect(needlePercent(0, FAST)).toBe(0)
    expect(needlePercent(999, FAST)).toBe(1)
  })
})

describe('tierColor', () => {
  // 相对亮度（WCAG 公式），只用来比较四个色谁更深
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const ch = parseInt(hex.slice(i, i + 2), 16) / 255
      return ch <= 0.03928 ? ch / 12.92 : ((ch + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }

  it('深浅单调：风险越高越深', () => {
    expect(luminance(tierColor('hard'))).toBeLessThan(luminance(tierColor('caution')))
    expect(luminance(tierColor('caution'))).toBeLessThan(luminance(tierColor('normal')))
    expect(luminance(tierColor('normal'))).toBeLessThan(luminance(tierColor('pricey')))
  })

  it('最深一档和白底拉得开，浅色页面上看得见', () => {
    expect(luminance(tierColor('hard'))).toBeLessThan(0.25)
    expect(luminance(tierColor('pricey'))).toBeGreaterThan(0.8)
  })
})

describe('配置自身的一致性', () => {
  it('所有红线顺序不倒挂', () => {
    AREAS.forEach((area) => {
      Object.entries(area.bands).forEach(([catId, band]) => {
        expect(band, `${area.id}/${catId}`).toBeDefined()
        expect(band!.hard).toBeLessThan(band!.caution)
        expect(band!.caution).toBeLessThan(band!.normal)
      })
    })
  })

  it('所有红线都落在自己品类的价格轴内，否则图上看不见', () => {
    AREAS.forEach((area) => {
      Object.entries(area.bands).forEach(([catId, band]) => {
        const cat = categoryById(catId as 'meal')
        expect(band!.hard).toBeGreaterThanOrEqual(cat.axis.min)
        expect(band!.normal).toBeLessThanOrEqual(cat.axis.max)
      })
    })
  })

  it('快捷价都落在轴内且按升序', () => {
    CATEGORIES.forEach((cat) => {
      expect(cat.quick.length).toBeGreaterThan(0)
      cat.quick.forEach((price) => {
        expect(price).toBeGreaterThan(cat.axis.min)
        expect(price).toBeLessThan(cat.axis.max)
      })
      expect(cat.quick).toEqual([...cat.quick].sort((a, b) => a - b))
    })
  })

  it('风险区间合法且不重叠', () => {
    const tiers: Tier[] = ['hard', 'caution', 'normal', 'pricey']
    tiers.forEach((tier) => {
      expect(RISK[tier].min).toBeLessThanOrEqual(RISK[tier].max)
      expect(RISK[tier].min).toBeGreaterThanOrEqual(0)
      expect(RISK[tier].max).toBeLessThanOrEqual(1)
    })
    for (let i = 1; i < tiers.length; i += 1) {
      expect(RISK[tiers[i]].max).toBeLessThan(RISK[tiers[i - 1]].min)
    }
  })

  it('只有宝安 / 南山的正餐标了 user，其余全是 estimate', () => {
    const users = AREAS.flatMap((area) =>
      Object.entries(area.bands)
        .filter(([, band]) => band!.source === 'user')
        .map(([catId]) => `${area.id}/${catId}`),
    )
    expect(users.sort()).toEqual(['sz-baoan/meal', 'sz-nanshan/meal'])
  })

  it('区域 id 唯一，且 cityId 都能在 CITIES 里找到', () => {
    const ids = AREAS.map((area) => area.id)
    expect(new Set(ids).size).toBe(ids.length)
    const cityIds = new Set(CITIES.map((city) => city.id))
    AREAS.forEach((area) => {
      expect(cityIds.has(area.cityId)).toBe(true)
    })
  })
})