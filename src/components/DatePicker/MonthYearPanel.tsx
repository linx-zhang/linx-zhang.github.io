import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import './MonthYearPanel.css'

const MONTH_LABELS = ['1 月', '2 月', '3 月', '4 月', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '11 月', '12 月']

/** 滚轮一行的高度（px）：CSS 里的 --date-wheel-row 用同一个值，两边必须一致 */
const ROW_PX = 34

/** 年份范围：宽一点，万一行历要回看老账也有得选 */
const YEAR_MIN = 1900
const YEAR_MAX = 2100

interface MonthYearPanelProps {
  /** 当前正在看的月份（Date，本地中午） */
  month: Date
  /** 确认后回传该月 1 号 */
  onPickMonth: (month: Date) => void
  /** 放弃改动，回到日期视图 */
  onBack: () => void
}

interface WheelProps {
  label: string
  items: string[]
  index: number
  onIndexChange: (index: number) => void
  /** 年列比月列宽，数字长一点 */
  wide?: boolean
  itemKey: (index: number) => string
  itemLabel: (index: number) => string
}

/**
 * 一列滚轮：iOS 闹钟那个手感。
 *
 * 做法是原生滚动 + `scroll-snap-type: y mandatory`：浏览器负责吸附，
 * 这里只把「离中线最近的是第几行」算出来更新选中值，不用自己写惯性。
 * 上下各留两行 padding，让首行也能滚到中线；上下边缘用 mask 淡出。
 */
function Wheel({ label, items, index, onIndexChange, wide, itemKey, itemLabel }: WheelProps) {
  const ref = useRef<HTMLDivElement>(null)

  // 打开面板时先滚到当前值；用 auto 而不是 smooth，免得每次打开都先"滑"一遍
  useEffect(() => {
    const el = ref.current
    if (el) el.scrollTop = index * ROW_PX
    // 只在挂载时对齐一次，后续滚动由用户主导
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const nearest = (el: HTMLDivElement) => {
    const raw = Math.round(el.scrollTop / ROW_PX)
    return Math.min(items.length - 1, Math.max(0, raw))
  }

  const select = (next: number) => {
    const el = ref.current
    onIndexChange(next)
    // jsdom 里元素没有 scrollTo，测试点行时不至于抛错
    if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: next * ROW_PX, behavior: 'smooth' })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      select(Math.max(0, index - 1))
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      select(Math.min(items.length - 1, index + 1))
    }
  }

  return (
    <div
      ref={ref}
      className={wide ? 'date-wheel is-wide' : 'date-wheel'}
      role="listbox"
      aria-label={label}
      tabIndex={0}
      style={{ ['--date-wheel-row' as string]: `${ROW_PX}px` }}
      onScroll={(event) => onIndexChange(nearest(event.currentTarget))}
      onKeyDown={onKeyDown}
    >
      {/* 首尾各垫两行：滚动容器的 padding 也会算进可视区，垫块才能让首尾也滚到中线 */}
      <span className="date-wheel-pad" aria-hidden="true" />
      {items.map((text, i) => (
        <button
          key={itemKey(i)}
          type="button"
          role="option"
          aria-selected={i === index}
          data-wheel-index={itemKey(i)}
          className={i === index ? 'date-wheel-item is-active' : 'date-wheel-item'}
          tabIndex={-1}
          onClick={() => select(i)}
        >
          {itemLabel(i) || text}
        </button>
      ))}
      <span className="date-wheel-pad" aria-hidden="true" />
    </div>
  )
}

/**
 * 年 / 月快速跳转面板。
 *
 * 早先是「点标题进月份网、再点进年份网」，跨年要三四次点击。现在换成两列滚轮：
 * 年份、月份各一列，滚到哪算哪，中间那一行就是将要选中的值，点「确定」落定。
 * 滚轮还支持键盘上下键、点某一行直接吸附到中线。
 */
export default function MonthYearPanel({ month, onPickMonth, onBack }: MonthYearPanelProps) {
  const [yearIndex, setYearIndex] = useState(() => month.getFullYear() - YEAR_MIN)
  const [monthIndex, setMonthIndex] = useState(() => month.getMonth())

  const years = Array.from({ length: YEAR_MAX - YEAR_MIN + 1 }, (_, i) => YEAR_MIN + i)
  const selectedYear = YEAR_MIN + yearIndex
  const selectedMonth = monthIndex + 1

  return (
    <div className="date-month-year">
      <p className="date-wheel-caption" aria-live="polite">
        {selectedYear} 年 {selectedMonth} 月
      </p>

      <div className="date-wheel-body">
        <Wheel
          label="年份"
          items={years.map((year) => `${year} 年`)}
          index={yearIndex}
          onIndexChange={setYearIndex}
          wide
          itemKey={(i) => `${YEAR_MIN + i}`}
          itemLabel={(i) => `${YEAR_MIN + i}`}
        />
        <Wheel
          label="月份"
          items={MONTH_LABELS}
          index={monthIndex}
          onIndexChange={setMonthIndex}
          itemKey={(i) => `${i + 1}`}
          itemLabel={(i) => `${i + 1}`}
        />
        {/* 上下边缘淡出：两片白色渐变盖在滚轮上，比 mask 稳，手机各内核表现一致 */}
        <span className="date-wheel-fade is-top" aria-hidden="true" />
        <span className="date-wheel-fade is-bottom" aria-hidden="true" />
        {/* 中线高亮：两层描边压在滚轮上方，跟着两列一起贯穿 */}
        <span className="date-wheel-band" aria-hidden="true" />
      </div>

      <div className="date-month-foot">
        <button type="button" className="date-apply-ghost" onClick={onBack}>
          取消
        </button>
        <button
          type="button"
          className="date-apply"
          onClick={() => onPickMonth(new Date(selectedYear, monthIndex, 1, 12))}
        >
          确定
        </button>
      </div>
    </div>
  )
}


