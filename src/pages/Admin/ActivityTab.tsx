import { useState } from 'react'
import { errorMessage } from '@/api/errors'
import { adminApi } from '@/api/admin'
import type { ActivityItem, ActivityType } from '@/api/admin'
import Select from '@/components/Select'
import DateRangePicker from '@/components/DateRangePicker'
import type { DateRangeValue } from '@/components/DateRangePicker'
import { usePagedList } from '@/hooks/usePagedList'
import { parseServerTimestamp } from '@/utils/format'
import ListState from '@/components/ListState'
import Pager from './Pager'

const TYPE_OPTIONS = [
  { value: '', label: '全部类型' },
  { value: 'page_view', label: '页面浏览' },
  { value: 'heartbeat', label: '心跳' },
  { value: 'page_leave', label: '离开' },
]

interface AppliedFilters {
  userId?: number
  type?: ActivityType
  from?: string
  to?: string
}

function typeLabel(type: string): string {
  return TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type
}

function formatTime(value: string): string {
  const date = parseServerTimestamp(value)
  if (!date) return value
  const pad = (input: number) => String(input).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function formatDuration(value: number | null): string {
  if (value === null || value === undefined) return '—'
  if (value < 1000) return `${value} 毫秒`
  if (value < 60_000) return `${(value / 1000).toFixed(1)} 秒`
  const minutes = Math.floor(value / 60_000)
  const seconds = Math.round((value % 60_000) / 1000)
  return `${minutes} 分 ${seconds} 秒`
}

/** 地区：国家 · 省/州 · 城市，缺哪层就少一层，全缺显示 — */
function formatPlace(item: ActivityItem): string {
  const pieces = [item.country, item.region, item.city].filter(Boolean)
  return pieces.length > 0 ? pieces.join(' · ') : '—'
}

/**
 * 机房 / 运营商 / 时区不进表格（列太多会挤掉路径），挂在「地区」单元格的
 * title 上：想深挖时鼠标停一下就有，不想看的人也不会被它打扰。
 */
function networkTitle(item: ActivityItem): string {
  const parts = [
    item.colo ? `边缘 ${item.colo}` : null,
    item.asn ? `AS${item.asn}${item.as_organization ? ` ${item.as_organization}` : ''}` : null,
    item.timezone,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : '这条记录没有网络信息（老数据）'
}

/** 区间起点：该分钟的第 0 秒 */
function startOfMinuteIso(day: string, clock: string | undefined): string {
  return new Date(`${day}T${clock ?? '00:00'}:00`).toISOString()
}

/** 区间终点：取该分钟的最后一刻，选「16:30」时那一分内的记录也算进来 */
function endOfMinuteIso(day: string, clock: string | undefined): string {
  return new Date(`${day}T${clock ?? '23:59'}:59.999`).toISOString()
}

export default function ActivityTab() {
  const [userInput, setUserInput] = useState('')
  const [typeFilter, setTypeFilter] = useState<'' | ActivityType>('')
  const [dateRange, setDateRange] = useState<DateRangeValue>({})
  const [filterError, setFilterError] = useState('')
  const [resolving, setResolving] = useState(false)

  const [applied, setApplied] = useState<AppliedFilters>({})

  // 只有点「查询 / 重置」才换 applied，因此翻页不会把未提交的输入带进请求
  const list = usePagedList<ActivityItem>(
    (limit, offset) =>
      adminApi.listActivity({
        user_id: applied.userId,
        type: applied.type,
        from: applied.from,
        to: applied.to,
        limit,
        offset,
      }),
    { deps: [applied], treat404AsMissing: true },
  )
  const { items, hasNext, pageIndex, status, error: listError } = list

  const applyFilters = async () => {
    const raw = userInput.trim()
    let userId: number | undefined
    setFilterError('')

    if (raw.length > 0) {
      if (/^\d+$/.test(raw)) {
        const parsed = Number(raw)
        if (parsed < 1) {
          setFilterError('用户 ID 必须为正整数')
          return
        }
        userId = parsed
      } else if (raw.includes('@')) {
        setResolving(true)
        try {
          const page = await adminApi.listUsers({ q: raw, limit: 10 })
          const match = page.items.find(
            (item) => item.email.toLowerCase() === raw.toLowerCase(),
          )
          if (!match) {
            setFilterError('未找到该邮箱对应的用户')
            return
          }
          userId = match.id
        } catch (err) {
          setFilterError(errorMessage(err))
          return
        } finally {
          setResolving(false)
        }
      } else {
        setFilterError('请输入用户 ID 或完整邮箱')
        return
      }
    }

    const { from: fromDate, to: toDate, fromTime, toTime } = dateRange
    if (fromDate && toDate && `${fromDate} ${fromTime ?? '00:00'}` > `${toDate} ${toTime ?? '23:59'}`) {
      setFilterError('开始时间不能晚于结束时间')
      return
    }

    // 条件变了就回第 1 页：deps 变化会触发重取，reset 负责把页码归零
    list.reset()
    setApplied({
      userId,
      type: typeFilter || undefined,
      from: fromDate ? startOfMinuteIso(fromDate, fromTime) : undefined,
      to: toDate ? endOfMinuteIso(toDate, toTime) : undefined,
    })
  }

  const resetFilters = () => {
    setUserInput('')
    setTypeFilter('')
    setDateRange({})
    setFilterError('')
    list.reset()
    setApplied({})
  }

  return (
    <section className="activity-section">
      <div className="activity-toolbar">
        <label className="activity-field activity-field-user">
          <span className="user-search-label">用户</span>
          <input
            type="text"
            value={userInput}
            placeholder="用户 ID 或邮箱"
            onChange={(event) => {
              setUserInput(event.target.value)
              setFilterError('')
            }}
          />
        </label>
        <div className="activity-field activity-field-type">
          <span className="user-search-label">类型</span>
          <Select
            value={typeFilter}
            onChange={(next) => setTypeFilter(next as '' | ActivityType)}
            options={TYPE_OPTIONS}
            ariaLabel="按事件类型筛选"
          />
        </div>
        <div className="activity-field activity-field-range">
          <span className="user-search-label">日期范围</span>
          <DateRangePicker
            value={dateRange}
            withTime
            onChange={(next) => {
              setDateRange(next)
              setFilterError('')
            }}
            ariaLabel="按时间范围筛选"
          />
        </div>
        <div className="activity-actions">
          <button
            type="button"
            className="blog-button"
            disabled={resolving}
            onClick={resetFilters}
          >
            重置
          </button>
          <button
            type="button"
            className="blog-button comment-submit"
            disabled={resolving}
            onClick={() => void applyFilters()}
          >
            {resolving ? '查询中…' : '查询'}
          </button>
        </div>
      </div>

      {filterError && <p className="comment-error">{filterError}</p>}

      <div className="invite-list-head">
        <h2 className="admin-section-title">活跃日志</h2>
        <span className="invite-total">
          {status === 'ready' ? `第 ${pageIndex + 1} 页 · ${items.length} 条` : ''}
        </span>
      </div>

      <ListState
        status={status}
        error={listError}
        onRetry={list.retry}
        count={items.length}
        emptyText="没有匹配的日志。"
        missingText="日志接口尚未部署，请等待后端上线后重试。"
      />

      {status === 'ready' && items.length > 0 && (
        <div className="activity-list">
          <div className="activity-list-head" aria-hidden="true">
            <span>时间</span>
            <span>用户邮箱</span>
            <span>地区</span>
            <span>类型</span>
            <span>路径</span>
            <span>停留时长</span>
          </div>
          {items.map((item) => (
            <div key={item.id} className="activity-row">
              <div className="activity-cell" data-label="时间">
                {formatTime(item.created_at)}
              </div>
              <div className="activity-cell activity-email" data-label="用户">
                {item.user_email
                  ? item.user_email
                  : item.user_id === null
                    ? `匿名${item.ip ? ` · ${item.ip}` : ''}`
                    : `#${item.user_id}`}
              </div>
              <div
                className="activity-cell activity-place"
                data-label="地区"
                title={networkTitle(item)}
              >
                {formatPlace(item)}
              </div>
              <div className="activity-cell" data-label="类型">
                <span className="invite-badge">{typeLabel(item.type)}</span>
              </div>
              <div className="activity-cell activity-path" data-label="路径">
                {item.path}
              </div>
              <div className="activity-cell" data-label="停留时长">
                {formatDuration(item.duration_ms)}
              </div>
            </div>
          ))}
        </div>
      )}

      {status === 'ready' && (pageIndex > 0 || hasNext) && (
        <Pager pageIndex={pageIndex} hasNext={hasNext} onPage={list.goToPage} />
      )}
    </section>
  )
}
