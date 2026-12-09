/**
 * 字符编码工具的纯计算：ASCII 表、文本 ↔ 字节、乱码修复。
 *
 * 浏览器有 TextDecoder 但没有 TextEncoder 的 GBK 分支，所以这儿用 TextDecoder('gbk')
 * 把 0x81–0xFE × 0x40–0xFE 全解一遍，反推出一张「字符 → 双字节」的表。表是懒建的：
 * 只开 ASCII 页永远不会付出这份开销；第一次做 GBK 编码才建，之后复用。
 */

export type Encoding = 'utf-8' | 'gbk' | 'latin1' | 'utf-16le'

const DECODER_LABELS: Record<Encoding, string> = {
  'utf-8': 'utf-8',
  gbk: 'gbk',
  latin1: 'windows-1252',
  'utf-16le': 'utf-16le',
}

export const ENCODING_OPTIONS: { value: Encoding; label: string }[] = [
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'gbk', label: 'GBK / GB18030' },
  { value: 'latin1', label: 'Latin-1 (ISO-8859-1)' },
  { value: 'utf-16le', label: 'UTF-16LE' },
]

const decoderCache = new Map<string, TextDecoder>()

function getDecoder(encoding: Encoding, fatal: boolean): TextDecoder {
  const key = `${encoding}|${fatal}`
  const cached = decoderCache.get(key)
  if (cached) return cached
  const decoder = new TextDecoder(DECODER_LABELS[encoding], { fatal })
  decoderCache.set(key, decoder)
  return decoder
}

// ---------- ASCII 表 ----------

export interface AsciiRow {
  dec: number
  hex: string
  bin: string
  char: string
  name: string
  printable: boolean
}

const CONTROL_NAMES: Record<number, string> = {
  0: 'NUL 空字符',
  1: 'SOH 标题开始',
  2: 'STX 正文开始',
  3: 'ETX 正文结束',
  4: 'EOT 传输结束',
  5: 'ENQ 询问',
  6: 'ACK 确认',
  7: 'BEL 响铃',
  8: 'BS 退格',
  9: 'HT 水平制表',
  10: 'LF 换行',
  11: 'VT 垂直制表',
  12: 'FF 换页',
  13: 'CR 回车',
  14: 'SO 移出',
  15: 'SI 移入',
  16: 'DLE 数据链路转义',
  17: 'DC1 设备控制 1',
  18: 'DC2 设备控制 2',
  19: 'DC3 设备控制 3',
  20: 'DC4 设备控制 4',
  21: 'NAK 否认',
  22: 'SYN 同步空闲',
  23: 'ETB 块传输结束',
  24: 'CAN 取消',
  25: 'EM 介质结束',
  26: 'SUB 替换',
  27: 'ESC 转义',
  28: 'FS 文件分隔符',
  29: 'GS 组分隔符',
  30: 'RS 记录分隔符',
  31: 'US 单元分隔符',
  32: 'SP 空格',
  127: 'DEL 删除',
}

/** 0–127 全表。控制字符没有可显示的形，char 用「·」占位，名称里写缩写。 */
export const ASCII_ROWS: AsciiRow[] = Array.from({ length: 128 }, (_, dec) => {
  const printable = dec >= 32 && dec !== 127
  return {
    dec,
    hex: dec.toString(16).toUpperCase().padStart(2, '0'),
    bin: dec.toString(2).padStart(8, '0'),
    char: printable ? String.fromCharCode(dec) : '·',
    name: CONTROL_NAMES[dec] ?? '',
    printable,
  }
})

export const ASCII_CONTROL_ROWS = ASCII_ROWS.filter((row) => !row.printable)
export const ASCII_PRINTABLE_ROWS = ASCII_ROWS.filter((row) => row.printable)

/** 关键词过滤：十进制、十六进制、二进制、字符、名称都能命中 */
export function filterAsciiRows(rows: AsciiRow[], query: string): AsciiRow[] {
  const keyword = query.trim().toLowerCase()
  if (!keyword) return rows
  return rows.filter(
    (row) =>
      String(row.dec) === keyword ||
      row.hex.toLowerCase() === keyword ||
      row.hex.toLowerCase() === keyword.replace(/^0x/, '') ||
      row.char.toLowerCase() === keyword ||
      row.name.toLowerCase().includes(keyword) ||
      row.bin === keyword,
  )
}

// ---------- 文本 ↔ 字节 ----------

export function utf8Bytes(text: string): number[] {
  return Array.from(new TextEncoder().encode(text))
}

export function latin1Bytes(text: string): number[] {
  const out: number[] = []
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    // 超出 0xFF 的字符在 Latin-1 里根本不存在，用 '?' 占位，别静默丢字节
    out.push(code <= 0xff ? code : 0x3f)
  }
  return out
}

export function utf16Units(text: string): number[] {
  const out: number[] = []
  for (let index = 0; index < text.length; index += 1) out.push(text.charCodeAt(index))
  return out
}

let gbkEncodeMap: Map<string, number[]> | null = null

/** 懒建 GBK 反查表：用 TextDecoder('gbk') 把双字节空间全解一遍 */
function gbkTable(): Map<string, number[]> {
  if (gbkEncodeMap) return gbkEncodeMap
  const map = new Map<string, number[]>()
  const decoder = new TextDecoder('gbk')
  const pair = new Uint8Array(2)
  for (let lead = 0x81; lead <= 0xfe; lead += 1) {
    for (let trail = 0x40; trail <= 0xfe; trail += 1) {
      if (trail === 0x7f) continue
      pair[0] = lead
      pair[1] = trail
      const decoded = decoder.decode(pair)
      // 只收「恰好一个字符」的映射，代理区/非法组合解出来是替换符或空串
      if (decoded.length === 1 && decoded !== '\uFFFD' && !map.has(decoded)) {
        map.set(decoded, [lead, trail])
      }
    }
  }
  gbkEncodeMap = map
  return map
}

export function gbkBytes(text: string): number[] {
  const map = gbkTable()
  const out: number[] = []
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x80) {
      out.push(code)
      continue
    }
    const pair = map.get(char)
    if (pair) out.push(pair[0], pair[1])
    // 编不出来的字符（生僻字、Emoji）不写占位符，直接跳过，交给调用方看长度变化
  }
  return out
}

export function encodeText(text: string, encoding: Encoding): number[] {
  if (encoding === 'gbk') return gbkBytes(text)
  if (encoding === 'latin1') return latin1Bytes(text)
  if (encoding === 'utf-16le') {
    const out: number[] = []
    for (const unit of utf16Units(text)) {
      out.push(unit & 0xff, (unit >> 8) & 0xff)
    }
    return out
  }
  return utf8Bytes(text)
}

/**
 * 手写 Latin-1 解码。
 *
 * 不能用 TextDecoder('latin1')：WHATWG 把 iso-8859-1 标签映射到 windows-1252，
 * 0x80–0x9F 里有几个字节在那里是未定义、会变成替换符，UTF-8 中文字节一过就丢信息，
 * 修乱码需要的是「一个字节就是一个码位」的真 Latin-1。
 */
export function decodeLatin1(bytes: ArrayLike<number>): string {
  const view = bytes instanceof Uint8Array ? bytes : Uint8Array.from(Array.from(bytes))
  let out = ''
  for (let index = 0; index < view.length; index += 0x4000) {
    out += String.fromCharCode(...view.subarray(index, index + 0x4000))
  }
  return out
}

export function decodeBytes(bytes: ArrayLike<number>, encoding: Encoding): string {
  if (encoding === 'latin1') return decodeLatin1(bytes)
  const view = bytes instanceof Uint8Array ? bytes : Uint8Array.from(Array.from(bytes))
  try {
    return getDecoder(encoding, false).decode(view)
  } catch {
    return ''
  }
}

/** 严格解码：遇到非法字节就抛错，用来判断「这段字节到底是什么编码」 */
export function decodeStrict(bytes: ArrayLike<number>, encoding: Encoding): string | null {
  if (encoding === 'latin1') return decodeLatin1(bytes)
  const view = bytes instanceof Uint8Array ? bytes : Uint8Array.from(Array.from(bytes))
  try {
    return getDecoder(encoding, true).decode(view)
  } catch {
    return null
  }
}

// ---------- 字节文本解析与排版 ----------

/**
 * 把用户粘进来的各种字节写法归一成数字数组：
 * 支持 `E4 BD A0`、`e4bda0`、`0xE4,0xBD`、`\xE4\xBD`、`%E4%BD%A0`、`228 189 160`。
 */
export function parseByteInput(input: string): number[] | null {
  const text = input.trim()
  if (!text) return null

  // 纯十六进制连写：e4bda0 / E4BDA0E5A5BD
  const compact = text.replace(/\s+/g, '')
  if (/^(?:0x)?[0-9a-fA-F]{2,}$/.test(compact) && compact.length % 2 === 0) {
    const clean = compact.replace(/^0x/i, '')
    const bytes: number[] = []
    for (let index = 0; index < clean.length; index += 2) {
      bytes.push(Number.parseInt(clean.slice(index, index + 2), 16))
    }
    return bytes
  }

  const tokens = text
    .replace(/\\x/gi, ' ')
    .replace(/%/g, ' ')
    .replace(/0x/gi, ' ')
    .replace(/[,，;；:：\n\r\t]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  if (!tokens.length) return null
  const bytes: number[] = []
  for (const token of tokens) {
    if (/^[0-9a-fA-F]{1,2}$/.test(token)) {
      bytes.push(Number.parseInt(token, 16))
    } else if (/^\d{1,3}$/.test(token) && Number(token) <= 255) {
      // 全数字且 <=255 时按十进制读；「12」这种歧义值优先当十六进制，见上面分支
      bytes.push(Number(token))
    } else {
      return null
    }
  }
  return bytes
}

export function formatHexBytes(bytes: number[], upper = true): string {
  return bytes
    .map((byte) => {
      const hex = byte.toString(16).padStart(2, '0')
      return upper ? hex.toUpperCase() : hex
    })
    .join(' ')
}

export function formatEscapedBytes(bytes: number[], style: 'hex' | 'percent' | 'c'): string {
  if (style === 'percent') return bytes.map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, '0')}`).join('')
  if (style === 'c') return bytes.map((byte) => `\\x${byte.toString(16).toUpperCase().padStart(2, '0')}`).join('')
  return formatHexBytes(bytes)
}

export interface CodePointRow {
  char: string
  code: number
  unicode: string
  utf8: string
  gbk: string
}

/** 逐字符拆出码位和各编码下的字节，供「按字符看」表格用 */
export function codePointRows(text: string): CodePointRow[] {
  const rows: CodePointRow[] = []
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    rows.push({
      char,
      code,
      unicode: `U+${code.toString(16).toUpperCase().padStart(4, '0')}`,
      utf8: formatHexBytes(utf8Bytes(char)),
      gbk: formatHexBytes(gbkBytes(char)) || '—',
    })
  }
  return rows
}

// ---------- 乱码修复 ----------

export interface RepairCandidate {
  key: string
  label: string
  how: string
  result: string
  score: number
  changed: boolean
}

/**
 * 给一段文本打「像不像正常文字」的分，0–100。
 *
 * 只数两类毛病：替换符/问号/控制字符（明确表示解不出来），以及 0x80–0xFF 的 Latin-1
 * 区字符（正常中文和英文里几乎不出现，出现基本就是 ä½ å¥½ 这种残渣）。
 * 早期版本按「汉字加分、字母加分」累加，结果一串 ??? 也能拿高分，把正确结果挤到后面。
 */
export function readabilityScore(text: string): number {
  const chars = [...text]
  if (!chars.length) return 0
  let broken = 0
  let suspicious = 0
  for (const char of chars) {
    const code = char.codePointAt(0) ?? 0
    if (char === '\uFFFD' || char === '?' || (code < 0x20 && char !== '\n' && char !== '\t')) {
      broken += 1
    } else if (code >= 0x80 && code <= 0xff) {
      suspicious += 1
    }
  }
  const penalty = broken * 2 + suspicious
  return Math.max(0, Math.round(100 * (1 - penalty / chars.length)))
}

/**
 * 每条规则都是「逆向」的：乱码是「原始字节被按甲乙两个编码先后处理」的产物，
 * 所以要先把乱码按乙编码拿回原始字节，再按甲编码重新解码。
 * 注意方向别写反——把正常文本再解码一遍只会更乱。
 */
const REPAIR_RULES: { key: string; label: string; how: string; run: (text: string) => string }[] = [
  {
    key: 'latin1-as-utf8',
    label: '原本是 UTF-8，被按 Latin-1 读',
    how: '按 Latin-1 还原字节，再按 UTF-8 解码（ä½ å¥½、Ã¤Â¸Â­ 这一类）',
    run: (text) => decodeBytes(latin1Bytes(text), 'utf-8'),
  },
  {
    key: 'gbk-as-utf8',
    label: '原本是 UTF-8，被按 GBK 读',
    how: '按 GBK 还原字节，再按 UTF-8 解码（浣犲ソ 这一类）',
    run: (text) => decodeBytes(gbkBytes(text), 'utf-8'),
  },
  {
    key: 'latin1-as-gbk',
    label: '原本是 GBK，被按 Latin-1 读',
    how: '按 Latin-1 还原字节，再按 GBK 解码（ÄãºÃ 这一类）',
    run: (text) => decodeBytes(latin1Bytes(text), 'gbk'),
  },
]

/** 把所有可能的错配都跑一遍，按可读性从高到低排；没变化的路径不返回 */
export function repairCandidates(text: string): RepairCandidate[] {
  if (!text.trim()) return []
  const candidates: RepairCandidate[] = []
  for (const rule of REPAIR_RULES) {
    let result = ''
    try {
      result = rule.run(text)
    } catch {
      continue
    }
    if (!result || result === text) continue
    candidates.push({
      key: rule.key,
      label: rule.label,
      how: rule.how,
      result,
      score: readabilityScore(result),
      changed: true,
    })
  }
  return candidates.sort((a, b) => b.score - a.score)
}
