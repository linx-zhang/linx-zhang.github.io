import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import HashTool from './HashTool'

// jsdom 里没有可用的 WebAssembly，hash-wasm 跑不起来；这里只验界面编排，
// 所以按文件名给一个固定 SHA-256。真算哈希另有 hash.wasm.test.ts 覆盖。
const SAME = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
const OTHER = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
const MD5 = 'ffffffffffffffffffffffffffffffff'

vi.mock('./hash', async () => {
  const actual = await vi.importActual<typeof import('./hash')>('./hash')
  return {
    ...actual,
    hashFile: async (file: File, algorithms: string[]) => {
      const sha256 = file.name.startsWith('a') ? SAME : OTHER
      return Object.fromEntries(
        algorithms.map((algorithm) => [algorithm, algorithm === 'sha256' ? sha256 : MD5]),
      )
    },
  }
})

const makeFile = (name: string) => new File([name], name)

const pick = (container: HTMLElement, names: string[]) => {
  fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
    target: { files: names.map(makeFile) },
  })
}

const codes = (container: HTMLElement) => [...container.querySelectorAll('code.hash-value')]

describe('文件哈希', () => {
  it('粘贴的哈希命中多个文件时，每个命中的文件和那一行哈希都高亮', async () => {
    const { container } = render(<HashTool />)
    pick(container, ['a.zip', 'b.zip', 'a-copy.zip'])
    // 3 个文件 × 默认 SHA-256 / MD5 两行
    await waitFor(() => expect(codes(container)).toHaveLength(6))
    await waitFor(() => expect(codes(container).filter((code) => code.textContent === SAME)).toHaveLength(2))

    fireEvent.change(screen.getByPlaceholderText('粘贴发布方给的哈希…'), { target: { value: SAME } })

    const sections = container.querySelectorAll('section.hash-file')
    expect(sections).toHaveLength(3)
    // a.zip 与 a-copy.zip 命中，中间的 b.zip 不受影响
    expect(sections[0].className).toContain('is-match')
    expect(sections[1].className).not.toContain('is-match')
    expect(sections[2].className).toContain('is-match')

    // 每个命中文件里只高亮 SHA-256 那一行
    const matchedRows = container.querySelectorAll('.hash-row.is-match')
    expect(matchedRows).toHaveLength(2)
    matchedRows.forEach((row) => expect(row.textContent).toContain('SHA-256'))

    expect(screen.getAllByText('命中')).toHaveLength(2)
    expect(screen.getByText(/与 2 个文件的 SHA-256 一致/)).toBeTruthy()
    expect(screen.getByText(/a\.zip、a-copy\.zip/)).toBeTruthy()
  })

  it('只命中一个文件时按文件名直说', async () => {
    const { container } = render(<HashTool />)
    pick(container, ['b.zip'])
    await waitFor(() => expect(codes(container).filter((code) => code.textContent === OTHER)).toHaveLength(1))

    fireEvent.change(screen.getByPlaceholderText('粘贴发布方给的哈希…'), { target: { value: OTHER } })
    expect(screen.getByText(/与 b\.zip 的 SHA-256 一致/)).toBeTruthy()
    expect(container.querySelectorAll('.hash-row.is-match')).toHaveLength(1)
  })

  it('都不一致时给出未命中提示，且不高亮任何一行', async () => {
    const { container } = render(<HashTool />)
    pick(container, ['b.zip'])
    await waitFor(() => expect(codes(container).filter((code) => code.textContent === OTHER)).toHaveLength(1))

    fireEvent.change(screen.getByPlaceholderText('粘贴发布方给的哈希…'), {
      target: { value: '11111111111111111111111111111111' },
    })
    expect(screen.getByText(/与已算出的哈希都不一致/)).toBeTruthy()
    expect(container.querySelectorAll('.hash-row.is-match')).toHaveLength(0)
    expect(screen.queryByText('命中')).toBeNull()
  })
})
