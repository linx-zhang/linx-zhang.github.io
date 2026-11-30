/**
 * 股票跟踪的纯逻辑层：解析「行情 + 结论」合并 JSON、算本地指标、拼给豆包的提示词。
 *
 * 页面不直接调用 AI，也不自己抓行情。用户把关注名单交给豆包，豆包按固定格式
 * 返回合并结果；页面负责校验数据、计算指标并绘图。这样只保留一条复制链路。
 */

export type StockTrend = 'up' | 'flat' | 'down'
export type StockStance = 'bull' | 'neutral' | 'bear' | 'unknown'

export interface StockBar {
  date: string
  close: number
  /** 日 K 需要的三价；豆包只给了收盘价时留空，页面退回趋势图 */
  open?: number
  high?: number
  low?: number
  volume?: number
}

export interface StockSeries {
  code: string
  name: string
  source?: string
  bars: StockBar[]
}

export interface StockMetrics {
  last: number
  previous: number | null
  changePct: number | null
  ma5: number | null
  ma10: number | null
  ma20: number | null
  rsi14: number | null
  volatility20: number | null
  drawdown20: number | null
  return5: number | null
  return20: number | null
  trend: StockTrend
}

export interface StockLevels {
  support: number | null
  resistance: number | null
  risk: number | null
}

export interface AiStockNote {
  code: string
  name: string
  score: number | null
  stance: StockStance
  summary: string
  levels: StockLevels
  risks: string[]
  catalysts: string[]
  checklist: string[]
}

/** 一只标的的行情、取数日期和研究结论 */
export interface TrackedStock extends StockSeries {
  asOf: string
  note: AiStockNote
}

/** 页面只需要这一份合并结果，不再拆成行情和结论两次粘贴 */
export interface TrackReport {
  summary: string
  marketNote: string
  generatedAt: string
  errors: string[]
  stocks: TrackedStock[]
}

const MAX_BARS = 500
const MAX_WATCHLIST = 12

function fail(message: string): never {
  throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 允许直接粘贴 ```json 围栏，或前后带一句说明的 JSON */
function readJson(text: string): unknown {
  const trimmed = text.trim()
  if (!trimmed) fail('内容为空，请先粘贴豆包返回的 JSON。')
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenced ? fenced[1].trim() : trimmed
  const start = body.search(/[[{]/)
  if (start < 0) fail('没有找到 JSON 对象或数组。')
  const end = Math.max(body.lastIndexOf('}'), body.lastIndexOf(']'))
  if (end <= start) fail('JSON 结构不完整，缺少结尾括号。')
  try {
    return JSON.parse(body.slice(start, end + 1))
  } catch (err) {
    const detail = err instanceof Error ? err.message : '格式错误'
    fail(`JSON 解析失败：${detail}`)
  }
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(/,/g, ''))
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => asString(item)).filter(Boolean)
}

function normalizeDate(value: unknown): string {
  const text = asString(value)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) fail(`日期「${text || '空'}」不是 YYYY-MM-DD。`)
  if (!Number.isFinite(Date.parse(`${text}T00:00:00Z`))) fail(`日期「${text}」无效。`)
  return text
}

function readBars(value: unknown, code: string): StockBar[] {
  if (!Array.isArray(value)) fail(`${code} 缺少 bars 数组。`)
  if (value.length > MAX_BARS) fail(`${code} 的 bars 超过 ${MAX_BARS} 条，请先截取。`)
  if (value.length < 2) fail(`${code} 至少需要 2 个交易日。`)

  const bars = value.map((item, index) => {
    if (!isRecord(item)) fail(`${code} 的第 ${index + 1} 条行情不是对象。`)
    const close = asNumber(item.close)
    if (close === null || close <= 0) fail(`${code} 的第 ${index + 1} 条 close 必须是正数。`)

    const open = asNumber(item.open)
    const high = asNumber(item.high)
    const low = asNumber(item.low)
    // OHLC 必须成组：只剩收盘价可以画趋势，但缺一根 high/low 就画不出可信影线，
    // 与其补造日内价，不如整只标的退回趋势图。
    const hasAnyOhlc = open !== null || high !== null || low !== null
    const hasOhlc = open !== null && high !== null && low !== null
    if (hasAnyOhlc && !hasOhlc) fail(`${code} 的 ${asString(item.date) || `第 ${index + 1} 条`} 只给了部分 open/high/low。`)
    if (hasOhlc) {
      if (open <= 0 || high <= 0 || low <= 0) fail(`${code} 的 ${asString(item.date) || `第 ${index + 1} 条`} OHLC 必须是正数。`)
      if (high < Math.max(open, close) || low > Math.min(open, close) || high < low) {
        fail(`${code} 的 ${asString(item.date) || `第 ${index + 1} 条`} OHLC 关系不成立：low ≤ open/close ≤ high。`)
      }
    }

    return {
      date: normalizeDate(item.date),
      close,
      ...(hasOhlc ? { open, high, low } : {}),
      volume: asNumber(item.volume) ?? undefined,
    }
  })

  const seen = new Set<string>()
  for (const bar of bars) {
    if (seen.has(bar.date)) fail(`${code} 的日期 ${bar.date} 重复，请每天只保留一条。`)
    seen.add(bar.date)
  }
  // 指标和 SVG 的 x 下标都按数组顺序取，先统一升序，免得上游给出倒序
  return bars.sort((a, b) => a.date.localeCompare(b.date))
}

/** 日 K 需要每根 bar 都有合法 OHLC；否则只能画趋势图 */
export function hasCandleData(stock: StockSeries): boolean {
  if (stock.bars.length < 2) return false
  return stock.bars.every((bar) => (
    Number.isFinite(bar.open)
    && Number.isFinite(bar.high)
    && Number.isFinite(bar.low)
    && (bar.high as number) >= Math.max(bar.open as number, bar.close)
    && (bar.low as number) <= Math.min(bar.open as number, bar.close)
  ))
}

function readSeries(value: unknown): StockSeries {
  if (!isRecord(value)) fail('每只标的必须是一个对象。')
  const code = asString(value.code)
  if (!code) fail('标的缺少 code。')
  const name = asString(value.name, code)
  return {
    code,
    name,
    source: asString(value.source) || undefined,
    bars: readBars(value.bars, code),
  }
}

const STANCE_ALIASES: Record<string, StockStance> = {
  bull: 'bull',
  buy: 'bull',
  up: 'bull',
  positive: 'bull',
  '看多': 'bull',
  '偏多': 'bull',
  '积极': 'bull',
  neutral: 'neutral',
  hold: 'neutral',
  watch: 'neutral',
  range: 'neutral',
  '中性': 'neutral',
  '观望': 'neutral',
  '震荡': 'neutral',
  bear: 'bear',
  sell: 'bear',
  down: 'bear',
  negative: 'bear',
  '看空': 'bear',
  '偏空': 'bear',
  '谨慎': 'bear',
  '回避': 'bear',
}

function readStance(value: unknown): StockStance {
  const key = asString(value).toLowerCase()
  return STANCE_ALIASES[key] ?? 'unknown'
}

function readLevels(value: unknown): StockLevels {
  const levels = isRecord(value) ? value : {}
  return {
    support: asNumber(levels.support),
    resistance: asNumber(levels.resistance),
    risk: asNumber(levels.risk ?? levels.stop_loss ?? levels.stopLoss),
  }
}

function readNote(value: Record<string, unknown>): AiStockNote {
  const code = asString(value.code)
  if (!code) fail('每只标的必须有 code。')
  const numericScore = asNumber(value.score)
  return {
    code,
    name: asString(value.name, code),
    score: numericScore === null ? null : Math.max(0, Math.min(100, Math.round(numericScore))),
    stance: readStance(value.stance ?? value.bias ?? value.action),
    summary: asString(value.summary ?? value.thesis),
    levels: readLevels(value.levels),
    risks: asStringList(value.risks),
    catalysts: asStringList(value.catalysts),
    checklist: asStringList(value.checklist),
  }
}

/** 解析豆包返回的合并 JSON；行情和结论来自同一只标的对象 */
export function parseTrackReport(text: string): TrackReport {
  const json = readJson(text)
  if (!isRecord(json)) fail('最外层必须是对象。')
  if (!Array.isArray(json.stocks)) fail('缺少 stocks 数组。')

  const stocks = json.stocks.map((item): TrackedStock => {
    if (!isRecord(item)) fail('stocks 里的每一项都必须是对象。')
    const series = readSeries(item)
    const note = readNote(item)
    const asOf = asString(item.asOf ?? item.as_of) || series.bars[series.bars.length - 1].date
    return { ...series, asOf, note }
  })

  const codes = new Set<string>()
  for (const stock of stocks) {
    if (codes.has(stock.code)) fail(`标的代码 ${stock.code} 重复。`)
    codes.add(stock.code)
  }

  const errors = asStringList(json.errors)
  if (stocks.length === 0 && errors.length === 0) {
    fail('没有可展示的标的，也没有 errors 说明。')
  }

  return {
    summary: asString(json.summary),
    marketNote: asString(json.marketNote ?? json.market_note),
    generatedAt: asString(json.generatedAt ?? json.generated_at),
    errors,
    stocks,
  }
}

/* ---------------------------------------------------------------------------
 * 本机缓存
 *
 * 豆包那份 JSON 是「取一次、看几天」的慢数据（一条 30 根 K 线、几百字节到几 KB），
 * 每次打开页面都要重新找豆包要一遍不现实。所以解析成功后把原文存进 localStorage，
 * 下次进来先渲染缓存，粘贴新结果再覆盖。缓存只是增强：任何读写失败都静默降级成
 * 「没有缓存」，不能让页面白屏。
 * ------------------------------------------------------------------------- */

export const STOCK_CACHE_KEY = 'tools.stock.v1'

export interface StockCache {
  /** ISO 时间，用来在页面上标注「缓存于 …」 */
  savedAt: string
  watchlist: string
  reportText: string
  /** 读的时候就解析好，避免组件里再写一次 try/catch */
  report: TrackReport
}

/** 只用到这三个方法，测试里传个假对象即可，不必造整个 Storage */
export interface CacheStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function stockStorage(): CacheStorage | null {
  try {
    // 隐私模式或禁用站点数据时，读 window.localStorage 这个 getter 本身就会抛
    if (typeof window === 'undefined') return null
    return window.localStorage
  } catch {
    return null
  }
}

export function readStockCache(storage: CacheStorage | null = stockStorage()): StockCache | null {
  if (!storage) return null
  let raw: string | null = null
  try {
    raw = storage.getItem(STOCK_CACHE_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const reportText = asString(parsed.reportText)
    if (!reportText) return null
    return {
      savedAt: asString(parsed.savedAt),
      watchlist: asString(parsed.watchlist),
      reportText,
      // 缓存可能来自旧版本格式；解析不过就当没缓存，而不是把报错抛到首屏
      report: parseTrackReport(reportText),
    }
  } catch {
    return null
  }
}

export function writeStockCache(
  input: { watchlist: string; reportText: string },
  storage: CacheStorage | null = stockStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(STOCK_CACHE_KEY, JSON.stringify({
      savedAt: new Date().toISOString(),
      watchlist: input.watchlist,
      reportText: input.reportText,
    }))
    return true
  } catch {
    // 配额满（Safari 隐私模式 0 配额）或其它写入失败：缓存丢了也不影响当前这一轮
    return false
  }
}

export function clearStockCache(storage: CacheStorage | null = stockStorage()): void {
  if (!storage) return
  try {
    storage.removeItem(STOCK_CACHE_KEY)
  } catch {
    /* 清不掉就算了，下次写入会覆盖 */
  }
}

function average(values: number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function sma(closes: number[], period: number): number | null {
  if (closes.length < period) return null
  return average(closes.slice(-period))
}

function pctChange(closes: number[], days: number): number | null {
  if (closes.length <= days) return null
  const base = closes[closes.length - 1 - days]
  if (base === 0) return null
  return (closes[closes.length - 1] / base - 1) * 100
}

function rsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null
  let gain = 0
  let loss = 0
  for (let index = closes.length - period; index < closes.length; index += 1) {
    const delta = closes[index] - closes[index - 1]
    if (delta >= 0) gain += delta
    else loss -= delta
  }
  const avgGain = gain / period
  const avgLoss = loss / period
  if (avgLoss === 0) return 100
  return 100 - 100 / (1 + avgGain / avgLoss)
}

function annualizedVolatility(closes: number[], window = 20): number | null {
  if (closes.length < 3) return null
  const start = Math.max(1, closes.length - window)
  const returns: number[] = []
  for (let index = start; index < closes.length; index += 1) {
    const previous = closes[index - 1]
    if (previous <= 0) continue
    returns.push(Math.log(closes[index] / previous))
  }
  if (returns.length < 2) return null
  const mean = average(returns) ?? 0
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1)
  return Math.sqrt(variance) * Math.sqrt(252) * 100
}

function maxDrawdown(closes: number[], window = 20): number | null {
  if (closes.length < 2) return null
  const points = closes.slice(-window)
  let peak = points[0]
  let worst = 0
  for (const close of points) {
    if (close > peak) peak = close
    if (peak > 0) worst = Math.min(worst, (close / peak - 1) * 100)
  }
  return worst
}

export function computeMetrics(stock: StockSeries): StockMetrics {
  const closes = stock.bars.map((bar) => bar.close)
  const last = closes[closes.length - 1]
  const previous = closes.length >= 2 ? closes[closes.length - 2] : null
  const ma5 = sma(closes, 5)
  const ma10 = sma(closes, 10)
  const ma20 = sma(closes, 20)
  const changePct = previous === null ? null : (last / previous - 1) * 100

  let trend: StockTrend = 'flat'
  if (ma20 !== null) {
    if (last > ma20 && (ma5 === null || ma5 >= ma20)) trend = 'up'
    else if (last < ma20 && (ma5 === null || ma5 <= ma20)) trend = 'down'
  }

  return {
    last,
    previous,
    changePct,
    ma5,
    ma10,
    ma20,
    rsi14: rsi(closes),
    volatility20: annualizedVolatility(closes),
    drawdown20: maxDrawdown(closes),
    return5: pctChange(closes, 5),
    return20: pctChange(closes, 20),
    trend,
  }
}

export const STANCE_LABEL: Record<StockStance, string> = {
  bull: '偏多',
  neutral: '中性',
  bear: '谨慎',
  unknown: '待补充',
}

export const TREND_LABEL: Record<StockTrend, string> = {
  up: '偏强',
  flat: '震荡',
  down: '偏弱',
}

/** 粘贴名单时支持换行、中文逗号、顿号、分号，最多 12 只 */
export function splitWatchlist(text: string): string[] {
  const seen = new Set<string>()
  const items: string[] = []
  for (const raw of text.split(/[\n,，、;；]+/)) {
    const name = raw.trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    items.push(name)
  }
  return items.slice(0, MAX_WATCHLIST)
}

export const TRACK_FORMAT_TEXT = `{
  "generatedAt": "2026-11-30",
  "summary": "一句话概括本轮观察",
  "marketNote": "市场环境或板块背景，可留空",
  "errors": [],
  "stocks": [
    {
      "code": "600519",
      "name": "贵州茅台",
      "source": "同花顺，2026-11-27",
      "asOf": "2026-11-27",
      "bars": [
        { "date": "2026-11-24", "open": 1452.00, "high": 1468.00, "low": 1448.00, "close": 1460.00 },
        { "date": "2026-11-25", "open": 1461.00, "high": 1480.00, "low": 1455.00, "close": 1474.84 },
        { "date": "2026-11-26", "open": 1475.00, "high": 1478.00, "low": 1462.00, "close": 1469.00 },
        { "date": "2026-11-27", "open": 1468.00, "high": 1482.00, "low": 1464.00, "close": 1472.36 }
      ],
      "score": 72,
      "stance": "bull",
      "summary": "趋势与风险的中性描述",
      "levels": { "support": 1439, "resistance": 1486, "risk": 1402 },
      "risks": ["风险点 1"],
      "catalysts": ["观察点 1"],
      "checklist": ["需要继续核对的指标或事件"]
    }
  ]
}`

/** 生成给豆包的完整任务说明；格式示例由页面另附或一起复制 */
export function buildTrackPrompt(watchlist: string): string {
  const names = splitWatchlist(watchlist)
  if (names.length === 0) fail('先填写至少一个关注标的。')

  return `你是股票研究助手。我的关注名单是：${names.join('、')}。

请使用你能核验的公开行情数据，返回一份“行情 + 研究结论”的合并 JSON。这份 JSON 会直接粘贴回我的本地页面，用于计算指标和画图。

【行情要求】
1. 每只标的给最近 30 个交易日的日 K；不足 30 日就给全部可得数据，但至少 20 个交易日。
2. 每根 bar 同时给 open / high / low / close，且满足 low ≤ open/close ≤ high；同一天只能有一条，date 用 YYYY-MM-DD，价格为正数。
3. 如果你只能核验收盘价、拿不到 open/high/low，就把这只标的的 open/high/low 全部省略，页面会退回趋势图；不要只填一部分或编一个日内价。
4. bars 按日期升序，不要用相邻日期价格补缺失。
5. source 写具体来源，asOf 写最新交易日。代码不确定时可以填常用代码或唯一简称，但同一份结果里不能重复。
6. 名称是简称、泛称或带“xx”时，按最常用的指数/ETF/股票补全 name；有歧义就选最常用并说明。
7. 无法核验某只标的的价格，就不要编造：把它放进 errors，stocks 里省略。
8. 如果你没有联网能力，也只返回 errors，不要凭记忆生成 K 线。

【结论要求】
1. 只基于你返回的行情和可核验信息做归纳，不构成投资建议，不写“立即买入/卖出”。
2. score 为 0–100 的研究评分；stance 只能是 bull / neutral / bear。
3. summary 描述趋势、动能与风险；levels 没有把握就填 null。
4. risks / catalysts / checklist 各 0–4 条，尽量短。

【输出要求】
只输出一个 JSON 对象，不要 Markdown 代码块，不要解释。严格按下面附带的 JSON 格式示例输出。`
}

/** 一键复制：任务说明 + 格式示例，粘贴到豆包一次即可 */
export function buildTrackBundle(watchlist: string): string {
  return `${buildTrackPrompt(watchlist)}\n\n【JSON 格式示例】\n${TRACK_FORMAT_TEXT}`
}

const SAMPLE_DATES = [
  '2026-10-08', '2026-10-09', '2026-10-12', '2026-10-13', '2026-10-14',
  '2026-10-15', '2026-10-16', '2026-10-19', '2026-10-20', '2026-10-21',
  '2026-10-22', '2026-10-23', '2026-10-26', '2026-10-27', '2026-10-28',
  '2026-10-29', '2026-10-30', '2026-11-02', '2026-11-03', '2026-11-04',
  '2026-11-05', '2026-11-06', '2026-11-09', '2026-11-10', '2026-11-11',
  '2026-11-12', '2026-11-13', '2026-11-16', '2026-11-17', '2026-11-18',
  '2026-11-19', '2026-11-20', '2026-11-23', '2026-11-24', '2026-11-25',
  '2026-11-26', '2026-11-27',
]

const SAMPLE_SERIES = [
  {
    code: '000510',
    name: '中证A500',
    closes: [
      4476.78, 4472.70, 4447.20, 4431.90, 4379.88, 4326.84, 4320.72, 4324.80,
      4304.40, 4268.70, 4189.14, 4261.56, 4262.58, 4205.46, 4235.04, 4193.22,
      4146.30, 4166.70, 4173.84, 4258.50, 4278.90, 4206.48, 4212.60, 4217.70,
      4233.00, 4196.28, 4164.66, 4135.08, 4122.84, 4139.16, 4141.20, 4098.36,
      4103.46, 4113.66, 4049.40, 4038.18, 4245.24,
    ],
  },
  {
    code: '000300',
    name: '沪深300',
    closes: [
      4389.00, 4385.00, 4360.00, 4345.00, 4294.00, 4242.00, 4236.00, 4240.00,
      4220.00, 4185.00, 4107.00, 4178.00, 4179.00, 4123.00, 4152.00, 4111.00,
      4065.00, 4085.00, 4092.00, 4175.00, 4195.00, 4124.00, 4130.00, 4135.00,
      4150.00, 4114.00, 4083.00, 4054.00, 4042.00, 4058.00, 4060.00, 4018.00,
      4023.00, 4033.00, 3970.00, 3959.00, 4162.00,
    ],
  },
  {
    code: 'SPX',
    name: '标普500',
    closes: [
      6822.00, 6809.00, 6788.00, 6795.00, 6772.00, 6760.00, 6748.00, 6755.00,
      6739.00, 6745.00, 6758.00, 6770.00, 6762.00, 6774.00, 6790.00, 6802.00,
      6815.00, 6822.00, 6834.00, 6841.00, 6832.00, 6845.00, 6858.00, 6864.00,
      6872.00, 6859.00, 6871.00, 6886.00, 6894.00, 6902.00, 6910.00, 6898.00,
      6912.00, 6920.00, 6915.00, 6928.00, 6942.00,
    ],
  },
  {
    code: 'NDX',
    name: '纳斯达克100',
    closes: [
      24750.00, 24710.00, 24620.00, 24680.00, 24530.00, 24470.00, 24430.00,
      24490.00, 24390.00, 24470.00, 24560.00, 24650.00, 24690.00, 24760.00,
      24840.00, 24920.00, 24980.00, 25060.00, 25140.00, 25230.00, 25180.00,
      25260.00, 25340.00, 25410.00, 25490.00, 25560.00, 25480.00, 25590.00,
      25670.00, 25740.00, 25820.00, 25760.00, 25890.00, 25970.00, 25920.00,
      26040.00, 26120.00,
    ],
  },
]

/** 示例只用于演示日 K 与趋势切换，合成 OHLC，不是真实行情 */
function createSampleBars(closes: number[], seed: number): StockBar[] {
  return closes.map((close, index) => {
    const previous = index === 0 ? close : closes[index - 1]
    const gap = (((index + seed * 3) * 17) % 19 - 9) / 1800
    const open = Math.round(previous * (1 + gap) * 100) / 100
    const span = 0.004 + ((index + seed) % 4) / 1000
    const wick = 0.002 + ((index + seed * 2) % 3) / 1000
    return {
      date: SAMPLE_DATES[index],
      open,
      high: Math.round(Math.max(open, close) * (1 + span) * 100) / 100,
      low: Math.round(Math.min(open, close) * (1 - wick) * 100) / 100,
      close,
    }
  })
}

const SAMPLE_NOTES = [
  {
    code: '000510',
    name: '中证A500',
    score: 64,
    stance: 'neutral' as const,
    summary: '10 月底回落后在 4050 附近获得支撑，11 月 27 日放量反弹并回到 MA20 上方；但 MA5 尚未上穿 MA20，趋势待确认。',
    levels: { support: 4040, resistance: 4270, risk: 3970 },
    risks: ['反弹持续性依赖成交量', '中小盘风格切换'],
    catalysts: ['宽基资金流入', '政策与流动性预期'],
    checklist: ['观察能否站上 MA20', '跟踪 4270 附近压力'],
  },
  {
    code: '000300',
    name: '沪深300',
    score: 65,
    stance: 'neutral' as const,
    summary: '随大盘修复，11 月 27 日放量上行并回到短期均线上方；仍处于区间震荡，适合作为宽基观察锚。',
    levels: { support: 3960, resistance: 4190, risk: 3900 },
    risks: ['指数冲高后回落', '权重板块分化'],
    catalysts: ['政策与流动性预期', '机构资金方向'],
    checklist: ['跟踪 4190 附近压力', '观察成交量能否延续'],
  },
  {
    code: 'SPX',
    name: '标普500',
    score: 70,
    stance: 'bull' as const,
    summary: '近 20 日缓步上行，回撤有限，收盘价保持在 MA20 上方；短线偏强但追高风险上升。',
    levels: { support: 6780, resistance: 6960, risk: 6690 },
    risks: ['估值处于高位', '利率预期反复'],
    catalysts: ['盈利预期上修', '风险偏好回升'],
    checklist: ['观察 6960 能否放量突破', '跟踪 MA20 支撑'],
  },
  {
    code: 'NDX',
    name: '纳斯达克100',
    score: 73,
    stance: 'bull' as const,
    summary: '科技权重推动指数稳步上行，短期均线多头排列；波动率偏低，但高位回撤风险不能忽略。',
    levels: { support: 24750, resistance: 26200, risk: 24300 },
    risks: ['科技权重集中度高', '利率上行压制估值'],
    catalysts: ['AI 资本开支预期', '龙头公司业绩'],
    checklist: ['观察 26200 附近压力', '跟踪 20 日最大回撤'],
  },
]

export const SAMPLE_STOCK_DATA: StockSeries[] = SAMPLE_SERIES.map((item, index) => ({
  code: item.code,
  name: item.name,
  source: '示例合成 OHLC，非真实行情',
  bars: createSampleBars(item.closes, index),
}))

export const SAMPLE_WATCHLIST = '中证A500、沪深300、标普500、纳斯达克100'

export const SAMPLE_TRACK_TEXT = JSON.stringify(
  {
    generatedAt: '2026-11-30',
    summary: '示例结论：四只宽基整体偏强，A500 与沪深300 仍在修复，标普500 和纳斯达克100 趋势更顺。',
    marketNote: '示例为合成数据，只演示日 K、趋势图和 RSI 热度条，不代表真实行情或投资建议。',
    errors: [],
    stocks: SAMPLE_STOCK_DATA.map((stock) => ({
      ...stock,
      asOf: stock.bars[stock.bars.length - 1].date,
      ...SAMPLE_NOTES.find((note) => note.code === stock.code)!,
    })),
  },
  null,
  2,
)
