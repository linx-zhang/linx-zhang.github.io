import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useFloatingPanel } from '@/components/FloatingPanel/useFloatingPanel'
import {
  WEEKDAYS,
  addDays,
  addMonths,
  dayNumber,
  isOutsideMonth,
  monthGrid,
  startOfMonth,
  today as todayDay,
  toDay,
} from '@/utils/calendar'
// 日历面板沿用 DateRangePicker 的样式，触发器沿用 Select，两处不必各写一套
import '@/components/Select/Select.css'
import '@/components/DateRangePicker/DateRangePicker.css'
import MonthYearPanel from './MonthYearPanel'
import './DatePicker.css'

export interface DatePickerProps {
  /** 本地日，YYYY-MM-DD；空字符串或 null 表示未选 */
  value: string | null
  onChange: (day: string | null) => void
  disabled?: boolean
  placeholder?: string
  ariaLabel?: string
  /** 触发器额外类名（页面按自己的密度调尺寸） */
  triggerClassName?: string
  /** 触发器左侧图标 */
  icon?: React.ReactNode
  /** 选中值后面那句提示，默认是备忘录的「到期」；周期用「开始 / 用完」 */
  suffix?: string
}

const PANEL_MIN_WIDTH = 330
const PANEL_ESTIMATE_HEIGHT = 336

/** 快捷选择：相对「今天」的天数偏移 */
const QUICK_ITEMS = [
  { label: '今天', offset: 0 },
  { label: '明天', offset: 1 },
  { label: '一周后', offset: 7 },
] as const

/**
 * 单日选择：全站自绘日历，不走浏览器的原生 date 控件。
 * 原生控件在手机上是系统滚轮、在桌面是浏览器自己的弹窗，两边长得都不一样且很丑。
 */
export default function DatePicker({
  value,
  onChange,
  disabled = false,
  placeholder = '选择日期',
  ariaLabel,
  triggerClassName,
  icon,
  suffix = '到期',
}: DatePickerProps) {
  /**
   * 「今天」每次渲染现算，不再在挂载时捕一次。
   * 之前用 useState 捕获：页面从昨晚一直开着，第二天点「今天 / 明天 / 一周后」
   * 拿到的仍是昨天的日期，看上去就像自己跳了一天。
   */
  const today = todayDay()
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(value ?? today))
  const [focusDay, setFocusDay] = useState(() => value ?? today)
  /** 面板切到「年 / 月」层：跨年份跳转不用一个月一个月点 */
  const [showMonthPanel, setShowMonthPanel] = useState(false)

  const { open, position, triggerRef, panelRef, openPanel, closePanel } = useFloatingPanel({
    estimateHeight: PANEL_ESTIMATE_HEIGHT,
    minWidth: PANEL_MIN_WIDTH,
  })

  const days = monthGrid(viewMonth)

  const openCalendar = () => {
    if (disabled) return
    // 锚点同样现算：正在编辑的条目有值时从它出发，没值时从「真的今天」出发
    const anchor = value ?? todayDay()
    setFocusDay(anchor)
    setViewMonth(startOfMonth(anchor))
    setShowMonthPanel(false)
    openPanel()
  }

  const closeAndRefocus = () => {
    closePanel()
    triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const node = panelRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focusDay}"]`)
    // preventScroll：面板本来就贴着触发器算出位置，聚焦不应再带着页面跳一下
    node?.focus({ preventScroll: true })
  }, [open, focusDay, viewMonth, panelRef])

  const pick = (day: string | null) => {
    onChange(day)
    closeAndRefocus()
  }

  const moveFocus = (delta: number) => {
    const next = addDays(focusDay, delta)
    setFocusDay(next)
    setViewMonth(startOfMonth(next))
  }

  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // 年 / 月面板里只有 Esc 归面板管，方向键交给浏览器的按钮焦点轮转
    if (showMonthPanel) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setShowMonthPanel(false)
      }
      return
    }
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault()
        moveFocus(-1)
        break
      case 'ArrowRight':
        event.preventDefault()
        moveFocus(1)
        break
      case 'ArrowUp':
        event.preventDefault()
        moveFocus(-7)
        break
      case 'ArrowDown':
        event.preventDefault()
        moveFocus(7)
        break
      case 'Enter':
      case ' ': {
        const day = (event.target as HTMLElement).dataset.day
        if (day) {
          event.preventDefault()
          pick(day)
        }
        break
      }
      case 'Escape':
        event.preventDefault()
        closeAndRefocus()
        break
      default:
        break
    }
  }

  const onTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (!open && (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown')) {
      event.preventDefault()
      openCalendar()
      return
    }
    if (open && event.key === 'Escape') {
      event.preventDefault()
      closeAndRefocus()
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={['select-trigger', triggerClassName, 'date-trigger', open ? 'select-trigger-open' : '']
          .filter(Boolean)
          .join(' ')}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => (open ? closePanel() : openCalendar())}
        onKeyDown={onTriggerKeyDown}
      >
        {icon}
        <span className={value ? 'date-trigger-value' : 'date-trigger-value is-empty'}>
          {value ? `${value.slice(5)}${suffix ? ` ${suffix}` : ''}` : placeholder}
        </span>
      </button>

      {open &&
        position &&
        createPortal(
          <div
            ref={panelRef}
            className="date-panel"
            role="dialog"
            aria-label={ariaLabel ?? '选择日期'}
            style={{ top: position.top, left: position.left, width: position.width }}
            onKeyDown={onPanelKeyDown}
          >
            <div className="date-body">
              <div className="date-cal">
                {showMonthPanel ? (
                  <MonthYearPanel
                    month={viewMonth}
                    onPickMonth={(next) => {
                      setViewMonth(next)
                      setFocusDay(toDay(next))
                      setShowMonthPanel(false)
                    }}
                    onBack={() => setShowMonthPanel(false)}
                  />
                ) : (
                  <>
                    <div className="date-head">
                      <button
                        type="button"
                        className="date-nav"
                        aria-label="上个月"
                        onClick={() => setViewMonth((month) => addMonths(month, -1))}
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        className="date-title-button"
                        aria-label="按年月跳转"
                        aria-haspopup="dialog"
                        aria-expanded={showMonthPanel}
                        onClick={() => setShowMonthPanel(true)}
                      >
                        {viewMonth.getFullYear()} 年 {viewMonth.getMonth() + 1} 月
                        <svg
                          className="date-title-caret"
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
                        aria-label="下个月"
                        onClick={() => setViewMonth((month) => addMonths(month, 1))}
                      >
                        ›
                      </button>
                    </div>

                <div className="date-weekdays" aria-hidden="true">
                  {WEEKDAYS.map((label) => (
                    <span key={label}>{label}</span>
                  ))}
                </div>

                <div className="date-grid" role="grid" aria-label="日期">
                  {days.map((day) => {
                    const outside = isOutsideMonth(day, viewMonth)
                    const classes = ['date-day']
                    if (outside) classes.push('date-day-outside')
                    if (day === today) classes.push('date-day-today')
                    if (day === value) {
                      // start 提供选中态配色（深底白字），single 把右侧圆角补回来：
                      // 单日选择没有「另一半」等着接，不该留半个直角
                      classes.push('date-day-start', 'date-day-single')
                    }
                    return (
                      <button
                        key={day}
                        type="button"
                        role="gridcell"
                        data-day={day}
                        tabIndex={day === focusDay ? 0 : -1}
                        aria-selected={day === value}
                        aria-label={`${day}${day === value ? '，已选择' : ''}${outside ? '，非本月' : ''}`}
                        className={classes.join(' ')}
                        onClick={() => pick(day)}
                        onFocus={() => setFocusDay(day)}
                      >
                        {dayNumber(day)}
                      </button>
                    )
                  })}
                </div>
                  </>
                )}
              </div>

              <div className="date-side">
                {/* 快捷项直接标出落到哪一天：只写「明天」时用户看不出月份，
                    跨月就容易被读成「下个月的那一天」 */}
                {QUICK_ITEMS.map((item) => {
                  const target = addDays(today, item.offset)
                  return (
                    <button
                      key={item.label}
                      type="button"
                      className="date-side-item date-side-stacked"
                      onClick={() => pick(target)}
                    >
                      <span>{item.label}</span>
                      <span className="date-side-day">{target.slice(5)}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="date-foot">
              <span className="date-foot-hint">
                {value ? `已选 ${value}` : '点日期即生效，不需要再确认'}
              </span>
              {value && (
                <button type="button" className="date-apply-ghost" onClick={() => pick(null)}>
                  清除
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}


