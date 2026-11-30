import './ListSkeleton.css'

interface Props {
  /** 承载骨架的列表容器类名，和真实列表共用同一套布局 */
  className: string
  rows?: number
  /** card 对齐带图标的卡片；post 对齐「标题 + 日期」的单行列表 */
  layout?: 'card' | 'post'
}

/** 通用列表骨架：形状跟着真实行，避免慢网时页面看起来像空数据 */
export default function ListSkeleton({ className, rows = 3, layout = 'card' }: Props) {
  return (
    <div className={className} role="status" aria-busy="true" aria-label="加载中">
      {Array.from({ length: rows }, (_, row) => (
        <article key={row} className={`list-skeleton${layout === 'post' ? ' is-post' : ''}`}>
          {layout === 'card' && <span className="list-skeleton-box" />}
          <div className="list-skeleton-lines">
            <span className="list-skeleton-line" />
            <span className="list-skeleton-line is-short" />
          </div>
        </article>
      ))}
    </div>
  )
}
