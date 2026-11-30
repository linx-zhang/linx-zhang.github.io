import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ listPosts: vi.fn() }))

vi.mock('@/api/blog', () => ({ blogApi: { listPosts: mocks.listPosts } }))

import Home from './index'

function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Home />
    </MemoryRouter>,
  )
}

describe('Home', () => {
  it('最新文章加载中显示个人空间同款三行骨架', () => {
    mocks.listPosts.mockReturnValue(new Promise(() => {}))
    const { container } = renderHome()

    expect(screen.getByRole('status', { name: '加载中' })).toBeTruthy()
    expect(container.querySelectorAll('.space-skeleton.is-post')).toHaveLength(3)
    expect(screen.queryByText('加载中…')).toBeNull()
  })

  it('加载完成后按真实文章渲染标题和日期', async () => {
    mocks.listPosts.mockResolvedValue({
      items: [
        {
          id: 7,
          author_id: 1,
          author_name: 'Linx',
          title: '写一篇测试文章',
          body_md: '# 正文',
          created_at: '2026-11-28 10:00:00',
          updated_at: '2026-11-28 10:00:00',
        },
      ],
      has_next: false,
    })

    renderHome()

    expect(await screen.findByText('写一篇测试文章')).toBeTruthy()
    expect(screen.queryByRole('status', { name: '加载中' })).toBeNull()
  })
})
