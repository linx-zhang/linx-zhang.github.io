import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Tools from './index'

describe('工具箱入口', () => {
  it('股票跟踪排在首屏前两行（4 列布局的前 8 个）', () => {
    const { container } = render(
      <MemoryRouter>
        <Tools />
      </MemoryRouter>,
    )
    const tiles = [...container.querySelectorAll('a.tool-tile')]
    // 工具总数（新增工具时同步这个数），防止配置写错导致某个入口整块不渲染
    expect(tiles).toHaveLength(21)
    // 入口是 4 列；前 8 个正好是桌面首屏的前两行
    expect(tiles.slice(0, 8).map((tile) => tile.textContent)).toContain('股票跟踪日K / 趋势 · RSI 热度')
    expect(tiles[7].textContent).toContain('股票跟踪')
  })

  it('命名转换紧跟 JSON 格式化，排在开发类工具最前', () => {
    const { container } = render(
      <MemoryRouter>
        <Tools />
      </MemoryRouter>,
    )
    const tiles = [...container.querySelectorAll('a.tool-tile')]
    expect(tiles[8].textContent).toContain('JSON 格式化')
    expect(tiles[9].textContent).toContain('命名转换')
  })
})
