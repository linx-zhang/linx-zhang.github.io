import { useCallback, useMemo, useState } from 'react'
import { adminApi } from '@/api/admin'
import type { AnalyticsActor, AnalyticsSummary } from '@/api/admin'
import ListState from '@/components/ListState'
import { useResource } from '@/hooks/useResource'
import { parseServerTimestamp } from '@/utils/format'

const DAY_OPTIONS = [7, 30] as const

/**
 * 后台只给管理员看，IPv4 / IPv6 都原样显示，不再打星号。
 * IPv6 可能很长，换行交给 .analytics-network code 处理，避免被截断。
 */
function displayIp(ip: string | null): string {
  return ip || '—'
}

function formatDwell(ms: number): string {
  if (ms <= 0) return '—'
  if (ms < 1000) return `${ms} 毫秒`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} 秒`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return `${minutes} 分 ${seconds} 秒`
}

function formatMoment(value: string): string {
  const date = parseServerTimestamp(value)
  if (!date) return value
  const pad = (input: number) => String(input).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`
}

function actorLabel(actor: AnalyticsActor): string {
  if (actor.user_email) return actor.user_email
  if (actor.user_id !== null) return `#${actor.user_id}`
  return '匿名访客'
}

function actorPlace(actor: AnalyticsActor): string {
  const pieces = [actor.country, actor.region, actor.city].filter(Boolean)
  return pieces.length > 0 ? pieces.join(' · ') : '未知'
}

/**
 * 每日浏览量针图（lollipop）：一根固定 1.5px 的竖线，顶端一个圆点，数字贴在点的上方。
 *
 * 原来用柱状图，问题是柱子宽度跟着容器走：后台内容区约 880px，
 * 7 天时每根柱被拉到 100px 以上、高只有 168px，看起来是七块砖；
 * 手机 390px 反而正常。竖线宽度与容器无关，7 天和 30 天共用一套尺寸，
 * 屏幕变宽只加大列宽（7 天）或进入横向滚动（30 天），图形本身不变形。
 *
 * dense 是给 30 天用的窄列：列宽从 96px 收到 26px，一屏能看 13 天左右。
 */
function TrendStems({ summary }: { summary: AnalyticsSummary }) {
  const max = Math.max(1, ...summary.series.map((day) => day.page_views))
  const dense = summary.series.length > 12
  return (
    <div className="analytics-chart" role="img" aria-label="每日页面浏览量">
      <div className={dense ? 'analytics-chart-inner dense' : 'analytics-chart-inner'}>
        {summary.series.map((day) => {
          const share = day.page_views / max
          return (
            <div key={day.date} className="analytics-stem-slot">
              <div className="analytics-stem-track">
                <div
                  className={share === 0 ? 'analytics-stem zero' : 'analytics-stem'}
                  style={{ height: `${Math.max(2, Math.round(share * 100))}%` }}
                  title={`${day.date} · ${day.page_views} 次浏览`}
                >
                  <span className="analytics-stem-value">{day.page_views}</span>
                  <span className="analytics-stem-dot" />
                </div>
              </div>
              <span className="analytics-stem-date">{day.date.slice(5)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function AnalyticsTab() {
  const [days, setDays] = useState<number>(DAY_OPTIONS[0])
  const [expanded, setExpanded] = useState<string | null>(null)

  const summaryQuery = useResource<AnalyticsSummary>(
    () => adminApi.getAnalyticsSummary(days),
    [days],
  )
  const summary = summaryQuery.data

  const toggle = useCallback((key: string) => {
    setExpanded((current) => (current === key ? null : key))
  }, [])

  const totals = useMemo(() => {
    if (!summary) return null
    return summary.series.reduce(
      (acc, day) => ({
        views: acc.views + day.page_views,
        actors: Math.max(acc.actors, day.actors),
      }),
      { views: 0, actors: 0 },
    )
  }, [summary])

  return (
    <section className="activity-section">
      <div className="analytics-toolbar">
        <div className="analytics-range" role="group" aria-label="统计区间">
          {DAY_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              className={
                option === days ? 'analytics-range-btn active' : 'analytics-range-btn'
              }
              aria-pressed={option === days}
              onClick={() => setDays(option)}
            >
              近 {option} 天
            </button>
          ))}
        </div>
        <span className="analytics-hint">
          按北京时间（UTC{summary ? `+${summary.timezone_offset_hours}` : '+8'}）分桶
        </span>
      </div>

      <ListState
        status={summaryQuery.status}
        error={summaryQuery.error}
        onRetry={summaryQuery.reload}
        missingText="统计接口尚未部署，请等待后端上线后重试。"
      />

      {summaryQuery.status === 'ready' && summary && (
        <>
          <div className="analytics-cards">
            <div className="analytics-card">
              <span className="analytics-card-label">今日新增用户</span>
              <strong>{summary.today.new_users}</strong>
            </div>
            <div className="analytics-card">
              <span className="analytics-card-label">今日活跃用户</span>
              <strong>{summary.today.active_users}</strong>
            </div>
            <div className="analytics-card">
              <span className="analytics-card-label">今日匿名访客</span>
              <strong>{summary.today.anonymous_visitors}</strong>
            </div>
            <div className="analytics-card">
              <span className="analytics-card-label">今日页面浏览</span>
              <strong>{summary.today.page_views}</strong>
            </div>
          </div>

          <div className="invite-list-head">
            <h2 className="admin-section-title">每日浏览</h2>
            <span className="invite-total">
              {totals ? `区间 ${totals.views} 次浏览` : ''}
            </span>
          </div>
          {summary.series.length > 0 ? (
            <TrendStems summary={summary} />
          ) : (
            <div className="user-empty">这段时间还没有任何访问记录。</div>
          )}

          <div className="invite-list-head">
            <h2 className="admin-section-title">访问者</h2>
            <span className="invite-total">
              {summary.actors.length} 个身份
              {summary.has_next ? '（已截断，只显示最近 60 个）' : ''}
            </span>
          </div>

          {summary.actors.length === 0 && <div className="user-empty">没有访问者。</div>}

          {summary.actors.length > 0 && (
            <div className="analytics-list">
              <div className="analytics-list-head" aria-hidden="true">
                <span>身份</span>
                <span>IP / 地区</span>
                <span>浏览</span>
                <span>停留</span>
                <span>最近</span>
              </div>
              {summary.actors.map((actor) => {
                const open = expanded === actor.key
                return (
                  <div key={actor.key} className="analytics-item">
                    <button
                      type="button"
                      className={open ? 'analytics-row open' : 'analytics-row'}
                      aria-expanded={open}
                      onClick={() => toggle(actor.key)}
                    >
                      <span className="analytics-identity" data-label="身份">
                        {actorLabel(actor)}
                      </span>
                      <span className="analytics-network" data-label="IP / 地区">
                        <code>{displayIp(actor.ip)}</code>
                        <em>{actorPlace(actor)}</em>
                      </span>
                      <span data-label="浏览">{actor.page_views}</span>
                      <span data-label="停留">{formatDwell(actor.dwell_ms)}</span>
                      <span data-label="最近">{formatMoment(actor.last_seen)}</span>
                    </button>

                    {open && (
                      <div className="analytics-paths">
                        {actor.paths.length === 0 && <p>这个身份没有页面明细。</p>}
                        {actor.paths.map((path) => (
                          <div key={path.path} className="analytics-path-row">
                            <code>{path.path}</code>
                            <span>{path.views} 次</span>
                            <span>{formatDwell(path.dwell_ms)}</span>
                          </div>
                        ))}
                        {actor.paths.length > 0 && (
                          <p className="analytics-paths-note">
                            只列出停留时间最长的前 8 个页面；停留时长来自离开事件（page_leave），
                            直接关掉标签页的那一次不会计入。
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </section>
  )
}
