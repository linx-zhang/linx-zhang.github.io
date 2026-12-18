/**
 * Mermaid 渲染工具：左边写源码，右边实时出图，草稿存在浏览器本地。
 *
 * mermaid 体积不小（压缩后约 500 KB），所以走动态 import：只有进这个工具页才下载，
 * 不会拖累其它工具和首页；渲染走 mermaid 自己的安全模式，不把用户 HTML 直接塞进页面。
 */
import { useEffect, useMemo, useState } from 'react'
import ConfirmDialog from '@/components/ConfirmDialog'
import Select from '@/components/Select'
import { useCopy } from '@/hooks/useCopy'
import {
  MERMAID_EXAMPLES,
  MERMAID_STORE_KEY,
  MERMAID_THEME_VARIABLES,
  MERMAID_ZOOM_DEFAULT,
  activeDoc,
  addDoc,
  createDoc,
  describeMermaidError,
  detectDiagramType,
  docName,
  parseStore,
  removeDoc,
  serializeStore,
  setActiveDoc,
  stepZoom,
  withDocCode,
} from './mermaid'
import type { MermaidError, MermaidStore } from './mermaid'
import './MermaidTool.css'

const RENDER_DEBOUNCE_MS = 400
const STORE_DEBOUNCE_MS = 600

type MermaidApi = typeof import('mermaid')['default']

/** 一次渲染的结果连同它对应的源码一起存：源码再变就自然「过期」，不需要额外的脏标记 */
interface Rendered {
  code: string
  svg: string
  error: MermaidError | null
}

const EMPTY_RENDER: Rendered = { code: '', svg: '', error: null }

let mermaidPromise: Promise<MermaidApi> | null = null
let renderCount = 0

/** 只初始化一次；主题变量来自 mermaid.ts，和站点灰阶同源 */
function loadMermaid(): Promise<MermaidApi> {
  mermaidPromise ??= import('mermaid').then((module) => {
    const api = module.default
    api.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      // 语法错的时候别往 body 里插一张红色错误图，报错交给我们自己渲染
      suppressErrorRendering: true,
      theme: 'base',
      fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
      themeVariables: MERMAID_THEME_VARIABLES,
      flowchart: { htmlLabels: false, useMaxWidth: true },
      sequence: { useMaxWidth: true },
      gantt: { useMaxWidth: true },
    })
    return api
  })
  return mermaidPromise
}

function readStore(): MermaidStore {
  try {
    return parseStore(window.localStorage.getItem(MERMAID_STORE_KEY))
  } catch {
    // 隐私模式 / 存储被禁用：照样能用，只是不落盘
    return parseStore(null)
  }
}

function svgFileName(code: string): string {
  const base = docName(code)
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${base || 'mermaid'}.svg`
}

export default function MermaidTool() {
  const [store, setStore] = useState<MermaidStore>(readStore)
  const [rendered, setRendered] = useState<Rendered>(EMPTY_RENDER)
  const [full, setFull] = useState(false)
  /** 全屏时图的缩放比例；面板全屏后原来的工具栏被盖住了，缩放和退出都放进面板头里 */
  const [zoom, setZoom] = useState(MERMAID_ZOOM_DEFAULT)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const { copy, isCopied } = useCopy()

  const doc = activeDoc(store)
  const code = doc.code.trim()
  const diagramType = detectDiagramType(doc.code)
  // 结果只对生成它的那份源码有效；换了草稿或改动过源码就视为过期，直接显示「解析中」
  const ready = rendered.code === code && code !== ''
  const svg = ready ? rendered.svg : ''
  const error = ready ? rendered.error : null
  const rendering = code !== '' && !ready

  // 草稿落盘：每次改动都写会太频，抖一下再存
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(MERMAID_STORE_KEY, serializeStore(store))
      } catch {
        /* 配额满或被禁用，忽略写法失败 */
      }
    }, STORE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [store])

  // 渲染：改动后等 400ms 再解析，连打时只渲染最后一次
  useEffect(() => {
    if (!code) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const api = await loadMermaid()
          const result = await api.render(`mermaid-preview-${++renderCount}`, code)
          if (!cancelled) setRendered({ code, svg: result.svg, error: null })
        } catch (cause) {
          if (!cancelled) setRendered({ code, svg: '', error: describeMermaidError(cause) })
        }
      })()
    }, RENDER_DEBOUNCE_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [code])

  // 进全屏时缩放回到 100%，别带着上一轮的放大比例进来
  function toggleFull() {
    setFull((value) => {
      const next = !value
      if (!next) setZoom(MERMAID_ZOOM_DEFAULT)
      return next
    })
  }

  // 全屏面板盖住了工具栏，所以留键盘退路：Esc 退出，+ / - 缩放
  useEffect(() => {
    if (!full) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFull(false)
        setZoom(MERMAID_ZOOM_DEFAULT)
      } else if (event.key === '=' || event.key === '+') {
        setZoom((value) => stepZoom(value, 1))
      } else if (event.key === '-' || event.key === '_') {
        setZoom((value) => stepZoom(value, -1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [full])

  const docOptions = useMemo(
    () => store.docs.map((item) => ({ value: item.id, label: item.name })),
    [store.docs],
  )

  const editCode = (next: string) => setStore((current) => withDocCode(current, doc.id, next))

  const newDoc = () => {
    setStore((current) => addDoc(current, createDoc('')))
    setFull(false)
    setZoom(MERMAID_ZOOM_DEFAULT)
  }

  const handleDownload = () => {
    if (!svg) return
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = svgFileName(doc.code)
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const status = !code
    ? '等待输入'
    : rendering
      ? '解析中…'
      : error
        ? '无法解析'
        : `已渲染 · ${diagramType}`

  return (
    <div className="tool">
      <div className="tool-bar">
        <Select
          className="tool-select mermaid-doc-select"
          panelClassName="tool-select-panel"
          ariaLabel="本地草稿"
          panelMinWidth={220}
          value={doc.id}
          onChange={(id) => setStore((current) => setActiveDoc(current, id))}
          options={docOptions}
        />
        <button type="button" className="tool-button" onClick={newDoc}>
          新建
        </button>
        <button type="button" className="tool-button" onClick={() => editCode('')} disabled={!doc.code}>
          清空
        </button>
        <button
          type="button"
          className="tool-button"
          onClick={() => setConfirmOpen(true)}
          disabled={store.docs.length < 2}
        >
          删除
        </button>
        <span className="tool-bar-end" />
        <button
          type="button"
          className="tool-button"
          onClick={() => svg && void copy(svg, 'svg')}
          disabled={!svg}
        >
          {isCopied('svg') ? '已复制' : '复制 SVG'}
        </button>
        <button type="button" className="tool-button" onClick={handleDownload} disabled={!svg}>
          下载 SVG
        </button>
        <button type="button" className="tool-button" onClick={toggleFull}>
          {full ? '退出全屏' : '全屏'}
        </button>
      </div>

      <div className="tool-bar mermaid-examples">
        <span className="tool-inline">示例</span>
        {MERMAID_EXAMPLES.map((item) => (
          <button
            key={item.label}
            type="button"
            className="tool-mini"
            onClick={() => editCode(item.code)}
          >
            {item.label}
          </button>
        ))}
        <span className="tool-meta tool-bar-end">
          草稿存在本机浏览器 · 共 {store.docs.length} 份 · 改动自动保存
        </span>
      </div>

      <div className="tool-split mermaid-split">
        <section className="tool-pane">
          <div className="tool-pane-head">
            <span>源码 · {diagramType}</span>
            <span className="tool-meta">{doc.code.length} 字符</span>
          </div>
          <textarea
            className="tool-editor mermaid-editor"
            aria-label="Mermaid 源码"
            spellCheck={false}
            placeholder={'粘贴 Mermaid 源码，例如：\nflowchart LR\n  A --> B'}
            value={doc.code}
            onChange={(event) => editCode(event.target.value)}
          />
        </section>

        <section className={`tool-pane mermaid-preview${full ? ' is-full' : ''}`}>
          <div className="tool-pane-head">
            <span>{status}</span>
            {full ? (
              <div className="mermaid-zoom">
                <button
                  type="button"
                  className="tool-mini"
                  aria-label="缩小"
                  onClick={() => setZoom((value) => stepZoom(value, -1))}
                >
                  −
                </button>
                <span className="tool-meta mermaid-zoom-value">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  className="tool-mini"
                  aria-label="放大"
                  onClick={() => setZoom((value) => stepZoom(value, 1))}
                >
                  +
                </button>
                <button
                  type="button"
                  className="tool-mini"
                  onClick={() => setZoom(MERMAID_ZOOM_DEFAULT)}
                  disabled={zoom === MERMAID_ZOOM_DEFAULT}
                >
                  复位
                </button>
                <button type="button" className="tool-button" onClick={toggleFull}>
                  退出全屏
                </button>
              </div>
            ) : (
              <span className="tool-meta">
                {error?.line ? `第 ${error.line} 行` : svg ? '可复制或下载 SVG' : '实时预览'}
              </span>
            )}
          </div>
          <div className="mermaid-preview-body">
            {svg ? (
              <div
                className="mermaid-svg"
                style={{ width: `${zoom * 100}%` }}
                dangerouslySetInnerHTML={{ __html: svg }}
              />
            ) : (
              <p className="tool-empty">
                {error
                  ? '这一版解析失败，改完源码右侧会重新出图。'
                  : rendering
                    ? '解析中…'
                    : '输入源码，或点上方示例开始。'}
              </p>
            )}
          </div>
          {error && (
            <pre className="tool-error mermaid-error">
              {error.line ? `第 ${error.line} 行：\n` : ''}
              {error.message}
            </pre>
          )}
        </section>
      </div>

      <p className="tool-note">
        全部在本机解析渲染，源码不发请求；草稿只存在本浏览器，换设备或清站点数据会丢。
      </p>

      {confirmOpen && (
        <ConfirmDialog
          title="删除这份草稿？"
          description={`「${doc.name}」会从本机浏览器里移除，撤销不了。`}
          confirmText="删除"
          tone="danger"
          onConfirm={() => {
            setStore((current) => removeDoc(current, doc.id))
            setConfirmOpen(false)
          }}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </div>
  )
}
