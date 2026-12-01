import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Chevron from '@/components/DatePicker/Chevron'
import MonthYearPanel from '@/components/DatePicker/MonthYearPanel'
import {
  addMonths,
  dayNumber,
  isOutsideMonth,
  monthGrid,
  parseDay,
  startOfMonth,
  today,
  toDay,
} from '@/utils/calendar'
import { cellLabel, describeDetail, holidayTag } from '@/utils/lunar'
import './Tools.css'

/** 万年历按周一开头排，与 WEEKDAYS 的默认顺序（周日开头）相反 */
const CAL_WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'] as const

function monthTitle(month: Date): string {
  return `${month.getFullYear()} 年 ${month.getMonth() + 1} 月`
}

export default function CalendarTool() {
  // 支持 ?date=YYYY-MM-DD 带着某一天进来（个人空间页头点日期就跳这里）
  const [params] = useSearchParams()
  const initial = useMemo(() => {
    const raw = params.get('date')
    return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today()
  }, [params])

  const [selected, setSelected] = useState(initial)
  const [cursor, setCursor] = useState(() => startOfMonth(initial))
  // 点标题进「年 / 月」面板：一屏 12 个月、再点一屏 12 年，跨几年不用按几十次 ‹
  const [showJump, setShowJump] = useState(false)

  const cells = useMemo(() => monthGrid(cursor, 1), [cursor])
  const detail = useMemo(() => describeDetail(selected), [selected])
  const todayKey = today()

  const pick = (day: string) => {
    setSelected(day)
    // 点到上/下月的格子时，顺手把视图切到那个月
    const date = parseDay(day)
    if (date.getMonth() !== cursor.getMonth() || date.getFullYear() !== cursor.getFullYear()) {
      setCursor(startOfMonth(day))
    }
  }

  const goToday = () => {
    const key = today()
    setSelected(key)
    setCursor(startOfMonth(key))
  }

  return (
    <div className="cal-wrap">
      <div className="cal-main">
        {showJump ? (
          <MonthYearPanel
            month={cursor}
            onPickMonth={(next) => {
              setCursor(next)
              // 跳到目标月时把详情定格在该月 1 号，右侧不会是上个月留下的旧日期
              setSelected(toDay(next))
              setShowJump(false)
            }}
            onBack={() => setShowJump(false)}
          />
        ) : (
          <>
            <header className="cal-bar">
              <div className="cal-month">
                <button type="button" className="cal-nav" onClick={() => setCursor(addMonths(cursor, -1))} aria-label="上个月">
                  ‹
                </button>
                <button
                  type="button"
                  className="cal-month-title"
                  aria-label="按年月跳转"
                  aria-haspopup="dialog"
                  aria-expanded={showJump}
                  onClick={() => setShowJump(true)}
                >
                  {monthTitle(cursor)}
                  <Chevron />
                </button>
                <button type="button" className="cal-nav" onClick={() => setCursor(addMonths(cursor, 1))} aria-label="下个月">
                  ›
                </button>
              </div>
              <button type="button" className="tool-button" onClick={goToday}>
                今天
              </button>
            </header>

            <div className="cal-week">
              {CAL_WEEKDAYS.map((label, index) => (
                <span key={label} className={index >= 5 ? 'is-weekend' : undefined}>
                  {label}
                </span>
              ))}
            </div>

            <div className="cal-grid">
              {cells.map((day) => {
                const label = cellLabel(day)
                const offTag = holidayTag(day)
                const outside = isOutsideMonth(day, cursor)
                const isToday = day === todayKey
                const isSelected = day === selected
                const classes = [
                  'cal-cell',
                  outside ? 'is-outside' : '',
                  isToday ? 'is-today' : '',
                  isSelected ? 'is-selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ')
                return (
                  <button
                    key={day}
                    type="button"
                    className={classes}
                    aria-current={isToday ? 'date' : undefined}
                    aria-label={`${parseDay(day).getMonth() + 1} 月 ${dayNumber(day)} 日 ${label.text}${
                      offTag ? `，${offTag === '休' ? '放假' : '调休上班'}` : ''
                    }`}
                    onClick={() => pick(day)}
                  >
                    {offTag && <span className={`cal-cell-holiday is-${offTag === '休' ? 'off' : 'work'}`}>{offTag}</span>}
                    <span className="cal-cell-day">{dayNumber(day)}</span>
                    <span className={`cal-cell-lunar is-${label.kind ?? 'plain'}`}>{label.text}</span>
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>

      <section className="cal-detail">
        <p className="cal-detail-solar">{detail.solarText}</p>
        <p className="cal-detail-lunar">
          农历 {detail.lunarText} · {detail.yearText}
        </p>
        {/* 节日徽章在放假日会让位给下面那行假期说明，避免同一天出现两条「国庆节」 */}
        {detail.special && detail.holiday?.kind !== 'off' && (
          <p className="cal-detail-badge">
            {detail.specialKind === 'jieqi' ? '节气' : '节日'} · {detail.special}
          </p>
        )}
        {detail.holiday && (
          <p className={`cal-detail-holiday is-${detail.holiday.kind}`}>{detail.holiday.text}</p>
        )}
        {!detail.special && detail.next && (
          <p className="cal-detail-next">
            距{detail.next.name}还有 {detail.next.days} 天（{detail.next.day.slice(5).replace('-', ' 月 ')} 日）
          </p>
        )}
        {/* 万年历只讲节气与节日，待办留在个人空间：这里只给一句话的跳转，不搬数据过来 */}
        <Link className="cal-detail-link" to={`/space?view=calendar&date=${selected}`}>
          查看我的待办 →
        </Link>
      </section>
    </div>
  )
}
