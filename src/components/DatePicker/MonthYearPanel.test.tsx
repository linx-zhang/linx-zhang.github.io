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

/** 滚轮里的一行：role=option，可点（点完会吸附到中线） */
const option = (name: string) => screen.getByRole('option', { name })

describe('MonthYearPanel 年月滚轮', () => {
  it('打开时停在该年月，确认回传该月 1 号', () => {
    const { onPickMonth } = setup()
    expect(screen.getByText('2026 年 11 月')).toBeTruthy()
    expect(option('2026').getAttribute('aria-selected')).toBe('true')
    expect(option('11').getAttribute('aria-selected')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    expect(onPickMonth).toHaveBeenCalledTimes(1)
    expect(onPickMonth.mock.calls[0][0].getFullYear()).toBe(2026)
    expect(onPickMonth.mock.calls[0][0].getMonth()).toBe(10)
  })

  it('分别滚到 2022 年 8 月后确认', () => {
    const { onPickMonth } = setup()
    fireEvent.click(option('2022'))
    fireEvent.click(option('8'))
    // 顶上的小字实时反映滚轮结果
    expect(screen.getByText('2022 年 8 月')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    expect(onPickMonth.mock.calls[0][0].getFullYear()).toBe(2022)
    expect(onPickMonth.mock.calls[0][0].getMonth()).toBe(7)
  })

  it('年份列支持键盘上下键逐格走', () => {
    const { onPickMonth } = setup()
    const yearWheel = screen.getByRole('listbox', { name: '年份' })
    fireEvent.keyDown(yearWheel, { key: 'ArrowDown' })
    expect(screen.getByText('2027 年 11 月')).toBeTruthy()
    fireEvent.keyDown(yearWheel, { key: 'ArrowUp' })
    fireEvent.keyDown(yearWheel, { key: 'ArrowUp' })
    expect(screen.getByText('2025 年 11 月')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    expect(onPickMonth.mock.calls[0][0].getFullYear()).toBe(2025)
  })

  it('「取消」不改动，只回日期视图', () => {
    const { onPickMonth, onBack } = setup()
    fireEvent.click(option('2020'))
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(onPickMonth).not.toHaveBeenCalled()
  })
})
