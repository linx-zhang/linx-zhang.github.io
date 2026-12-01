/**
 * 面板标题右侧的展开箭头：一条细线 chevron。
 *
 * 之前用的是文字 `⌄`，字重、基线、行高都跟着字体跑，看着像一个小 v。
 * 换成 SVG 后大小固定 12×12，颜色走 currentColor，`is-up` 时上下翻转。
 */
interface ChevronProps {
  className?: string
}

export default function Chevron({ className = 'date-title-caret' }: ChevronProps) {
  return (
    <svg
      className={className}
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
  )
}
