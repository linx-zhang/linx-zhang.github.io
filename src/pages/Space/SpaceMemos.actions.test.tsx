import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  summary: vi.fn(),
  remove: vi.fn(),
}))

const clipboard = vi.hoisted(() => ({ copyText: vi.fn() }))

vi.mock('@/api/memos', () => ({ memoApi: api }))
vi.mock('@/utils/clipboard', () => clipboard)

import SpaceMemos from './SpaceMemos'

const item = {
  id: 7,
  body: '周五前交周报',
  done: false,
  done_at: null,
  due_at: null,
  created_at: '2026-11-28 10:00:00',
  updated_at: '2026-11-28 10:00:00',
}

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  })
  api.list.mockReset()
  api.summary.mockReset()
  api.remove.mockReset()
  clipboard.copyText.mockReset()
  api.list.mockResolvedValue({ items: [item], has_next: false })
  api.summary.mockResolvedValue({ pending: 1, done: 0, due: 0, undated: 0 })
  api.remove.mockResolvedValue(undefined)
  clipboard.copyText.mockResolvedValue(true)
})

describe('SpaceMemos actions', () => {
  it('复制按钮把正文写入剪贴板，并在原位置短暂显示已复制', async () => {
    render(<SpaceMemos userId={1} view="list" />)

    await screen.findByText('周五前交周报')
    fireEvent.click(screen.getByRole('button', { name: '复制' }))

    await waitFor(() => expect(clipboard.copyText).toHaveBeenCalledWith('周五前交周报'))
    expect(await screen.findByRole('button', { name: '已复制' })).toBeTruthy()
  })

  it('点删除直接调用接口并移除条目，不再走二次确认', async () => {
    render(<SpaceMemos userId={1} view="list" />)

    await screen.findByText('周五前交周报')
    fireEvent.click(screen.getByRole('button', { name: '删除' }))

    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(7))
    await waitFor(() => expect(screen.queryByText('周五前交周报')).toBeNull())
    expect(screen.queryByText('删除这条备忘录？')).toBeNull()
  })
})
