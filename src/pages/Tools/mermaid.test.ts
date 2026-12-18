import { describe, expect, it } from 'vitest'
import {
  MERMAID_EXAMPLES,
  MERMAID_MAX_CODE,
  MERMAID_MAX_DOCS,
  MERMAID_THEME_VARIABLES,
  MERMAID_ZOOM_DEFAULT,
  MERMAID_ZOOM_STEPS,
  addDoc,
  activeDoc,
  createDoc,
  createStore,
  describeMermaidError,
  detectDiagramType,
  docName,
  firstMeaningfulLine,
  parseStore,
  removeDoc,
  serializeStore,
  stepZoom,
  withDocCode,
} from './mermaid'

describe('草稿命名', () => {
  it('空源码叫未命名', () => {
    expect(docName('')).toBe('未命名')
    expect(docName('   \n\n%% 只有注释\n')).toBe('未命名')
  })

  it('跳过注释和 frontmatter 分隔线，取第一行有效内容', () => {
    expect(docName('%% 注释\n---\nsequenceDiagram\n  A->>B: hi')).toBe('sequenceDiagram')
  })

  it('只有方向声明的流程图退回整行', () => {
    expect(docName('flowchart TD\n  A --> B')).toBe('flowchart TD')
  })

  it('超长名字截断并加省略号', () => {
    const long = '很长的节点文案'.repeat(10)
    const name = docName(long)
    expect(name.length).toBeLessThanOrEqual(24)
    expect(name.endsWith('…')).toBe(true)
  })

  it('firstMeaningfulLine 忽略空白行', () => {
    expect(firstMeaningfulLine('\n\n  flowchart LR')).toBe('flowchart LR')
  })
})

describe('本地草稿存储', () => {
  it('没有存过就建一份默认草稿', () => {
    const store = parseStore(null)
    expect(store.docs).toHaveLength(1)
    expect(store.activeId).toBe(store.docs[0].id)
    expect(store.docs[0].code).toContain('flowchart')
  })

  it('坏 JSON 或结构不对都退回默认草稿，不抛错', () => {
    expect(parseStore('{oops').docs).toHaveLength(1)
    expect(parseStore('[]').docs).toHaveLength(1)
    expect(parseStore('{"docs":"nope"}').docs).toHaveLength(1)
  })

  it('activeId 指不到任何草稿时回落到第一份', () => {
    const store = parseStore(
      JSON.stringify({
        activeId: 'missing',
        docs: [
          { id: 'a', name: 'A', code: 'flowchart LR', updatedAt: 1 },
          { id: 'b', name: 'B', code: 'graph TD', updatedAt: 9 },
        ],
      }),
    )
    expect(store.docs.map((doc) => doc.id)).toEqual(['b', 'a'])
    expect(store.activeId).toBe('b')
  })

  it('超过上限只留最近更新的 20 份', () => {
    const docs = Array.from({ length: MERMAID_MAX_DOCS + 5 }, (_, index) => ({
      id: `d${index}`,
      name: `草稿${index}`,
      code: 'flowchart LR',
      updatedAt: index,
    }))
    const store = parseStore(JSON.stringify({ activeId: 'd0', docs }))
    expect(store.docs).toHaveLength(MERMAID_MAX_DOCS)
    expect(store.docs[0].id).toBe(`d${MERMAID_MAX_DOCS + 4}`)
  })

  it('超长源码在读取时被截断', () => {
    const store = parseStore(
      JSON.stringify({
        activeId: 'x',
        docs: [{ id: 'x', name: 'X', code: 'a'.repeat(MERMAID_MAX_CODE + 100), updatedAt: 1 }],
      }),
    )
    expect(store.docs[0].code).toHaveLength(MERMAID_MAX_CODE)
  })

  it('序列化后能原样读回来', () => {
    const store = createStore('graph TD\n  A --> B', 1000, 'fixed')
    expect(parseStore(serializeStore(store), 1000).docs[0].code).toBe('graph TD\n  A --> B')
  })
})

describe('增删改', () => {
  it('新建切到新草稿，且总数封顶', () => {
    let store = createStore('flowchart LR', 1000, 'base')
    store = { ...store, docs: Array.from({ length: MERMAID_MAX_DOCS }, (_, index) => ({
      id: `old${index}`,
      name: `旧${index}`,
      code: 'flowchart LR',
      updatedAt: index,
    })) }
    const doc = createDoc('', 2000, 'fresh')
    store = addDoc(store, doc)
    expect(store.activeId).toBe('fresh')
    expect(store.docs).toHaveLength(MERMAID_MAX_DOCS)
    expect(store.docs.some((item) => item.id === 'old0')).toBe(false)
  })

  it('改代码同时刷新名字和更新时间', () => {
    const store = createStore('flowchart LR', 1000, 'a')
    const next = withDocCode(store, 'a', 'sequenceDiagram\n  A->>B: hi', 2000)
    const doc = activeDoc(next)
    expect(doc.code).toBe('sequenceDiagram\n  A->>B: hi')
    expect(doc.name).toBe('sequenceDiagram')
    expect(doc.updatedAt).toBe(2000)
  })

  it('删掉当前草稿就切到下一份', () => {
    const store = {
      activeId: 'a',
      docs: [
        { id: 'a', name: 'A', code: 'flowchart LR', updatedAt: 2 },
        { id: 'b', name: 'B', code: 'graph TD', updatedAt: 1 },
      ],
    }
    const next = removeDoc(store, 'a')
    expect(next.activeId).toBe('b')
    expect(next.docs).toHaveLength(1)
  })

  it('删空了会补一份空草稿', () => {
    const store = createStore('flowchart LR', 1000, 'only')
    const next = removeDoc(store, 'only', 3000)
    expect(next.docs).toHaveLength(1)
    expect(next.docs[0].code).toBe('')
    expect(next.docs[0].name).toBe('未命名')
  })
})

describe('报错文案', () => {
  it('从 mermaid 的多行报错里挑出行号并去掉箭头行', () => {
    const error = new Error(
      [
        'Parse error on line 3:',
        '...  A --> B -- C ...',
        '-----------------------^',
        "Expecting 'SEMI', 'NEWLINE' got 'PS'",
      ].join('\n'),
    )
    const result = describeMermaidError(error)
    expect(result.line).toBe(3)
    expect(result.message).toContain('Parse error on line 3')
    expect(result.message).toContain('Expecting')
    expect(result.message).not.toContain('---^')
  })

  it('字符串和 str 字段都能读', () => {
    expect(describeMermaidError('boom at line 7').line).toBe(7)
    expect(describeMermaidError({ str: 'no such diagram' }).message).toBe('no such diagram')
  })

  it('空报错也有兜底文案', () => {
    expect(describeMermaidError('').message).toBe('无法解析这段 Mermaid 源码')
  })
})

describe('图表类型识别', () => {
  it('三个示例各自识别正确', () => {
    expect(detectDiagramType(MERMAID_EXAMPLES[0].code)).toBe('流程图')
    expect(detectDiagramType(MERMAID_EXAMPLES[1].code)).toBe('时序图')
    expect(detectDiagramType(MERMAID_EXAMPLES[2].code)).toBe('ER 图')
  })

  it('空源码与未知类型', () => {
    expect(detectDiagramType('')).toBe('空草稿')
    expect(detectDiagramType('hello world')).toBe('未知类型')
  })
})

describe('预览缩放档位', () => {
  it('按档位加减，不出现中间比例', () => {
    expect(MERMAID_ZOOM_DEFAULT).toBe(1)
    expect(stepZoom(1, 1)).toBe(1.25)
    expect(stepZoom(1, -1)).toBe(0.75)
    expect(stepZoom(0.5, 1)).toBe(0.75)
    expect(stepZoom(4, -1)).toBe(3)
  })

  it('到两端就停住，比例不在档位表里时回到 100%', () => {
    expect(stepZoom(4, 1)).toBe(4)
    expect(stepZoom(0.5, -1)).toBe(0.5)
    expect(stepZoom(1.37, 1)).toBe(MERMAID_ZOOM_DEFAULT)
    expect(MERMAID_ZOOM_STEPS).toContain(MERMAID_ZOOM_DEFAULT)
  })
})

describe('配色映射', () => {
  it('主题变量只使用站点灰阶、两个语义色、陶土色阶', () => {
    const allowed = new Set([
      '#fbfbfc',
      '#ffffff',
      '#f9fafb',
      '#f3f4f6',
      '#e5e7eb',
      '#d1d5db',
      '#9ca3af',
      '#6b7280',
      '#4b5563',
      '#374151',
      '#1f2937',
      '#111827',
      '#b91c1c',
      '#fecaca',
      '#2563eb',
      '#87554a',
      '#a87c70',
      '#c4a79c',
      '#ded0c9',
      '#f0e7e2',
    ])
    const colors = Object.values(MERMAID_THEME_VARIABLES).filter((value) => value.startsWith('#'))
    expect(colors.length).toBeGreaterThan(10)
    for (const color of colors) {
      expect(allowed.has(color.toLowerCase())).toBe(true)
    }
  })
})
