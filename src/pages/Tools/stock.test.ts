import { describe, expect, it } from 'vitest'
import {
  STOCK_CACHE_KEY,
  buildTrackBundle,
  buildTrackPrompt,
  clearStockCache,
  computeMetrics,
  hasCandleData,
  parseTrackReport,
  readStockCache,
  splitWatchlist,
  writeStockCache,
  type CacheStorage,
  type StockSeries,
} from './stock'

/** 内存版 Storage：只实现 get/set/remove，够覆盖缓存的读写路径 */
function memoryStorage(seed: Record<string, string> = {}): CacheStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
  }
}

function series(closes: number[]): StockSeries {
  return {
    code: 'TEST',
    name: '测试标的',
    bars: closes.map((close, index) => ({
      date: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
      close,
    })),
  }
}

function combined(stocks: unknown[], errors: string[] = []): string {
  return JSON.stringify({ summary: '观察', generatedAt: '2026-11-30', errors, stocks })
}

describe('关注名单', () => {
  it('支持换行、顿号、逗号、分号，去重并限制 12 只', () => {
    expect(splitWatchlist('中证A500、沪深300\n标普500，xx银行;中证A500')).toEqual([
      '中证A500', '沪深300', '标普500', 'xx银行',
    ])
    const many = Array.from({ length: 15 }, (_, index) => `标的${index + 1}`).join('\n')
    expect(splitWatchlist(many)).toHaveLength(12)
  })
})

describe('合并 JSON 解析', () => {
  it('一份 JSON 同时取出行情和结论，asOf 缺省时使用最后一根 K 线', () => {
    const report = parseTrackReport(combined([{
      code: '000510',
      name: '中证A500',
      source: '东方财富',
      bars: [
        { date: '2026-11-26', open: 4.10, high: 4.19, low: 4.08, close: 4.12 },
        { date: '2026-11-27', open: 4.13, high: 4.22, low: 4.10, close: 4.18 },
      ],
      score: 68,
      stance: '中性',
      summary: '区间震荡',
      levels: { support: 4.05, resistance: 4.25, stop_loss: 3.98 },
      risks: ['回落'],
      catalysts: ['政策'],
      checklist: ['看量能'],
    }]))
    expect(report.stocks[0].bars.map((bar) => bar.close)).toEqual([4.12, 4.18])
    expect(report.stocks[0].bars[0].open).toBe(4.10)
    expect(report.stocks[0].asOf).toBe('2026-11-27')
    expect(report.stocks[0].note.score).toBe(68)
    expect(report.stocks[0].note.stance).toBe('neutral')
    expect(report.stocks[0].note.levels.risk).toBe(3.98)
  })

  it('允许 JSON 围栏和 errors；全部失败时可返回空 stocks', () => {
    const text = '```json\n' + combined([], ['标普500 行情无法核验']) + '\n```'
    const report = parseTrackReport(text)
    expect(report.stocks).toHaveLength(0)
    expect(report.errors).toEqual(['标普500 行情无法核验'])
  })

  it('同一天重复、负价格和重复代码会被拒绝', () => {
    expect(() => parseTrackReport(combined([{
      code: 'X',
      bars: [
        { date: '2026-11-26', close: 1 },
        { date: '2026-11-26', close: 2 },
      ],
      score: 1,
    }]))).toThrow('重复')
    expect(() => parseTrackReport(combined([{
      code: 'X',
      bars: [{ date: '2026-11-26', close: -1 }, { date: '2026-11-27', close: 2 }],
      score: 1,
    }]))).toThrow('正数')
    expect(() => parseTrackReport(combined([
      { code: 'X', bars: [{ date: '2026-11-26', close: 1 }, { date: '2026-11-27', close: 2 }] },
      { code: 'X', bars: [{ date: '2026-11-26', close: 1 }, { date: '2026-11-27', close: 2 }] },
    ]))).toThrow('重复')
  })

  it('OHLC 必须成组且关系合法，纯收盘价只能画趋势图', () => {
    expect(() => parseTrackReport(combined([{
      code: 'X',
      bars: [
        { date: '2026-11-26', open: 4.1, close: 4.2 },
        { date: '2026-11-27', open: 4.2, high: 4.4, low: 4.1, close: 4.3 },
      ],
    }]))).toThrow('部分 open/high/low')

    expect(() => parseTrackReport(combined([{
      code: 'X',
      bars: [
        { date: '2026-11-26', open: 4.1, high: 4.15, low: 4.05, close: 4.3 },
        { date: '2026-11-27', open: 4.2, high: 4.4, low: 4.1, close: 4.3 },
      ],
    }]))).toThrow('OHLC 关系不成立')

    const closeOnly = parseTrackReport(combined([{
      code: 'X',
      bars: [
        { date: '2026-11-26', close: 4.12 },
        { date: '2026-11-27', close: 4.18 },
      ],
    }]))
    expect(hasCandleData(closeOnly.stocks[0])).toBe(false)
  })

  it('没有 stocks 也没有 errors 时明确报错', () => {
    expect(() => parseTrackReport(combined([]))).toThrow('没有可展示')
  })
})

describe('本地指标', () => {
  it('连续上涨时 MA、RSI、趋势都按预期', () => {
    const metrics = computeMetrics(series(Array.from({ length: 30 }, (_, index) => index + 1)))
    expect(metrics.last).toBe(30)
    expect(metrics.ma5).toBe(28)
    expect(metrics.ma20).toBe(20.5)
    expect(metrics.rsi14).toBe(100)
    expect(metrics.trend).toBe('up')
    expect(metrics.return5).toBeCloseTo((30 / 25 - 1) * 100)
    expect(metrics.drawdown20).toBe(0)
  })

  it('样本不足时指标返回 null，不硬编一个值', () => {
    const metrics = computeMetrics(series([10, 11]))
    expect(metrics.ma20).toBeNull()
    expect(metrics.rsi14).toBeNull()
    expect(metrics.return20).toBeNull()
  })
})

describe('复制给豆包的内容', () => {
  it('提示词带关注名单、数据防编造规则和结论边界', () => {
    const prompt = buildTrackPrompt('中证A500、沪深300、标普500')
    expect(prompt).toContain('中证A500、沪深300、标普500')
    expect(prompt).toContain('不要凭记忆生成 K 线')
    expect(prompt).toContain('不构成投资建议')
    expect(prompt).toContain('至少 20 个交易日')
    expect(prompt).toContain('open / high / low / close')
    expect(prompt).toContain('退回趋势图')
  })

  it('一键复制包含任务说明和一份 JSON 格式示例', () => {
    const bundle = buildTrackBundle('中证A500')
    expect(bundle).toContain('【JSON 格式示例】')
    expect(bundle).toContain('"bars"')
    expect(bundle).toContain('"stance"')
    expect(bundle.split('"bars"').length - 1).toBe(1)
  })

  it('名单为空时拒绝生成', () => {
    expect(() => buildTrackPrompt(' , 、 \n')).toThrow('至少一个')
  })
})

describe('本机缓存', () => {
  const reportText = combined([{
    code: '000510',
    name: '中证A500',
    bars: [
      { date: '2026-11-26', close: 4100 },
      { date: '2026-11-27', close: 4245.24 },
    ],
  }])

  it('写入后能读回原文、名单和解析结果', () => {
    const storage = memoryStorage()
    expect(writeStockCache({ watchlist: '中证A500', reportText }, storage)).toBe(true)
    const cached = readStockCache(storage)
    expect(cached?.watchlist).toBe('中证A500')
    expect(cached?.reportText).toBe(reportText)
    expect(cached?.report.stocks[0].name).toBe('中证A500')
    expect(cached?.report.stocks[0].bars).toHaveLength(2)
    expect(Date.parse(cached?.savedAt ?? '')).toBeGreaterThan(0)
  })

  it('没写过或清空后返回 null，不是空壳对象', () => {
    const storage = memoryStorage()
    expect(readStockCache(storage)).toBeNull()
    writeStockCache({ watchlist: 'x', reportText }, storage)
    clearStockCache(storage)
    expect(storage.data.has(STOCK_CACHE_KEY)).toBe(false)
    expect(readStockCache(storage)).toBeNull()
  })

  it('存储里是坏 JSON 或旧格式时当作没有缓存，不抛错', () => {
    expect(readStockCache(memoryStorage({ [STOCK_CACHE_KEY]: '{断的' }))).toBeNull()
    expect(readStockCache(memoryStorage({ [STOCK_CACHE_KEY]: '{"watchlist":"x"}' }))).toBeNull()
    // JSON 能解析但 reportText 本身不是合法跟踪结果：同样降级
    expect(readStockCache(memoryStorage({
      [STOCK_CACHE_KEY]: JSON.stringify({ watchlist: 'x', reportText: '{"stocks": 1}' }),
    }))).toBeNull()
  })

  it('localStorage 不可用（隐私模式）时写入失败即返回 false，读取返回 null', () => {
    expect(readStockCache(null)).toBeNull()
    expect(writeStockCache({ watchlist: 'x', reportText }, null)).toBe(false)
    expect(() => clearStockCache(null)).not.toThrow()
  })

  it('写入抛异常（配额满）时返回 false，不把错误抛到界面', () => {
    const full: CacheStorage = {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError') },
      removeItem: () => {},
    }
    expect(writeStockCache({ watchlist: 'x', reportText }, full)).toBe(false)
  })
})
