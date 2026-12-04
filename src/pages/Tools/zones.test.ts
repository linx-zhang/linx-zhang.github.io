import { describe, expect, it } from 'vitest'
import { ZONES, offsetText, zoneClock, zoneClocks, type ZoneDef } from './zones'

/** 一个会落到夏令时两侧的时刻：2026-07-15 / 2026-12-31 */
const SUMMER = new Date('2026-07-15T12:00:00Z')
const WINTER = new Date('2026-12-31T12:00:00Z')

const def = (city: string, zone: string, region = '东亚'): ZoneDef => ({ city, zone, region })

const LA = def('洛杉矶', 'America/Los_Angeles', '北美')
const NEW_YORK = def('纽约', 'America/New_York', '北美')
const TOKYO = def('东京', 'Asia/Tokyo')
const SYDNEY = def('悉尼', 'Australia/Sydney', '大洋洲')

describe('offsetText', () => {
  it('整点时区不带分钟', () => {
    expect(offsetText(480)).toBe('UTC+8')
    expect(offsetText(0)).toBe('UTC+0')
    expect(offsetText(-300)).toBe('UTC−5')
  })

  it('半小时时区保留分钟', () => {
    expect(offsetText(330)).toBe('UTC+5:30')
    expect(offsetText(345)).toBe('UTC+5:45')
  })
})

describe('zoneClock', () => {
  it('钟面是对的，不是 UTC 也不是本地时间', () => {
    // 12:00Z → 东京 21:00、洛杉矶 05:00
    expect(zoneClock(SUMMER, TOKYO).clock).toBe('21:00')
    expect(zoneClock(SUMMER, LA).clock).toBe('05:00')
  })

  it('地区标注跟着城市一起透出去，不丢', () => {
    expect(zoneClock(SUMMER, LA).region).toBe('北美')
    expect(zoneClock(SUMMER, TOKYO).region).toBe('东亚')
  })

  it('偏移跟着夏令时变，不是写死的数字', () => {
    const summer = zoneClock(SUMMER, NEW_YORK)
    const winter = zoneClock(WINTER, NEW_YORK)
    expect(summer.offsetText).toBe('UTC−4')
    expect(winter.offsetText).toBe('UTC−5')
    expect(summer.clock).not.toBe(winter.clock)
  })

  it('南半球与北半球换季方向相反', () => {
    expect(zoneClock(SUMMER, SYDNEY).offsetText).toBe('UTC+10')
    expect(zoneClock(WINTER, SYDNEY).offsetText).toBe('UTC+11')
  })

  it('夜里标记覆盖 18:00 之后与 6:00 之前', () => {
    expect(zoneClock(SUMMER, TOKYO).night).toBe(true) // 21:00
    expect(zoneClock(SUMMER, LA).night).toBe(true) // 05:00
    const noon = zoneClock(new Date('2026-07-15T04:00:00Z'), TOKYO) // 13:00
    expect(noon.night).toBe(false)
  })
})

describe('zoneClocks', () => {
  it('12 个城市都在，按偏移从西到东排', () => {
    const clocks = zoneClocks(SUMMER)
    expect(clocks).toHaveLength(ZONES.length)
    const offsets = clocks.map((item) => item.offset)
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b))
    // 美西在最左、悉尼在最右
    expect(clocks[0].city).toBe('洛杉矶')
    expect(clocks[clocks.length - 1].city).toBe('悉尼')
  })

  it('同一偏移的城市顺序稳定', () => {
    const clocks = zoneClocks(SUMMER)
    const pair = clocks.filter((item) => item.city === '东京' || item.city === '首尔')
    expect(pair.map((item) => item.city)).toEqual(['东京', '首尔'])
  })

  it('每个城市都带了地区标注', () => {
    const clocks = zoneClocks(SUMMER)
    expect(clocks.every((item) => item.region.length > 0)).toBe(true)
    const byCity = new Map(clocks.map((item) => [item.city, item.region]))
    expect(byCity.get('圣保罗')).toBe('南美')
    expect(byCity.get('迪拜')).toBe('中东')
    expect(byCity.get('孟买')).toBe('南亚')
    expect(byCity.get('新加坡')).toBe('东南亚')
    expect(byCity.get('首尔')).toBe('东亚')
    expect(byCity.get('悉尼')).toBe('大洋洲')
  })
})
