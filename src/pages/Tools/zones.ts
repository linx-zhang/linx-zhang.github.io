/**
 * 时区换算：一个时刻在各地钟面上的读数。
 *
 * 只写 IANA 名字，偏移、夏令时全部交给 Intl 的时区库；手写 UTC+8 这类数字
 * 在夏令时切换当天会整体错一小时，而这不是能靠注释提醒住的东西。
 */

export interface ZoneDef {
  city: string
  zone: string
  /**
   * 地区标注，只用来消歧，不参与任何计算。
   * 圣保罗是真的会认错——美国明尼苏达州有个 Saint Paul，中文同样译作圣保罗；
   * 亚洲这 6 个城市再写「亚洲」等于没写，所以只对亚洲下钻到子区。
   */
  region: string
}

export interface ZoneClock {
  city: string
  region: string
  /** 与 UTC 的分钟差，排序和展示都用它 */
  offset: number
  offsetText: string
  /** HH:mm，24 小时制 */
  clock: string
  /** 相对「当前这台设备本地的那一天」：昨天 / 今天 / 明天 / ±N 天 */
  day: string
  /** 当地 6:00 前或 18:00 后算夜里 */
  night: boolean
}

/** 12 个常用城市，覆盖从美西到澳洲，也留了一个半小时时区（孟买）做对照 */
export const ZONES: ZoneDef[] = [
  { city: '洛杉矶', zone: 'America/Los_Angeles', region: '北美' },
  { city: '纽约', zone: 'America/New_York', region: '北美' },
  { city: '圣保罗', zone: 'America/Sao_Paulo', region: '南美' },
  { city: '伦敦', zone: 'Europe/London', region: '欧洲' },
  { city: '巴黎', zone: 'Europe/Paris', region: '欧洲' },
  { city: '莫斯科', zone: 'Europe/Moscow', region: '欧洲' },
  { city: '迪拜', zone: 'Asia/Dubai', region: '中东' },
  { city: '孟买', zone: 'Asia/Kolkata', region: '南亚' },
  { city: '新加坡', zone: 'Asia/Singapore', region: '东南亚' },
  { city: '东京', zone: 'Asia/Tokyo', region: '东亚' },
  { city: '首尔', zone: 'Asia/Seoul', region: '东亚' },
  { city: '悉尼', zone: 'Australia/Sydney', region: '大洋洲' },
]

const pad = (value: number) => String(value).padStart(2, '0')

// 构造 Intl.DateTimeFormat 不便宜，12 个城市每次转换都新建没必要
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(zone: string): Intl.DateTimeFormat {
  let cached = formatters.get(zone)
  if (!cached) {
    cached = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    formatters.set(zone, cached)
  }
  return cached
}

/** UTC+8 / UTC−5 / UTC+5:30；负号用真减号，别和连字符混着写 */
export function offsetText(minutes: number): string {
  const sign = minutes < 0 ? '−' : '+'
  const abs = Math.abs(minutes)
  const hour = Math.floor(abs / 60)
  const minute = abs % 60
  return minute ? `UTC${sign}${hour}:${pad(minute)}` : `UTC${sign}${hour}`
}

/**
 * 偏移用「当地墙钟 − 同一时刻的 UTC 墙钟」算，不去解析 timeZoneName 的字符串，
 * 省得各浏览器给的格式不一样。两边都截到分钟，只影响秒级，时区偏移都是整分钟。
 */
export function zoneClock(at: Date, def: ZoneDef): ZoneClock {
  const parts = formatter(def.zone).formatToParts(at)
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? '0')
  const year = pick('year')
  const month = pick('month')
  const dayOfMonth = pick('day')
  const hour = pick('hour')
  const minute = pick('minute')

  const zoneWall = Date.UTC(year, month - 1, dayOfMonth, hour, minute)
  const utcWall = Date.UTC(
    at.getUTCFullYear(),
    at.getUTCMonth(),
    at.getUTCDate(),
    at.getUTCHours(),
    at.getUTCMinutes(),
  )
  const offset = Math.round((zoneWall - utcWall) / 60_000)

  // 跨日：那边的那一天 vs 本地的那一天，两者最多差一天
  const localDay = Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())
  const gap = Math.round((Date.UTC(year, month - 1, dayOfMonth) - localDay) / 86_400_000)
  const day =
    gap === 0 ? '今天' : gap === 1 ? '明天' : gap === -1 ? '昨天' : gap > 0 ? `+${gap} 天` : `${gap} 天`

  return {
    city: def.city,
    region: def.region,
    offset,
    offsetText: offsetText(offset),
    clock: `${pad(hour)}:${pad(minute)}`,
    day,
    night: hour < 6 || hour >= 18,
  }
}

/** 按偏移从西到东排，读起来顺着太阳走；换季时顺序会自己跟着换 */
export function zoneClocks(at: Date): ZoneClock[] {
  return ZONES.map((item) => zoneClock(at, item)).sort((a, b) => a.offset - b.offset)
}
