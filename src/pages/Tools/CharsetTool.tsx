/**
 * 字符编码工具：ASCII 表、文本 ↔ 字节、乱码修复三块。
 *
 * GBK 的双向换算全在 charset.ts 里，这里只管输入、渲染和复制反馈。
 */
import { useMemo, useState } from 'react'
import { useCopy } from '@/hooks/useCopy'
import {
  ASCII_CONTROL_ROWS,
  ASCII_PRINTABLE_ROWS,
  ENCODING_OPTIONS,
  codePointRows,
  decodeBytes,
  decodeStrict,
  encodeText,
  filterAsciiRows,
  formatEscapedBytes,
  formatHexBytes,
  parseByteInput,
  readabilityScore,
  repairCandidates,
  utf8Bytes,
} from './charset'
import type { AsciiRow, Encoding } from './charset'
import './CharsetTool.css'

type Tab = 'ascii' | 'convert' | 'repair'

const TABS: { value: Tab; label: string }[] = [
  { value: 'ascii', label: 'ASCII 表' },
  { value: 'convert', label: '编码转换' },
  { value: 'repair', label: '乱码修复' },
]

const MAX_CHAR_ROWS = 200

function toBase64(bytes: number[]): string {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.slice(index, index + 0x8000))
  }
  return btoa(binary)
}

function htmlEntities(text: string): string {
  return [...text]
    .map((char) => {
      const code = char.codePointAt(0) ?? 0
      return code < 0x80 ? char : `&#x${code.toString(16).toUpperCase()};`
    })
    .join('')
}

export default function CharsetTool() {
  const [tab, setTab] = useState<Tab>('ascii')
  const [query, setQuery] = useState('')
  const [text, setText] = useState('你好，世界 👋')
  const [bytesInput, setBytesInput] = useState('E4 BD A0 E5 A5 BD')
  const [decodeAs, setDecodeAs] = useState<Encoding>('utf-8')
  // 示例乱码在运行时生成：源码里直接写这类字符，NBSP 和 C1 控制字符很容易被编辑器改掉，
  // 看上去一样、字节却不对，反而演示不出修复效果。默认给「UTF-8 被按 GBK 读」这一种。
  const [repairInput, setRepairInput] = useState(() => decodeBytes(utf8Bytes('你好，世界'), 'gbk'))
  const { copy, copiedKey, isCopied } = useCopy()

  const controlRows = useMemo(() => filterAsciiRows(ASCII_CONTROL_ROWS, query), [query])
  const printableRows = useMemo(() => filterAsciiRows(ASCII_PRINTABLE_ROWS, query), [query])
  const charRows = useMemo(() => codePointRows(text), [text])
  const candidates = useMemo(() => repairCandidates(repairInput), [repairInput])

  const utf8 = useMemo(() => utf8Bytes(text), [text])
  const parsedBytes = useMemo(() => parseByteInput(bytesInput), [bytesInput])
  const decoded = useMemo(() => {
    if (!parsedBytes) return null
    return {
      loose: decodeBytes(parsedBytes, decodeAs),
      strict: decodeStrict(parsedBytes, decodeAs),
    }
  }, [parsedBytes, decodeAs])

  const copyRow = (row: AsciiRow) => {
    const payload = row.printable ? row.char : `\\x${row.hex}`
    void copy(payload, `ascii-${row.dec}`)
  }

  const handleCopy = (value: string, key: string) => {
    void copy(value, key)
  }

  return (
    <div className="tool tool-stack">
      <div className="tool-seg charset-tabs" role="tablist">
        {TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            className={`tool-seg-item${tab === item.value ? ' is-active' : ''}`}
            onClick={() => setTab(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'ascii' && (
        <>
          <section className="tool-block">
            <div className="tool-block-head">
              <h2>ASCII 字符表</h2>
              <p>0–127 共 128 个码位。搜十进制、十六进制、二进制、字符或名称都能命中，点一行复制。</p>
            </div>
            <input
              className="tool-input charset-search"
              value={query}
              placeholder="例如 65、0x41、A、换行、01000001"
              onChange={(event) => setQuery(event.target.value)}
            />
            <p className="tool-meta">
              命中 {controlRows.length + printableRows.length} 个码位 · 控制字符 {controlRows.length} 个 · 可打印{' '}
              {printableRows.length} 个
            </p>
          </section>

          <section className="tool-block">
            <div className="tool-block-head">
              <h2>控制字符 0–31、127</h2>
              <p>没有可显示的形，char 列用「·」占位，复制得到的是 \xNN 转义。</p>
            </div>
            <AsciiTable rows={controlRows} copiedKey={copiedKey} onPick={copyRow} />
          </section>

          <section className="tool-block">
            <div className="tool-block-head">
              <h2>可打印字符 32–126</h2>
              <p>空格到波浪号，点击行复制该字符本身。</p>
            </div>
            <AsciiTable rows={printableRows} copiedKey={copiedKey} onPick={copyRow} />
          </section>
        </>
      )}

      {tab === 'convert' && (
        <>
          <section className="tool-block">
            <div className="tool-block-head">
              <h2>文本 → 字节</h2>
              <p>左边打字，右边同时给出 UTF-8、UTF-16LE、码位、Base64、URL 编码和 HTML 实体。</p>
            </div>
            <textarea
              className="tool-editor charset-editor"
              rows={4}
              value={text}
              placeholder="粘贴或输入任意文本"
              onChange={(event) => setText(event.target.value)}
            />
            <div className="tool-rows">
              <OutputRow
                label="UTF-8"
                value={formatHexBytes(utf8)}
                copyKey="utf8"
                copied={isCopied('utf8')}
                onCopy={handleCopy}
              />
              <OutputRow
                label="UTF-16LE"
                value={formatHexBytes(encodeText(text, 'utf-16le'))}
                copyKey="utf16"
                copied={isCopied('utf16')}
                onCopy={handleCopy}
              />
              <OutputRow
                label="C / JS 转义"
                value={formatEscapedBytes(utf8, 'c')}
                copyKey="escaped"
                copied={isCopied('escaped')}
                onCopy={handleCopy}
              />
              <OutputRow
                label="码位"
                value={charRows.map((row) => row.unicode).join(' ') || '—'}
                copyKey="codepoints"
                copied={isCopied('codepoints')}
                onCopy={handleCopy}
              />
              <OutputRow
                label="Base64"
                value={toBase64(utf8)}
                copyKey="base64"
                copied={isCopied('base64')}
                onCopy={handleCopy}
              />
              <OutputRow
                label="URL 编码"
                value={encodeURIComponent(text)}
                copyKey="url"
                copied={isCopied('url')}
                onCopy={handleCopy}
              />
              <OutputRow
                label="HTML 实体"
                value={htmlEntities(text)}
                copyKey="html"
                copied={isCopied('html')}
                onCopy={handleCopy}
              />
            </div>
            <p className="tool-meta">
              字符 {charRows.length} 个 · UTF-8 字节 {utf8.length} 个 · GBK 字节{' '}
              {formatHexBytes(encodeText(text, 'gbk')).split(' ').filter(Boolean).length} 个
            </p>
          </section>

          <section className="tool-block">
            <div className="tool-block-head">
              <h2>字节 → 文本</h2>
              <p>支持 E4BD A0、0xE4,0xBD、\xE4\xBD、%E4%BD、228 189 160 这几种写法。</p>
            </div>
            <textarea
              className="tool-editor charset-editor"
              rows={3}
              value={bytesInput}
              placeholder="E4 BD A0 E5 A5 BD"
              onChange={(event) => setBytesInput(event.target.value)}
            />
            <div className="charset-controls">
              <div className="tool-seg">
                {ENCODING_OPTIONS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={`tool-seg-item${decodeAs === item.value ? ' is-active' : ''}`}
                    onClick={() => setDecodeAs(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            {!bytesInput.trim() && <p className="tool-empty">还没有输入字节</p>}
            {bytesInput.trim() && !parsedBytes && (
              <p className="tool-error">认不出这串字节，检查一下是否混了非十六进制字符</p>
            )}
            {parsedBytes && (
              <>
                <div className="charset-result">{decoded?.loose || '（空）'}</div>
                <p className="tool-meta">
                  {parsedBytes.length} 个字节 ·{' '}
                  {decoded?.strict === null ? '按严格模式解码时存在非法字节，结果里会有替换符 �' : '字节序列对该编码合法'}
                </p>
              </>
            )}
          </section>

          <section className="tool-block">
            <div className="tool-block-head">
              <h2>按字符拆开</h2>
              <p>逐字符看码位、UTF-8 字节和 GBK 字节。超过 {MAX_CHAR_ROWS} 个字符只显示前面一段。</p>
            </div>
            {charRows.length === 0 ? (
              <p className="tool-empty">还没有输入文本</p>
            ) : (
              <div className="charset-scroll">
                <table className="charset-table">
                  <thead>
                    <tr>
                      <th>字符</th>
                      <th>Unicode</th>
                      <th>十进制</th>
                      <th>UTF-8</th>
                      <th>GBK</th>
                    </tr>
                  </thead>
                  <tbody>
                    {charRows.slice(0, MAX_CHAR_ROWS).map((row, index) => (
                      <tr key={`${row.code}-${index}`}>
                        <td className="charset-char">{row.char === ' ' ? '␠' : row.char}</td>
                        <td className="charset-mono">{row.unicode}</td>
                        <td className="charset-mono">{row.code}</td>
                        <td className="charset-mono">{row.utf8}</td>
                        <td className="charset-mono">{row.gbk}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {charRows.length > MAX_CHAR_ROWS && (
              <p className="tool-meta">共 {charRows.length} 个字符，已截断到前 {MAX_CHAR_ROWS} 个</p>
            )}
          </section>
        </>
      )}

      {tab === 'repair' && (
        <>
          <section className="tool-block">
            <div className="tool-block-head">
              <h2>贴一段乱码</h2>
              <p>
                乱码基本都是「同一串字节被两个编码先后读过」：UTF-8 被按 GBK 读出来是 浣犲ソ，被按 Latin-1 读出来是
                ä½ å¥½。下面把几条错配路径逆着跑一遍，按可读性排序。
              </p>
            </div>
            <textarea
              className="tool-editor charset-editor"
              rows={4}
              value={repairInput}
              placeholder="粘贴乱码文本"
              onChange={(event) => setRepairInput(event.target.value)}
            />
            <p className="tool-meta">
              原文本可读性 {readabilityScore(repairInput)} 分 · 找到 {candidates.length} 条可能路径
            </p>
          </section>

          <section className="tool-block">
            <div className="tool-block-head">
              <h2>候选结果</h2>
              <p>分数按「替换符、问号、控制字符扣分，Latin-1 残渣字符扣分」粗算，只用来排序，不是准确率。</p>
            </div>
            {candidates.length === 0 ? (
              <p className="tool-empty">没有可尝试的转换路径，或者这段文本本身就没有乱码特征</p>
            ) : (
              <div className="charset-candidates">
                {candidates.map((item) => (
                  <div className="charset-candidate" key={item.key}>
                    <div className="charset-candidate-head">
                      <strong>{item.label}</strong>
                      <span className="charset-score">{item.score} 分</span>
                      <button
                        type="button"
                        className="tool-mini"
                        onClick={() => void copy(item.result, `repair-${item.key}`)}
                      >
                        {isCopied(`repair-${item.key}`) ? '已复制' : '复制'}
                      </button>
                    </div>
                    <div className="charset-result">{item.result}</div>
                    <p className="tool-meta">{item.how}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function OutputRow({
  label,
  value,
  copyKey,
  copied,
  onCopy,
}: {
  label: string
  value: string
  copyKey: string
  copied: boolean
  onCopy: (value: string, key: string) => void
}) {
  return (
    <div className="tool-row charset-row">
      <span className="tool-meta charset-row-label">{label}</span>
      <code className="charset-row-value">{value || '—'}</code>
      <button type="button" className="tool-mini" onClick={() => onCopy(value, copyKey)}>
        {copied ? '已复制' : '复制'}
      </button>
    </div>
  )
}

function AsciiTable({
  rows,
  copiedKey,
  onPick,
}: {
  rows: AsciiRow[]
  copiedKey: string | null
  onPick: (row: AsciiRow) => void
}) {
  if (!rows.length) return <p className="tool-empty">没有命中的码位</p>
  return (
    <div className="charset-scroll">
      <table className="charset-table charset-table-ascii">
        <thead>
          <tr>
            <th>十进制</th>
            <th>十六进制</th>
            <th className="charset-th-bin">二进制</th>
            <th>字符</th>
            <th>名称</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.dec}
              className={copiedKey === `ascii-${row.dec}` ? 'is-copied' : undefined}
              onClick={() => onPick(row)}
            >
              <td className="charset-mono">{row.dec}</td>
              <td className="charset-mono">{row.hex}</td>
              <td className="charset-mono charset-bin">{row.bin}</td>
              <td className="charset-char">{row.printable ? (row.char === ' ' ? '␠' : row.char) : '·'}</td>
              <td>{row.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

