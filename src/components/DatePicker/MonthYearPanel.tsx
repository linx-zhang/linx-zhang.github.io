import { useState } from 'react'
import './MonthYearPanel.css'

const MONTH_LABELS = ['1 月', '2 月', '3 月', '4 月', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '11 月', '12 月']

/** 年份网格一屏 12 年，3 行 × 4 列，一屏能点到十年跨度 */
const YEAR_SPAN = 12

interface MonthYearPanelProps {
  /** 当前正在看的月份（Date，本地中午） */
  month: Date
  /** 选中月份后回传该月 1 号 */
  onPickMonth: (month: Date) => void
  /** 回到日期视图 */
  onBack: () => void
}

function decadeStartOf(year: number): number {
  return Math.floor(year / YEAR_SPAN) * YEAR_SPAN
}

/**
 * 年 / 月快速跳转面板。
 *
 * 原来的日历只能一个月一个月点，想回到三年前要按 36 次 ←。
 * 这里把「月」和「年」拆成两层网格：点标题进月份网，点年份进年份网，
 * 选完月份直接回到日期视图——跨几年只需要 3 次点击。
 */
export default function MonthYearPanel({ month, onPickMonth, onBack }: MonthYearPanelProps) {
  const [mode, setMode] = useState<'month' | 'year'>('month')
  const [cursorYear, setCursorYear] = useState(() => month.getFullYear())
  const [decadeStart, setDecadeStart] = useState(() => decadeStartOf(month.getFullYear()))

  const years = Array.from({ length: YEAR_SPAN }, (_, index) => decadeStart + index)

  const shiftYear = (delta: number) => {
    const next = cursorYear + delta
    setCursorYear(next)
    setDecadeStart(decadeStartOf(next))
  }

  const shiftDecade = (delta: number) => {
    const next = decadeStart + delta * YEAR_SPAN
    setDecadeStart(next)
    setCursorYear(next)
  }

  return (
    <div className="date-month-year">
      <div className="date-head">
        <button
          type="button"
          className="date-nav"
          aria-label={mode === 'month' ? '上一年' : '上十二年'}
          onClick={() => (mode === 'month' ? shiftYear(-1) : shiftDecade(-1))}
        >
          ‹
        </button>
        <button
          type="button"
          className="date-title-button"
          aria-label={mode === 'month' ? '查看年份' : '返回月份'}
          onClick={() => setMode(mode === 'month' ? 'year' : 'month')}
        >
          {mode === 'month' ? `${cursorYear} 年` : `${decadeStart} – ${decadeStart + YEAR_SPAN - 1}`}
          <svg
            className={mode === 'year' ? 'date-title-caret is-up' : 'date-title-caret'}
            viewBox="0 0 16 16"
            width="12"
            height="12"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M4 6.5 8 10.5 12 6.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button
          type="button"
          className="date-nav"
          aria-label={mode === 'month' ? '下一年' : '下十二年'}
          onClick={() => (mode === 'month' ? shiftYear(1) : shiftDecade(1))}
        >
          ›
        </button>
      </div>

      {mode === 'month' ? (
        <div className="date-month-grid" role="grid" aria-label={`${cursorYear} 年月份`}>
          {MONTH_LABELS.map((label, index) => {
            const current = cursorYear === month.getFullYear() && index === month.getMonth()
            return (
              <button
                key={label}
                type="button"
                role="gridcell"
                data-month={index + 1}
                aria-selected={current}
                aria-label={`${cursorYear} 年 ${index + 1} 月${current ? '，当前视图' : ''}`}
                className={current ? 'date-month-cell is-current' : 'date-month-cell'}
                onClick={() => onPickMonth(new Date(cursorYear, index, 1, 12))}
              >
                {label}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="date-month-grid" role="grid" aria-label={`${decadeStart} 到 ${decadeStart + YEAR_SPAN - 1} 年`}>
          {years.map((year) => {
            const current = year === month.getFullYear()
            return (
              <button
                key={year}
                type="button"
                role="gridcell"
                data-year={year}
                aria-selected={current}
                aria-label={`${year} 年${current ? '，当前年份' : ''}`}
                className={current ? 'date-month-cell is-current' : 'date-month-cell'}
                onClick={() => {
                  setCursorYear(year)
                  setDecadeStart(decadeStartOf(year))
                  setMode('month')
                }}
              >
                {year}
              </button>
            )
          })}
        </div>
      )}

      <div className="date-month-foot">
        <button type="button" className="date-apply-ghost" onClick={onBack}>
          返回日期
        </button>
      </div>
    </div>
  )
}

