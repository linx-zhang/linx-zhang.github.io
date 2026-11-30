import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import StockTool from './StockTool'

// 组件首屏会读 localStorage 里的缓存；用例之间必须清掉，否则上一例写进去的
// 结果会变成下一例的初始状态（jsdom 的 localStorage 在同一文件里是共享的）
beforeEach(() => {
  localStorage.clear()
})

describe('股票跟踪页', () => {
  it('首屏使用四条宽基名单，默认展示中证A500和日 K', () => {
    render(<StockTool />)
    expect(screen.getByText('已识别 4 / 12 只')).toBeTruthy()
    expect(screen.getByRole('tab', { name: '中证A500' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('img', { name: /中证A500.*日 K 线/ })).toBeTruthy()
    expect(screen.getByText(/示例结果：4 只标的/)).toBeTruthy()
  })

  it('输入多个名字后实时显示识别数量', () => {
    render(<StockTool />)
    const input = screen.getByLabelText('关注标的名单')
    fireEvent.change(input, { target: { value: '中证A500、沪深300、标普500、纳斯达克100、xx银行' } })
    expect(screen.getByText('已识别 5 / 12 只')).toBeTruthy()
  })

  it('切换标的时指标、图表和结论跟随', () => {
    render(<StockTool />)
    fireEvent.click(screen.getByRole('tab', { name: '纳斯达克100' }))
    expect(screen.getByRole('tab', { name: '纳斯达克100' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('img', { name: /纳斯达克100.*日 K 线/ })).toBeTruthy()
    expect(screen.getByText('26120.00')).toBeTruthy()
  })

  it('日 K 与趋势图可以来回切换，RSI 热度条存在', () => {
    render(<StockTool />)
    const candle = screen.getByRole('button', { name: '日K' })
    expect(candle.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('img', { name: /RSI .*中性/ })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '趋势' }))
    expect(screen.getByRole('button', { name: '趋势' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('img', { name: /中证A500.*收盘价与均线/ })).toBeTruthy()

    fireEvent.click(candle)
    expect(screen.getByRole('img', { name: /中证A500.*日 K 线/ })).toBeTruthy()
  })

  it('一次粘贴合并 JSON 后直接替换结果', () => {
    render(<StockTool />)
    const editor = screen.getByLabelText('豆包返回的跟踪 JSON')
    fireEvent.change(editor, {
      target: {
        value: JSON.stringify({
          summary: '新结果',
          stocks: [{
            code: '000300',
            name: '沪深300',
            source: '测试源',
            bars: [
              { date: '2026-11-26', open: 4.10, high: 4.19, low: 4.08, close: 4.12 },
              { date: '2026-11-27', open: 4.13, high: 4.22, low: 4.10, close: 4.18 },
            ],
            score: 68,
            stance: 'neutral',
            summary: '区间震荡',
            levels: { support: 4.05, resistance: 4.25, risk: 3.98 },
          }],
        }),
      },
    })
    fireEvent.click(screen.getByRole('button', { name: '解析结果' }))
    expect(screen.getByRole('tab', { name: '沪深300' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText(/已解析 1 只标的/)).toBeTruthy()
    expect(screen.getByText('新结果')).toBeTruthy()
    expect(screen.getByRole('img', { name: /沪深300.*日 K 线/ })).toBeTruthy()
  })

  it('没有 OHLC 时自动退回趋势图，并禁用日 K', () => {
    render(<StockTool />)
    const editor = screen.getByLabelText('豆包返回的跟踪 JSON')
    fireEvent.change(editor, {
      target: {
        value: JSON.stringify({
          stocks: [{
            code: '000300',
            name: '沪深300',
            bars: [
              { date: '2026-11-26', close: 4.12 },
              { date: '2026-11-27', close: 4.18 },
            ],
            score: 60,
          }],
        }),
      },
    })
    fireEvent.click(screen.getByRole('button', { name: '解析结果' }))
    expect(screen.getByRole('img', { name: /沪深300.*收盘价与均线/ })).toBeTruthy()
    expect((screen.getByRole('button', { name: '日K' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('结果解析失败会提示，且保留上一次有效结果', () => {
    render(<StockTool />)
    const editor = screen.getByLabelText('豆包返回的跟踪 JSON')
    fireEvent.change(editor, { target: { value: '{"stocks":[]}' } })
    fireEvent.click(screen.getByRole('button', { name: '解析结果' }))
    expect(screen.getByRole('alert').textContent).toContain('没有可展示')
    expect(screen.getByRole('img', { name: /中证A500/ })).toBeTruthy()
  })

  it('示例标记和免责声明明确存在', () => {
    render(<StockTool />)
    expect(screen.getByText(/当前显示示例结果/)).toBeTruthy()
    expect(screen.getByText(/不构成投资建议/)).toBeTruthy()
  })

  it('解析成功后写缓存，重开页面直接显示上次结果而不是示例', () => {
    const payload = JSON.stringify({
      summary: '缓存结果',
      stocks: [{
        code: '000300',
        name: '沪深300',
        bars: [
          { date: '2026-11-26', open: 4.10, high: 4.19, low: 4.08, close: 4.12 },
          { date: '2026-11-27', open: 4.13, high: 4.22, low: 4.10, close: 4.18 },
        ],
        score: 68,
        stance: 'neutral',
      }],
    })
    const first = render(<StockTool />)
    fireEvent.change(screen.getByLabelText('豆包返回的跟踪 JSON'), { target: { value: payload } })
    fireEvent.click(screen.getByRole('button', { name: '解析结果' }))
    expect(screen.getByText(/本机缓存 · /)).toBeTruthy()
    first.unmount()

    render(<StockTool />)
    expect(screen.getByText(/已恢复本机缓存：1 只标的/)).toBeTruthy()
    expect(screen.getByText('缓存结果')).toBeTruthy()
    expect(screen.queryByText(/当前显示示例结果/)).toBeNull()
    expect((screen.getByLabelText('豆包返回的跟踪 JSON') as HTMLTextAreaElement).value).toBe(payload)
  })

  it('清空会同时删掉缓存，重开页面回到示例', () => {
    const first = render(<StockTool />)
    fireEvent.change(screen.getByLabelText('豆包返回的跟踪 JSON'), {
      target: {
        value: JSON.stringify({
          stocks: [{
            code: '000300',
            name: '沪深300',
            bars: [{ date: '2026-11-26', close: 4.12 }, { date: '2026-11-27', close: 4.18 }],
          }],
        }),
      },
    })
    fireEvent.click(screen.getByRole('button', { name: '解析结果' }))
    fireEvent.click(screen.getByRole('button', { name: '清空' }))
    expect(localStorage.getItem('tools.stock.v1')).toBeNull()
    first.unmount()

    render(<StockTool />)
    expect(screen.getByText(/示例结果：4 只标的/)).toBeTruthy()
  })

  it('解析失败不覆盖旧缓存', () => {
    render(<StockTool />)
    const editor = screen.getByLabelText('豆包返回的跟踪 JSON')
    fireEvent.change(editor, {
      target: {
        value: JSON.stringify({
          stocks: [{
            code: '000300',
            name: '沪深300',
            bars: [{ date: '2026-11-26', close: 4.12 }, { date: '2026-11-27', close: 4.18 }],
          }],
        }),
      },
    })
    fireEvent.click(screen.getByRole('button', { name: '解析结果' }))
    const good = localStorage.getItem('tools.stock.v1')
    expect(good).toBeTruthy()

    fireEvent.change(editor, { target: { value: '{"stocks":[]}' } })
    fireEvent.click(screen.getByRole('button', { name: '解析结果' }))
    expect(screen.getByRole('alert').textContent).toContain('没有可展示')
    expect(localStorage.getItem('tools.stock.v1')).toBe(good)
  })
})
