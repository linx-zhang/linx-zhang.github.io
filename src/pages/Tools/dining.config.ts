/**
 * 外食价格红线的数据源。**只放数据，不放逻辑**。
 *
 * 每条红线的含义：低于 hard 元，正经食材 + 茶位/餐盒的基础成本兜不住，
 * 只能靠冻货预制、砍量、到场加收把账做平。
 *
 * ── 维护约定（豆包改数据时只看这一段） ──
 * 1. 只改数字和文案，不要改结构。
 * 2. source 必须诚实：'user' 是实测口径，'estimate' 是按房租梯度推的，UI 会给
 *    estimate 打「估」标记。**不要把推算写成 user**，那等于把估算冒充实测。
 * 3. 深圳按区收录；东莞 / 广州 / 北京 / 上海只到市一级（一个城市一条）。
 * 4. 新增城市：在 AREAS 里加条目，cityId 取新值，再在 CITIES 里加一行。
 * 5. 新增品类：在 CATEGORIES 里加一条（含自己的价格轴与文案），然后给每个
 *    区域补上这个品类的 bands；缺 bands 的区域在该品类下会显示「未收录」。
 * 6. 改完跑 npm test，dining.test.ts 会卡住阈值倒挂、轴越界和区间重叠。
 */

export type CategoryId = 'meal' | 'fastfood'
export type Tier = 'hard' | 'caution' | 'normal' | 'pricey'
export type Basis = 'single' | 'double'

export interface Band {
  /** 硬红线：低于它不建议去 */
  hard: number
  /** 谨慎线上限 */
  caution: number
  /** 正常区间上限 */
  normal: number
  source: 'user' | 'estimate'
}

export interface AreaEntry {
  id: string
  cityId: string
  name: string
  bands: Partial<Record<CategoryId, Band>>
  /** 这个数是按什么推的，一句话；user 口径可以留空 */
  note?: string
}

export interface CategoryDef {
  id: CategoryId
  name: string
  /** 计价口径：正餐按双人合计看分量，快餐按单人看 */
  basis: Basis
  /** 价格轴：一格多宽、覆盖到哪 */
  axis: { min: number; max: number; step: number }
  /** 团购里最常出现的几个价位，点一下即可，不用打字 */
  quick: number[]
  /** 这个品类最常见的踩坑形态 */
  trap: string
  /** 每个档位一句话结论。按品类分别写：正餐说茶位，快餐说料理包 */
  reasons: Record<Tier, string>
}

export const CITIES = [
  { id: 'shenzhen', name: '深圳' },
  { id: 'guangzhou', name: '广州' },
  { id: 'dongguan', name: '东莞' },
  { id: 'beijing', name: '北京' },
  { id: 'shanghai', name: '上海' },
]

export const CATEGORIES: CategoryDef[] = [
  {
    id: 'meal',
    name: '正餐',
    basis: 'double',
    axis: { min: 60, max: 260, step: 10 },
    quick: [99, 128, 158, 188, 228],
    trap: '带锅底、要开火、收茶位的堂食。坑集中在冻货代替鲜货、肉量砍半、茶位纸巾另收。',
    reasons: {
      hard: '两份茶位加正经鲜货的成本都兜不住这个数，只能靠冻货、砍量或到店加菜把账做平。',
      caution: '团购引流的主战场，好店坏店混在一起，翻近一个月的实拍差评再决定。',
      normal: '正经连锁和口碑店的团购多落在这段，食材来源和分量基本撑得住。',
      pricey: '已经是中位数以上，食材通常不会糊弄，要注意的是花得值不值。',
    },
  },
  {
    id: 'fastfood',
    name: '快餐',
    basis: 'single',
    axis: { min: 10, max: 60, step: 5 },
    quick: [15, 20, 28, 38, 48],
    trap: '粉面、盖饭、套餐。坑集中在料理包复热、陈米、油反复用；贵几块反而更可能是现炒。',
    reasons: {
      hard: '这个价连一份正经肉菜加现煮米饭都覆盖不住，基本是料理包加热，油和米也不会讲究。',
      caution: '街边主流价位，有现炒的夫妻店，也有纯复热的档口，看有没有明档和现做。',
      normal: '这个价位大概率是真材实料现做，米饭和油的质量也开始有保障。',
      pricey: '比同城快餐中位价高一截，通常是现炒或品牌店，性价比一般但不容易吃出问题。',
    },
  },
]

/**
 * 深圳按区；其余四城只到市。
 *
 * 宝安 / 南山是实测口径，其余是按房租与人力梯度推的：以宝安为 1.0，
 * 南山 1.1、福田 1.25、罗湖 1.15、龙华 1.0、龙岗 0.95；广州按深圳均值、
 * 东莞 0.9、北京 1.3、上海 1.4 粗排。拿到真实团购样本后逐条替换成 user。
 */
export const AREAS: AreaEntry[] = [
  // ── 深圳 ──
  {
    id: 'sz-baoan',
    cityId: 'shenzhen',
    name: '宝安',
    bands: {
      meal: { hard: 100, caution: 130, normal: 200, source: 'user' },
      fastfood: { hard: 18, caution: 28, normal: 45, source: 'estimate' },
    },
  },
  {
    id: 'sz-nanshan',
    cityId: 'shenzhen',
    name: '南山',
    bands: {
      meal: { hard: 110, caution: 150, normal: 220, source: 'user' },
      fastfood: { hard: 22, caution: 32, normal: 50, source: 'estimate' },
    },
  },
  {
    id: 'sz-futian',
    cityId: 'shenzhen',
    name: '福田',
    bands: {
      meal: { hard: 125, caution: 165, normal: 235, source: 'estimate' },
      fastfood: { hard: 24, caution: 35, normal: 55, source: 'estimate' },
    },
    note: 'CBD 商场店，房租最高一档',
  },
  {
    id: 'sz-luohu',
    cityId: 'shenzhen',
    name: '罗湖',
    bands: {
      meal: { hard: 115, caution: 150, normal: 220, source: 'estimate' },
      fastfood: { hard: 22, caution: 33, normal: 52, source: 'estimate' },
    },
    note: '老城区，铺租低于福田，客流结构接近南山',
  },
  {
    id: 'sz-longhua',
    cityId: 'shenzhen',
    name: '龙华',
    bands: {
      meal: { hard: 100, caution: 135, normal: 205, source: 'estimate' },
      fastfood: { hard: 18, caution: 28, normal: 45, source: 'estimate' },
    },
    note: '园区与城中村混住，房租接近宝安',
  },
  {
    id: 'sz-longgang',
    cityId: 'shenzhen',
    name: '龙岗',
    bands: {
      meal: { hard: 95, caution: 125, normal: 195, source: 'estimate' },
      fastfood: { hard: 17, caution: 27, normal: 43, source: 'estimate' },
    },
    note: '房租最低一档，客流也薄，同质价比反而最好',
  },

  // ── 广州 ──
  {
    id: 'gz-all',
    cityId: 'guangzhou',
    name: '广州',
    bands: {
      meal: { hard: 110, caution: 145, normal: 215, source: 'estimate' },
      fastfood: { hard: 20, caution: 30, normal: 48, source: 'estimate' },
    },
    note: '只到市一级；老城区与大商圈未分开收录',
  },

  // ── 东莞 ──
  {
    id: 'dg-all',
    cityId: 'dongguan',
    name: '东莞',
    bands: {
      meal: { hard: 90, caution: 120, normal: 185, source: 'estimate' },
      fastfood: { hard: 15, caution: 24, normal: 40, source: 'estimate' },
    },
    note: '只到市一级；镇街之间差距大，按所在镇上下浮动',
  },

  // ── 北京 ──
  {
    id: 'bj-all',
    cityId: 'beijing',
    name: '北京',
    bands: {
      meal: { hard: 130, caution: 170, normal: 250, source: 'estimate' },
      fastfood: { hard: 22, caution: 34, normal: 55, source: 'estimate' },
    },
    note: '只到市一级；五环内外未分开收录',
  },

  // ── 上海 ──
  {
    id: 'sh-all',
    cityId: 'shanghai',
    name: '上海',
    bands: {
      meal: { hard: 140, caution: 180, normal: 260, source: 'estimate' },
      fastfood: { hard: 25, caution: 38, normal: 60, source: 'estimate' },
    },
    note: '只到市一级；内环与郊区未分开收录',
  },
]

/** 风险区间：hard 档来自实测口径，其余三档是推算，UI 标「估」 */
export const RISK: Record<
  Tier,
  { min: number; max: number; source: 'user' | 'estimate'; label: string; percentile: string }
> = {
  hard: { min: 0.88, max: 0.95, source: 'user', label: '别去', percentile: '20 分位以内' },
  caution: { min: 0.35, max: 0.6, source: 'estimate', label: '谨慎，先查实拍差评', percentile: '20–40 分位' },
  normal: { min: 0.1, max: 0.22, source: 'estimate', label: '正常区间，可以下手', percentile: '50–70 分位' },
  pricey: { min: 0.03, max: 0.08, source: 'estimate', label: '偏贵，但食材基本不会糊弄', percentile: '70 分位以上' },
}

export const DATA_VERSION = '2026-12-05'