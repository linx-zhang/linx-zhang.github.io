import { useMemo, useState, type PointerEvent } from 'react'
import { useCopy } from '@/hooks/useCopy'
import './StockTool.css'
import {
  SAMPLE_TRACK_TEXT,
  SAMPLE_WATCHLIST,
  STANCE_LABEL,
  TRACK_FORMAT_TEXT,
  TREND_LABEL,
  buildTrackBundle,
  clearStockCache,
  computeMetrics,
  hasCandleData,
  parseTrackReport,
  readStockCache,
  splitWatchlist,
  writeStockCache,
  type StockMetrics,
  type StockSeries,
  type StockStance,
  type TrackedStock,
  type TrackReport,
} from './stock'

const CHART = { width: 760, height: 272, left: 54, right: 18, top: 16, bottom: 30 }

function fmt(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toFixed(digits)
}

function fmtPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value < 10 ? value.toFixed(3) : value.toFixed(2)
}

function fmtPct(value: number | null): string {
  if (value === null) return '—'
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`
}

function priceTone(value: number | null): string {
  if (value === null || value === 0) return ''
  return value > 0 ? 'is-up' : 'is-down'
}

function movingAverage(values: number[], period: number): (number | null)[] {
  const output: (number | null)[] = []
  let sum = 0
  for (let index = 0; index < values.length; index += 1) {
    sum += values[index]
    if (index >= period) sum -= values[index - period]
    output.push(index >= period - 1 ? sum / period : null)
  }
  return output
}

interface ChartData {
  xAt: (index: number) => number
  yAt: (value: number) => number
  closePath: string
  ma5Path: string
  ma20Path: string
  grid: { y: number; label: string }[]
  xLabels: { x: number; label: string; anchor: 'start' | 'middle' | 'end' }[]
}

type ChartMode = 'line' | 'candle'

function buildChart(stock: StockSeries, mode: ChartMode): ChartData {
  const bars = stock.bars
  const closes = bars.map((bar) => bar.close)
  const ma5 = movingAverage(closes, 5)
  const ma20 = movingAverage(closes, 20)
  // 日 K 的纵轴要容下影线，不能只按收盘价；趋势图则连同均线一起算进范围，
  // 否则 MA20 会在前期贴近上沿时被裁掉。
  const rangeValues = mode === 'candle'
    ? bars.flatMap((bar) => [bar.high, bar.low, bar.open, bar.close])
        .filter((value): value is number => value !== undefined)
    : closes.concat(
        ma5.filter((value): value is number => value !== null),
        ma20.filter((value): value is number => value !== null),
      )
  let min = Math.min(...rangeValues)
  let max = Math.max(...rangeValues)
  if (max === min) {
    max += 1
    min -= 1
  }
  const pad = (max - min) * 0.08
  min -= pad
  max += pad
  const plotWidth = CHART.width - CHART.left - CHART.right
  const plotHeight = CHART.height - CHART.top - CHART.bottom
  const xAt = (index: number) => CHART.left + (index / Math.max(1, bars.length - 1)) * plotWidth
  const yAt = (value: number) => CHART.top + (1 - (value - min) / (max - min)) * plotHeight

  const linePath = (values: (number | null)[]) => {
    let started = false
    return values.reduce((path, value, index) => {
      if (value === null) return path
      const point = `${xAt(index)},${yAt(value)}`
      if (!started) {
        started = true
        return `M ${point}`
      }
      return `${path} L ${point}`
    }, '')
  }

  const grid = Array.from({ length: 4 }, (_, index) => {
    const value = max - ((max - min) / 3) * index
    return { y: yAt(value), label: fmtPrice(value) }
  })
  const labelStep = Math.max(1, Math.ceil(bars.length / 6))
  const xLabels = bars
    .map((bar, index) => ({ bar, index }))
    .filter(({ index }) => index % labelStep === 0 || index === bars.length - 1)
    .map(({ bar, index }) => ({
      x: index === bars.length - 1 ? CHART.width - CHART.right : xAt(index),
      label: bar.date.slice(5),
      anchor: index === bars.length - 1 ? 'end' as const : 'middle' as const,
    }))

  return {
    xAt,
    yAt,
    closePath: linePath(closes),
    ma5Path: linePath(ma5),
    ma20Path: linePath(ma20),
    grid,
    xLabels,
  }
}

interface StockChartProps {
  stock: StockSeries
  metrics: StockMetrics
  mode: ChartMode
  canCandle: boolean
  onModeChange: (mode: ChartMode) => void
}

/** 纯 SVG 图表：趋势图画收盘价 + MA5 + MA20，日 K 画影线 + 实体；hover 显示当日数值 */
function StockChart({ stock, metrics, mode, canCandle, onModeChange }: StockChartProps) {
  const [hover, setHover] = useState<number | null>(null)
  const model = useMemo(() => buildChart(stock, mode), [stock, mode])
  const bars = stock.bars
  const closes = bars.map((bar) => bar.close)
  const ma5 = movingAverage(closes, 5)
  const ma20 = movingAverage(closes, 20)
  const hoverBar = hover === null ? null : bars[hover]
  const hoverX = hover === null ? 0 : model.xAt(hover)
  const candleWidth = Math.min(12, Math.max(2.5, (
    (CHART.width - CHART.left - CHART.right) / bars.length
  ) * 0.62))

  const handleMove = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const localX = ((event.clientX - rect.left) / rect.width) * CHART.width
    const ratio = (localX - CHART.left) / (CHART.width - CHART.left - CHART.right)
    const index = Math.round(ratio * (bars.length - 1))
    setHover(Math.max(0, Math.min(bars.length - 1, index)))
  }

  return (
    <div className="stock-chart">
      <div className="stock-chart-head">
        <div>
          <span className="stock-chart-code">{stock.code}</span>
          <strong>{stock.name}</strong>
        </div>
        <div className="stock-chart-tools">
          <div className="stock-chart-legend" aria-hidden="true">
            {mode === 'line' ? (
              <>
                <span className="is-close">收盘</span>
                <span className="is-ma5">MA5</span>
                <span className="is-ma20">MA20</span>
              </>
            ) : (
              <>
                <span className="is-k-up">收涨</span>
                <span className="is-k-down">收跌</span>
              </>
            )}
          </div>
          <div className="stock-chart-toggle" role="group" aria-label="图表类型">
            <button
              type="button"
              className={mode === 'line' ? 'is-active' : ''}
              aria-pressed={mode === 'line'}
              onClick={() => onModeChange('line')}
            >
              趋势
            </button>
            <button
              type="button"
              className={mode === 'candle' ? 'is-active' : ''}
              aria-pressed={mode === 'candle'}
              disabled={!canCandle}
              title={canCandle ? '日 K' : '豆包没有返回 OHLC，暂时只能看趋势图'}
              onClick={() => onModeChange('candle')}
            >
              日K
            </button>
          </div>
        </div>
      </div>
      <div className="stock-chart-canvas">
        <svg
          viewBox={`0 0 ${CHART.width} ${CHART.height}`}
          role="img"
          aria-label={mode === 'line'
            ? `${stock.name} 最近 ${bars.length} 个交易日收盘价与均线`
            : `${stock.name} 最近 ${bars.length} 个交易日日 K 线`}
          onPointerMove={handleMove}
          onPointerLeave={() => setHover(null)}
        >
          {model.grid.map((item) => (
            <g key={item.y}>
              <line
                x1={CHART.left}
                y1={item.y}
                x2={CHART.width - CHART.right}
                y2={item.y}
                className="stock-grid-line"
              />
              <text x={CHART.left - 10} y={item.y + 4} className="stock-axis-label" textAnchor="end">
                {item.label}
              </text>
            </g>
          ))}
          {model.xLabels.map((item) => (
            <text
              key={`${item.x}-${item.label}`}
              x={item.x}
              y={CHART.height - 8}
              className="stock-axis-label"
              textAnchor={item.anchor}
            >
              {item.label}
            </text>
          ))}
          {mode === 'line' ? (
            <>
              <path d={model.ma20Path} className="stock-line is-ma20" />
              <path d={model.ma5Path} className="stock-line is-ma5" />
              <path d={model.closePath} className="stock-line is-close" />
            </>
          ) : (
            bars.map((bar, index) => {
              if (bar.open === undefined || bar.high === undefined || bar.low === undefined) return null
              const isUp = bar.close >= bar.open
              // 影线用 high/low，实体用开收；实体最薄 1.5px，避免十字星退化成看不到的线
              const bodyTop = Math.min(model.yAt(bar.open), model.yAt(bar.close))
              const bodyHeight = Math.max(1.5, Math.abs(model.yAt(bar.open) - model.yAt(bar.close)))
              return (
                <g key={bar.date}>
                  <line
                    x1={model.xAt(index)}
                    y1={model.yAt(bar.high)}
                    x2={model.xAt(index)}
                    y2={model.yAt(bar.low)}
                    className="stock-candle-wick"
                  />
                  <rect
                    x={model.xAt(index) - candleWidth / 2}
                    y={bodyTop}
                    width={candleWidth}
                    height={bodyHeight}
                    className={`stock-candle-body ${isUp ? 'is-up' : 'is-down'}`}
                  />
                </g>
              )
            })
          )}
          {hover !== null && hoverBar && (
            <g>
              <line
                x1={hoverX}
                y1={CHART.top}
                x2={hoverX}
                y2={CHART.height - CHART.bottom}
                className="stock-hover-line"
              />
              {mode === 'line' && (
                <circle cx={hoverX} cy={model.yAt(hoverBar.close)} r={4} className="stock-hover-dot" />
              )}
            </g>
          )}
        </svg>
        {hover !== null && hoverBar && (
          <div
            className="stock-chart-tip"
            style={{ left: `${Math.min(84, Math.max(16, (hoverX / CHART.width) * 100))}%` }}
          >
            <span>{hoverBar.date}</span>
            {mode === 'line' ? (
              <>
                <strong>{fmtPrice(hoverBar.close)}</strong>
                <span>MA5 {fmtPrice(ma5[hover])}</span>
                <span>MA20 {fmtPrice(ma20[hover])}</span>
              </>
            ) : (
              <>
                <strong>收 {fmtPrice(hoverBar.close)}</strong>
                <span>开 {fmtPrice(hoverBar.open)}</span>
                <span>高 {fmtPrice(hoverBar.high)} 低 {fmtPrice(hoverBar.low)}</span>
              </>
            )}
          </div>
        )}
      </div>
      <div className="stock-chart-foot">
        <span>近 {bars.length} 个交易日</span>
        <span className={priceTone(metrics.changePct)}>最新 {fmtPct(metrics.changePct)}</span>
      </div>
    </div>
  )
}

function MetricCard({ label, value, detail, tone = '' }: {
  label: string
  value: string
  detail?: string
  tone?: string
}) {
  return (
    <div className="stock-metric">
      <span>{label}</span>
      <strong className={tone}>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  )
}

function stanceClass(stance: StockStance): string {
  return `stock-stance is-${stance}`
}

function rsiLabel(value: number | null): string {
  if (value === null) return '样本不足'
  if (value >= 70) return '偏热'
  if (value <= 30) return '偏冷'
  return '中性'
}

function rsiTone(value: number | null): string {
  if (value === null) return ''
  if (value >= 70) return 'is-hot'
  if (value <= 30) return 'is-cold'
  return 'is-neutral'
}

/** RSI 热度条：0 冷 → 50 中性 → 100 热，只做颜色提示，不产生交易信号 */
function RsiMeter({ value }: { value: number | null }) {
  const clamped = value === null ? null : Math.max(0, Math.min(100, value))
  return (
    <div className="stock-rsi">
      <div className="stock-rsi-head">
        <span>RSI(14) 热度</span>
        <strong>
          {value === null ? '—' : value.toFixed(1)}
          <em className={rsiTone(value)}>{rsiLabel(value)}</em>
        </strong>
      </div>
      <div
        className="stock-rsi-track"
        role="img"
        aria-label={value === null ? 'RSI 样本不足' : `RSI ${value.toFixed(1)}，${rsiLabel(value)}`}
      >
        {clamped !== null && (
          <span
            className="stock-rsi-marker"
            style={{ left: `${clamped}%` }}
            aria-hidden="true"
          />
        )}
      </div>
      <div className="stock-rsi-scale" aria-hidden="true">
        <span>0 偏冷</span>
        <span>50</span>
        <span>100 偏热</span>
      </div>
    </div>
  )
}

function readInitialReport(): TrackReport | null {
  try {
    return parseTrackReport(SAMPLE_TRACK_TEXT)
  } catch {
    return null
  }
}

const INITIAL_REPORT = readInitialReport()
const INITIAL_STOCKS = INITIAL_REPORT?.stocks ?? []
const INITIAL_LATEST = INITIAL_STOCKS
  .map((stock) => stock.asOf)
  .sort((a, b) => b.localeCompare(a))[0]

/** 「11-30 15:38」这种短格式，够辨认是哪一轮，又不占横向空间 */
function fmtCacheTime(iso: string): string {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return ''
  const date = new Date(time)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export default function StockTool() {
  // 只在首次渲染读一次：缓存里带着已经解析好的 report，首屏直接出图，不用等用户再点一次
  const [cached] = useState(() => readStockCache())
  const [watchText, setWatchText] = useState(cached?.watchlist || SAMPLE_WATCHLIST)
  const [reportText, setReportText] = useState(cached?.reportText || SAMPLE_TRACK_TEXT)
  const [report, setReport] = useState<TrackReport | null>(cached?.report ?? INITIAL_REPORT)
  const [activeCode, setActiveCode] = useState(() => (
    (cached?.report ?? INITIAL_REPORT)?.stocks[0]?.code ?? ''
  ))
  const [watchError, setWatchError] = useState('')
  const [reportError, setReportError] = useState('')
  const [cacheTime, setCacheTime] = useState(() => (cached ? fmtCacheTime(cached.savedAt) : ''))
  const [reportStatus, setReportStatus] = useState(() => {
    if (cached) {
      const latest = cached.report.stocks.map((stock) => stock.asOf).sort((a, b) => b.localeCompare(a))[0]
      return `已恢复本机缓存：${cached.report.stocks.length} 只标的${latest ? `，最新交易日 ${latest}` : ''}`
    }
    return INITIAL_STOCKS.length > 0
      ? `示例结果：${INITIAL_STOCKS.length} 只标的，最新交易日 ${INITIAL_LATEST}`
      : ''
  })
  const [chartMode, setChartMode] = useState<ChartMode>('candle')
  const [demo, setDemo] = useState(!cached)
  const { copy, isCopied } = useCopy()

  const names = splitWatchlist(watchText)
  const activeStock: TrackedStock | undefined =
    report?.stocks.find((stock) => stock.code === activeCode) ?? report?.stocks[0]
  const metrics = useMemo(() => (activeStock ? computeMetrics(activeStock) : null), [activeStock])
  const canCandle = activeStock ? hasCandleData(activeStock) : false
  const note = activeStock?.note

  const copyBundle = async () => {
    if (names.length === 0) {
      setWatchError('先填写至少一个关注标的。')
      return
    }
    const ok = await copy(buildTrackBundle(watchText), 'bundle')
    if (!ok) {
      setWatchError('复制失败，请检查浏览器的剪贴板权限。')
      return
    }
    setWatchError('')
  }

  const copyFormat = async () => {
    const ok = await copy(TRACK_FORMAT_TEXT, 'format')
    if (!ok) setWatchError('复制失败，请检查浏览器的剪贴板权限。')
    else setWatchError('')
  }

  const applyReport = (text: string) => {
    try {
      const parsed = parseTrackReport(text)
      setReport(parsed)
      const nextStock = parsed.stocks.find((stock) => stock.code === activeCode) ?? parsed.stocks[0]
      setActiveCode(nextStock?.code ?? '')
      if (!nextStock || !hasCandleData(nextStock)) setChartMode('line')
      setReportError('')
      const latest = parsed.stocks.map((stock) => stock.asOf).sort((a, b) => b.localeCompare(a))[0]
      setReportStatus(
        parsed.stocks.length > 0
          ? `已解析 ${parsed.stocks.length} 只标的${latest ? `，最新交易日 ${latest}` : ''}`
          : `没有可展示的标的，豆包返回了 ${parsed.errors.length} 条 errors`,
      )
      setDemo(false)
      // 解析通过才写缓存：半截 JSON、报错内容留着只会让下次打开先看到错误
      const savedAt = new Date().toISOString()
      setCacheTime(writeStockCache({ watchlist: watchText, reportText: text }) ? fmtCacheTime(savedAt) : '')
    } catch (err) {
      setReportError(err instanceof Error ? err.message : '结果解析失败。')
      setReportStatus('')
    }
  }

  const loadSample = () => {
    setWatchText(SAMPLE_WATCHLIST)
    setReportText(SAMPLE_TRACK_TEXT)
    const parsed = parseTrackReport(SAMPLE_TRACK_TEXT)
    setReport(parsed)
    setActiveCode(parsed.stocks[0]?.code ?? '')
    setWatchError('')
    setReportError('')
    setReportStatus(`示例结果：${parsed.stocks.length} 只标的`)
    setChartMode('candle')
    setDemo(true)
    // 示例不进缓存：否则下次打开看到的是合成数据，容易当成真实行情
    setCacheTime('')
  }

  const clearAll = () => {
    setWatchText('')
    setReportText('')
    setReport(null)
    setActiveCode('')
    setWatchError('')
    setReportError('')
    setReportStatus('')
    setChartMode('line')
    setDemo(false)
    setCacheTime('')
    clearStockCache()
  }

  return (
    <div className="stock-tool">
      <div className="stock-disclaimer">
        <strong>研究记录，不是交易系统。</strong>
        <span>豆包负责取数和整理，页面负责结构校验、指标重算与画图；价格真实性仍需自己抽查，不构成投资建议。</span>
      </div>

      <section className="stock-panel">
        <div className="stock-panel-head">
          <div>
            <span className="stock-step">01</span>
            <h2>关注名单</h2>
          </div>
          <span className="stock-meta">已识别 {names.length} / 12 只</span>
        </div>
        <p className="stock-help">
          每行一个，或用顿号、逗号分隔。名称可以写简称，提示词会让豆包补全常用代码和全称。
        </p>
        <textarea
          className="stock-editor stock-watch-editor"
          aria-label="关注标的名单"
          spellCheck={false}
          value={watchText}
          onChange={(event) => {
            const value = event.target.value
            setWatchText(value)
            setWatchError('')
            // 名单跟着缓存一起滚：下次打开名单和结果应该对得上
            if (report && !demo && cacheTime) writeStockCache({ watchlist: value, reportText })
          }}
          placeholder={'中证A500\n沪深300\n标普500\nxx银行'}
        />
        <div className="stock-actions">
          <button type="button" className="tool-button tool-button-primary" onClick={() => void copyBundle()}>
            {isCopied('bundle') ? '已复制，去粘贴给豆包' : '复制给豆包'}
          </button>
          <button type="button" className="tool-button" onClick={() => void copyFormat()}>
            {isCopied('format') ? '已复制' : '只复制格式'}
          </button>
          <button type="button" className="tool-button" onClick={loadSample}>载入示例</button>
        </div>
        {watchError && <p className="stock-error" role="alert">{watchError}</p>}
        <details className="stock-details">
          <summary>这次会复制什么</summary>
          <p className="stock-details-note">
            一段带关注名单、取数规则、JSON 结构和结论要求的完整提示词。粘贴到豆包后，直接让它返回一份 JSON。
          </p>
          <pre>{TRACK_FORMAT_TEXT}</pre>
        </details>
      </section>

      <section className="stock-panel">
        <div className="stock-panel-head">
          <div>
            <span className="stock-step">02</span>
            <h2>豆包返回</h2>
          </div>
          <span className="stock-meta">
            {cacheTime ? `本机缓存 · ${cacheTime}` : '行情 + 结论，一份 JSON'}
          </span>
        </div>
        <p className="stock-help">
          把豆包返回的内容整段贴进来，不用拆行情和结论。页面会重新算指标，AI 给的数字不直接用于画图；没有 OHLC 的标的自动只显示趋势图。
          解析成功后这份 JSON 会留在本机浏览器里，下次打开直接显示上次结果，贴新的再覆盖；「清空」会连缓存一起删掉。
        </p>
        <textarea
          className="stock-editor stock-editor-ai"
          aria-label="豆包返回的跟踪 JSON"
          spellCheck={false}
          value={reportText}
          onChange={(event) => {
            setReportText(event.target.value)
            setReportError('')
          }}
          placeholder="粘贴豆包返回的 JSON"
        />
        <div className="stock-actions">
          <button type="button" className="tool-button tool-button-primary" onClick={() => applyReport(reportText)}>
            解析结果
          </button>
          <button type="button" className="tool-button" onClick={loadSample}>载入示例结果</button>
          <button type="button" className="tool-button" onClick={clearAll}>清空</button>
        </div>
        {reportError && <p className="stock-error" role="alert">{reportError}</p>}
        {reportStatus && !reportError && <p className="stock-ok" aria-live="polite">{reportStatus}</p>}
      </section>

      {report && (
        <section className="stock-panel stock-result stock-ai-result">
          <div className="stock-ai-head">
            <div>
              <span className="stock-step">03</span>
              <h2>本轮观察</h2>
            </div>
            {report.generatedAt && <span className="stock-meta">{report.generatedAt}</span>}
          </div>
          {demo && <p className="stock-demo">当前显示示例结果，只演示格式和交互，不是真实分析。</p>}
          {report.summary && <p className="stock-summary">{report.summary}</p>}
          {report.marketNote && <p className="stock-market-note">{report.marketNote}</p>}
          {report.errors.length > 0 && (
            <div className="stock-errors">
              <strong>豆包标注了 {report.errors.length} 条未完成项</strong>
              <ul>{report.errors.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          )}

          {activeStock && metrics && note ? (
            <>
              <div className="stock-result-head">
                <div className="stock-tabs" role="tablist" aria-label="切换标的">
                  {report.stocks.map((stock) => (
                    <button
                      key={stock.code}
                      type="button"
                      role="tab"
                      aria-selected={stock.code === activeStock.code}
                      className={stock.code === activeStock.code ? 'is-active' : ''}
                      onClick={() => {
                        setActiveCode(stock.code)
                        if (!hasCandleData(stock)) setChartMode('line')
                      }}
                    >
                      {stock.name}
                    </button>
                  ))}
                </div>
                <div className="stock-quote">
                  <strong>{fmtPrice(metrics.last)}</strong>
                  <span className={priceTone(metrics.changePct)}>{fmtPct(metrics.changePct)}</span>
                  <span className="stock-meta">{activeStock.asOf}</span>
                </div>
              </div>

              <div className="stock-metrics">
                <MetricCard label="趋势" value={TREND_LABEL[metrics.trend]} detail="收盘价与 MA20 对比" />
                <MetricCard label="MA5 / MA20" value={`${fmtPrice(metrics.ma5)} / ${fmtPrice(metrics.ma20)}`} detail="短中期均线" />
                <MetricCard label="RSI(14)" value={fmt(metrics.rsi14, 1)} detail="70 以上偏热，30 以下偏冷" />
                <MetricCard
                  label="20 日年化波动"
                  value={metrics.volatility20 === null ? '—' : `${metrics.volatility20.toFixed(1)}%`}
                  detail="按日收益估算"
                />
                <MetricCard label="20 日最大回撤" value={fmtPct(metrics.drawdown20)} detail="区间峰值到低点" />
                <MetricCard label="5 / 20 日涨幅" value={`${fmtPct(metrics.return5)} / ${fmtPct(metrics.return20)}`} detail="不含分红" />
              </div>

              <RsiMeter value={metrics.rsi14} />

              <StockChart
                stock={activeStock}
                metrics={metrics}
                mode={canCandle ? chartMode : 'line'}
                canCandle={canCandle}
                onModeChange={setChartMode}
              />

              <article className="stock-note-card">
                <div className="stock-note-head">
                  <div>
                    <span className="stock-chart-code">{note.code}</span>
                    <strong>{note.name}</strong>
                  </div>
                  <div className="stock-note-score">
                    <strong>{note.score === null ? '—' : note.score}</strong>
                    <span>{note.score === null ? '' : '/ 100'}</span>
                    <em className={stanceClass(note.stance)}>{STANCE_LABEL[note.stance]}</em>
                  </div>
                </div>
                {note.summary && <p className="stock-note-summary">{note.summary}</p>}

                <div className="stock-levels">
                  <div><span>支撑</span><strong>{fmtPrice(note.levels.support)}</strong></div>
                  <div><span>压力</span><strong>{fmtPrice(note.levels.resistance)}</strong></div>
                  <div><span>风险位</span><strong>{fmtPrice(note.levels.risk)}</strong></div>
                </div>

                <div className="stock-note-grid">
                  {note.risks.length > 0 && (
                    <div>
                      <h3>风险</h3>
                      <ul>{note.risks.map((item) => <li key={item}>{item}</li>)}</ul>
                    </div>
                  )}
                  {note.catalysts.length > 0 && (
                    <div>
                      <h3>观察点</h3>
                      <ul>{note.catalysts.map((item) => <li key={item}>{item}</li>)}</ul>
                    </div>
                  )}
                  {note.checklist.length > 0 && (
                    <div>
                      <h3>检查清单</h3>
                      <ul className="stock-checklist">
                        {note.checklist.map((item) => <li key={item}>{item}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              </article>

              <div className="stock-result-foot">
                <span>{activeStock.source ?? '来源未填写'}</span>
                <span>行情由豆包整理，页面只校验结构；请抽查价格与日期</span>
              </div>
            </>
          ) : (
            <p className="stock-empty">没有可展示的标的。看上面的 errors，补数据后重新让豆包返回。</p>
          )}
        </section>
      )}

      <p className="stock-footnote">
        设计边界：AI 负责取数和文字归纳，页面负责数据校验、指标计算和图表。若要做每日自动跟踪，再考虑后端定时任务，不占用当前静态站。
      </p>
    </div>
  )
}
