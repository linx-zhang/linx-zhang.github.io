/**
 * 变量命名转换：一个词进，八种写法出，每种都能单独复制。
 * 缩写按普通词处理（UserId 而不是 UserID）；只有名字里出现 id、url 这类
 * 各家写法不统一的缩写时，才在结果下面补一行小字说明。
 */
import { useMemo, useState } from 'react'
import { useCopy } from '@/hooks/useCopy'
import { ACRONYMS, NAMING_STYLES, convertName, notesFor } from './naming'
import './NamingTool.css'

const DEFAULT_INPUT = 'user_id'

export default function NamingTool() {
  const [text, setText] = useState(DEFAULT_INPUT)
  const { copy, isCopied } = useCopy()

  const result = useMemo(() => convertName(text), [text])
  const notes = result ? notesFor(result.words) : []

  return (
    <div className="tool tool-stack">
      <section className="tool-block">
        <div className="tool-block-head">
          <h2>输入一个名字</h2>
          <p>任意写法都识别：user_id、userId、USER_ID、user-id。数字不拆开，utf8、http2 保持整体。</p>
        </div>

        <div className="naming-input-row">
          <input
            className="tool-input naming-input"
            value={text}
            spellCheck={false}
            autoComplete="off"
            aria-label="要转换的变量名"
            placeholder="user_id / userId / USER_ID"
            onChange={(event) => setText(event.target.value)}
          />
          <button type="button" className="tool-button" onClick={() => setText(DEFAULT_INPUT)}>
            示例
          </button>
        </div>

        {result ? (
          <>
            <p className="naming-words">
              拆出的词
              {result.words.map((word) => (
                <span key={word} className={ACRONYMS.has(word) ? 'naming-word is-acronym' : 'naming-word'}>
                  {word}
                </span>
              ))}
            </p>

            <div className="naming-rows">
              {NAMING_STYLES.map((style) => {
                const value = result.values[style.key]
                const copied = isCopied(`naming-${style.key}`)
                return (
                  <div className="naming-row" key={style.key}>
                    <span className="naming-row-label">
                      {style.label}
                      <small>{style.usage}</small>
                    </span>
                    <code className="naming-row-value">{value}</code>
                    <button
                      type="button"
                      className={copied ? 'tool-mini is-copied' : 'tool-mini'}
                      onClick={() => void copy(value, `naming-${style.key}`)}
                    >
                      {copied ? '已复制' : '复制'}
                    </button>
                  </div>
                )
              })}
            </div>

            {notes.length > 0 && (
              <div className="naming-notes">
                {notes.map((item) => (
                  <p className="naming-note" key={item.word}>
                    <code>{item.word}</code>
                    <span className="naming-note-text">· {item.note}</span>
                  </p>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="naming-empty">先输入一个变量名，例如 user_id、userId、USER_ID。</p>
        )}
      </section>
    </div>
  )
}

