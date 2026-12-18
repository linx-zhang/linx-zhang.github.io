/**
 * Mermaid 工具的纯逻辑：本地草稿模型、示例源码、报错整形、图表类型识别。
 *
 * 这一层不碰 DOM 也不碰 localStorage，只处理普通对象，方便单测；
 * 组件的读写、渲染、复制留在 MermaidTool.tsx。
 */

export const MERMAID_STORE_KEY = 'linx-tools-mermaid:v1'
/** 本地最多留 20 份草稿，再多就丢更新时间最早的那份 */
export const MERMAID_MAX_DOCS = 20
/** 单份源码上限：localStorage 单键 5 MB，但 mermaid 解析本身也吃内存，不必留太大 */
export const MERMAID_MAX_CODE = 20_000
/** 草稿名取自源码第一行，太长就截断 */
export const MERMAID_NAME_MAX = 24

export interface MermaidDoc {
  id: string
  name: string
  code: string
  updatedAt: number
}

export interface MermaidStore {
  activeId: string
  docs: MermaidDoc[]
}

export interface MermaidError {
  /** 报错指向的行号，解析不出时为 null */
  line: number | null
  message: string
}

export const DEFAULT_MERMAID_CODE = `flowchart LR
  A["输入源码"] --> B{"语法检查"}
  B -->|通过| C["右侧出图"]
  B -->|失败| D["定位到行"]
  C --> E["存成本地草稿"]
  D --> A
`

export const MERMAID_EXAMPLES: { label: string; code: string }[] = [
  {
    label: '流程图',
    code: DEFAULT_MERMAID_CODE,
  },
  {
    label: '时序图',
    code: `sequenceDiagram
  autonumber
  participant U as 用户
  participant T as 工具箱
  participant L as 本地草稿
  U->>T: 粘贴 Mermaid 源码
  T->>T: 解析并渲染
  T-->>U: 右侧出图
  T->>L: 自动保存
`,
  },
  {
    label: 'ER 图',
    code: `erDiagram
  USER ||--o{ DRAFT : owns
  DRAFT {
    string id PK
    string name
    text code
    datetime updated_at
  }
  USER {
    string email PK
    string role
  }
`,
  },
]

/**
 * 站点配色映射进 mermaid：结构用同一套 Tailwind gray，状态色只借危险红与链接蓝。
 * 值必须是上面这几种灰 + 两个语义色，单测会拦住手滑写进来的新颜色。
 */
export const MERMAID_THEME_VARIABLES: Record<string, string> = {
  primaryColor: '#f9fafb',
  primaryBorderColor: '#d1d5db',
  primaryTextColor: '#1f2937',
  secondaryColor: '#f3f4f6',
  tertiaryColor: '#ffffff',
  mainBkg: '#f9fafb',
  nodeBorder: '#d1d5db',
  clusterBkg: '#ffffff',
  clusterBorder: '#e5e7eb',
  lineColor: '#9ca3af',
  textColor: '#1f2937',
  titleColor: '#111827',
  edgeLabelBackground: '#ffffff',
  noteBkgColor: '#f9fafb',
  noteBorderColor: '#e5e7eb',
  noteTextColor: '#4b5563',
  actorBkg: '#f9fafb',
  actorBorder: '#d1d5db',
  actorTextColor: '#1f2937',
  actorLineColor: '#9ca3af',
  signalColor: '#6b7280',
  signalTextColor: '#1f2937',
  labelBoxBkgColor: '#f3f4f6',
  labelBoxBorderColor: '#d1d5db',
  labelTextColor: '#1f2937',
  loopTextColor: '#6b7280',
  activationBkgColor: '#f3f4f6',
  activationBorderColor: '#d1d5db',
  sequenceNumberColor: '#ffffff',
  // 饼图是唯一真正「用颜色编码数值」的地方，沿用餐饮热力图那套陶土色阶
  pie1: '#87554a',
  pie2: '#a87c70',
  pie3: '#c4a79c',
  pie4: '#ded0c9',
  pie5: '#f0e7e2',
  pie6: '#87554a',
  pieTitleTextSize: '14px',
  pieSectionTextColor: '#ffffff',
  pieLegendTextColor: '#4b5563',
  pieStrokeColor: '#ffffff',
  pieOuterStrokeColor: '#e5e7eb',
  // 甘特的进度条同样只留一层灰，今天线用链接蓝
  taskBkgColor: '#f3f4f6',
  taskTextColor: '#1f2937',
  taskTextDarkColor: '#1f2937',
  taskBorderColor: '#d1d5db',
  activeTaskBkgColor: '#e5e7eb',
  activeTaskBorderColor: '#9ca3af',
  critBkgColor: '#fecaca',
  critBorderColor: '#b91c1c',
  todayLineColor: '#2563eb',
}

function nowStamp(): number {
  return Date.now()
}

export function newDocId(seed: number): string {
  return `d${seed.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function clampCode(code: string): string {
  return code.length > MERMAID_MAX_CODE ? code.slice(0, MERMAID_MAX_CODE) : code
}

/** 第一行有效源码当草稿名：跳过空行、注释和 frontmatter 分隔线 */
export function firstMeaningfulLine(code: string): string {
  for (const raw of code.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('%%') || line === '---') continue
    return line
  }
  return ''
}

export function docName(code: string): string {
  const line = firstMeaningfulLine(code)
  if (!line) return '未命名'
  // `flowchart TD` 这种纯方向声明不算内容，去掉方向后取别的字
  const stripped = line.replace(/^(flowchart|graph)\s+[A-Za-z]{2}\s*/i, '').trim()
  const text = stripped || line
  return text.length > MERMAID_NAME_MAX ? `${text.slice(0, MERMAID_NAME_MAX - 1)}…` : text
}

export function createDoc(code: string, at = nowStamp(), id = newDocId(at)): MermaidDoc {
  return { id, name: docName(code), code: clampCode(code), updatedAt: at }
}

export function createStore(code = DEFAULT_MERMAID_CODE, at = nowStamp(), id = newDocId(at)): MermaidStore {
  const doc = createDoc(code, at, id)
  return { activeId: doc.id, docs: [doc] }
}

function isDoc(value: unknown): value is MermaidDoc {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.name === 'string' &&
    typeof record.code === 'string' &&
    typeof record.updatedAt === 'number'
  )
}

/** 读进来的东西不可信：字段缺失、结构过时、被手改过都退回一份默认草稿 */
export function parseStore(raw: string | null, at = nowStamp()): MermaidStore {
  if (!raw) return createStore(DEFAULT_MERMAID_CODE, at)
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return createStore(DEFAULT_MERMAID_CODE, at)
    const record = parsed as Record<string, unknown>
    const docs = Array.isArray(record.docs) ? record.docs.filter(isDoc) : []
    if (docs.length === 0) return createStore(DEFAULT_MERMAID_CODE, at)
    const kept = docs
      .slice()
      .sort((left, right) => right.updatedAt - left.updatedAt)
      .slice(0, MERMAID_MAX_DOCS)
      .map((doc) => ({ ...doc, code: clampCode(doc.code) }))
    const activeId =
      typeof record.activeId === 'string' && kept.some((doc) => doc.id === record.activeId)
        ? record.activeId
        : kept[0].id
    return { activeId, docs: kept }
  } catch {
    return createStore(DEFAULT_MERMAID_CODE, at)
  }
}

export function serializeStore(store: MermaidStore): string {
  return JSON.stringify(store)
}

export function activeDoc(store: MermaidStore): MermaidDoc {
  return store.docs.find((doc) => doc.id === store.activeId) ?? store.docs[0]
}

export function setActiveDoc(store: MermaidStore, id: string): MermaidStore {
  return store.docs.some((doc) => doc.id === id) ? { ...store, activeId: id } : store
}

export function withDocCode(store: MermaidStore, id: string, code: string, at = nowStamp()): MermaidStore {
  return {
    ...store,
    docs: store.docs.map((doc) =>
      doc.id === id ? { ...doc, code: clampCode(code), name: docName(code), updatedAt: at } : doc,
    ),
  }
}

/** 新建：插到最前并切过去；超过上限时挤掉更新时间最早的 */
export function addDoc(store: MermaidStore, doc: MermaidDoc): MermaidStore {
  const docs = [doc, ...store.docs]
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, MERMAID_MAX_DOCS)
  return { activeId: doc.id, docs }
}

/** 删除：删空了就补一份空草稿，保证永远有地方能写 */
export function removeDoc(store: MermaidStore, id: string, at = nowStamp()): MermaidStore {
  const docs = store.docs.filter((doc) => doc.id !== id)
  if (docs.length === 0) return createStore('', at)
  return { activeId: id === store.activeId ? docs[0].id : store.activeId, docs }
}

/** 去掉终端颜色转义（ESC[..m）。用 charCode 拼，避免在正则里直接写控制字符 */
function stripAnsi(text: string): string {
  const esc = String.fromCharCode(27)
  return text
    .split(esc)
    .map((part, index) => (index === 0 ? part : part.replace(/^\[[0-9;]*m/, '')))
    .join('')
}

function readErrorText(error: unknown): string {
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>
    for (const key of ['str', 'message']) {
      const value = record[key]
      if (typeof value === 'string' && value.trim()) return value
    }
  }
  return String(error)
}

/**
 * mermaid 抛出来的是一段带箭头和 `^` 标注的多行文本，直接铺给用户很难读。
 * 这里去掉纯符号行、折叠成最多 6 行，并把 `line N` 单独拎出来做行号提示。
 */
export function describeMermaidError(error: unknown): MermaidError {
  const text = stripAnsi(readErrorText(error)).replace(/\r/g, '').trim()
  const lineMatch = text.match(/line\s+([0-9]+)/i)
  const cleaned = text
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => !/^[\s\-^|~.·]*$/.test(line))
    .slice(0, 6)
    .join('\n')
    .trim()
  const message = cleaned.length > 600 ? `${cleaned.slice(0, 600)}…` : cleaned
  return {
    line: lineMatch ? Number(lineMatch[1]) : null,
    message: message || '无法解析这段 Mermaid 源码',
  }
}

const DIAGRAM_TYPES: [RegExp, string][] = [
  [/^(flowchart|graph)\b/i, '流程图'],
  [/^sequenceDiagram\b/i, '时序图'],
  [/^classDiagram/i, '类图'],
  [/^stateDiagram/i, '状态图'],
  [/^erDiagram/i, 'ER 图'],
  [/^gantt/i, '甘特图'],
  [/^pie/i, '饼图'],
  [/^journey/i, '用户旅程'],
  [/^gitGraph/i, 'Git 分支图'],
  [/^mindmap/i, '思维导图'],
  [/^timeline/i, '时间线'],
  [/^quadrantChart/i, '象限图'],
  [/^xychart/i, 'XY 图表'],
  [/^sankey/i, '桑基图'],
  [/^requirementDiagram/i, '需求图'],
  [/^C4/i, 'C4 图'],
]

/** 预览缩放的档位。只在定好的几档里走，避免出现 137% 这种没意义的比例 */
export const MERMAID_ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4]
export const MERMAID_ZOOM_DEFAULT = 1

/**
 * 加减一档；已经在两端就原地不动。
 * 传进来的比例不在档位表里（比如手改过）就回到默认，避免状态飘在半路。
 */
export function stepZoom(current: number, direction: 1 | -1): number {
  const index = MERMAID_ZOOM_STEPS.findIndex((step) => Math.abs(step - current) < 1e-6)
  if (index < 0) return MERMAID_ZOOM_DEFAULT
  const next = index + direction
  if (next < 0 || next >= MERMAID_ZOOM_STEPS.length) return MERMAID_ZOOM_STEPS[index]
  return MERMAID_ZOOM_STEPS[next]
}

export function detectDiagramType(code: string): string {
  const line = firstMeaningfulLine(code)
  if (!line) return '空草稿'
  for (const [pattern, label] of DIAGRAM_TYPES) {
    if (pattern.test(line)) return label
  }
  return '未知类型'
}
