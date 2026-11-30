import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import MonthYearPanel from './MonthYearPanel'

const NOV_2026 = new Date(2026, 10, 1, 12)

function setup(month = NOV_2026) {
  const onPickMonth = vi.fn()
  const onBack = vi.fn()
  render(<MonthYearPanel month={month} onPickMonth={onPickMonth} onBack={onBack} />)
  return { onPickMonth, onBack }
}

describe('MonthYearPanel', () => {
  it('默认停在该年，点月份回传该月 1 号', () => {
    const { onPickMonth } = setup()
    expect(screen.getByRole('button', { name: '查看年份' }).textContent).toBe('2026 年')
    fireEvent.click(screen.getByRole('gridcell', { name: '2026 年 3 月' }))
    expect(onPickMonth).toHaveBeenCalledTimes(1)
    expect(onPickMonth.mock.calls[0][0].getFullYear()).toBe(2026)
    expect(onPickMonth.mock.calls[0][0].getMonth()).toBe(2)
  })

  it('点标题进年份网，选年份回到月份网再选月', () => {
    const { onPickMonth } = setup()
    fireEvent.click(screen.getByRole('button', { name: '查看年份' }))
    fireEvent.click(screen.getByRole('gridcell', { name: '2022 年' }))
    // 回到月份网，标题换成 2022 年
    expect(screen.getByRole('button', { name: '查看年份' }).textContent).toBe('2022 年')
    fireEvent.click(screen.getByRole('gridcell', { name: '2022 年 8 月' }))
    expect(onPickMonth.mock.calls[0][0].getFullYear()).toBe(2022)
    expect(onPickMonth.mock.calls[0][0].getMonth()).toBe(7)
  })

  it('年份网一屏 12 年，翻一屏跨 12 年', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: '查看年份' }))
    expect(screen.getByRole('gridcell', { name: '2024 年' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '上十二年' }))
    expect(screen.queryByRole('gridcell', { name: '2024 年' })).toBeNull()
    expect(screen.getByRole('gridcell', { name: '2012 年' })).toBeTruthy()
  })

  it('「返回日期」回到日期视图', () => {
    const { onBack } = setup()
    fireEvent.click(screen.getByRole('button', { name: '返回日期' }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })
})

