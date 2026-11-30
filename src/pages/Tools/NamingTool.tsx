/**
 * 变量命名转换：一个词进，八种写法出，每种都能单独复制。
 * 只做格式换算，不判断「哪个才对」；有争议的缩写在下面单独列表说明。
 */
import { useMemo, useState } from 'react'
import { useCopy } from '@/hooks/useCopy'
import {
  ACRONYMS,
  NAMING_REFERENCE,
  NAMING_STYLES,
  convertName,
  disputedWords,
} from './naming'
import './NamingTool.css'

const DEFAULT_INPUT = 'pyLang'

export default function NamingTool() {
  const [text, setText] = useState(DEFAULT_INPUT)
  const [acronymUpper, setAcronymUpper] = useState(false)
  const { copy, isCopied } = useCopy()

  const result = useMemo(() => convertName(text, { acronymUpper }), [text, acronymUpper])
  const disputed = result ? disputedWords(result.words) : []

  return (
    <div className="tool tool-stack">
      <section className="tool-block">
        <div className="tool-block-head">
          <h2>输入一个名字</h2>
          <p>
            任意风格都能识别：pyLang、py_lang、PY_LANG、py-lang、Py Lang 都按同一个词列表处理。
            数字不拆开，utf8、http2 保持整体。
          </p>
        </div>

        <div className="naming-input-row">
          <input
            className="tool-input naming-input"
            value={text}
            spellCheck={false}
            autoComplete="off"
            aria-label="要转换的变量名"
            placeholder="pyLang / user_id / HTTPResponse"
            onChange={(event) => setText(event.target.value)}
          />
          <button type="button" className="tool-button" onClick={() => setText(DEFAULT_INPUT)}>
            示例
          </button>
        </div>

        <label className="naming-option">
          <input
            type="checkbox"
            checked={acronymUpper}
            onChange={(event) => setAcronymUpper(event.target.checked)}
          />
          <span>
            PascalCase 里缩写全大写
            <small>打开后 userId → UserID；camelCase 仍保持 userId</small>
          </span>
        </label>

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

            {disputed.length > 0 && (
              <p className="tool-meta">
                这个名字里有 {disputed.join('、')}；这类缩写的写法各家不一，PascalCase 可用上面的开关切换，也可参考下面的惯用写法表。
              </p>
            )}
          </>
        ) : (
          <p className="naming-empty">先输入一个变量名，例如 pyLang、user_id、HTTPResponse。</p>
        )}
      </section>

      <section className="tool-block">
        <div className="tool-block-head">
          <h2>惯用写法</h2>
          <p>
            缩写嵌进复合词里怎么大小写，社区确实分成两派。这里只列主流选择和事实，标「有争议」的说明同一项目里两种都见得到，
            挑一种用到底比争论对错有用。
          </p>
        </div>

        <div className="naming-table">
          {NAMING_REFERENCE.map((row) => (
            <div className="naming-table-row" key={row.word}>
              <div className="naming-table-head">
                <code>{row.word}</code>
                {row.disputed && <span className="naming-flag">有争议</span>}
              </div>
              <div className="naming-table-cases">
                <span><em>camel</em>{row.camel}</span>
                <span><em>Pascal</em>{row.pascal}</span>
                <span><em>常量</em>{row.constant}</span>
              </div>
              <p className="naming-table-note">{row.note}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
