import { useState } from 'react'
import type { CSSProperties } from 'react'
import Select from '@/components/Select'
import { CITIES, CATEGORIES, type CategoryId, type Tier } from './dining.config'
import {
  areasOfCity,
  axisBounds,
  bandOf,
  buildMatrix,
  categoryById,
  judge,
  needlePercent,
  tierColor,
  unitText,
} from './dining'

const TIER_NAME: Record<Tier, string> = {
  hard: '硬红线以内',
  caution: '谨慎区',
  normal: '正常区间',
  pricey: '偏贵区',
}

const fill = (tier: Tier) => tierColor(tier)

const CITY_OPTIONS = CITIES.map((city) => ({ value: city.id, label: city.name }))
const CAT_OPTIONS = CATEGORIES.map((cat) => ({ value: cat.id, label: cat.name }))

// 键名带版本：默认区域从南山改成宝安这类调整要能落到老访客身上，旧键直接作废
const STORE_KEY = 'tool:dining:v2'
const DEFAULTS = { cityId: 'shenzhen', areaId: 'sz-baoan', catId: 'meal' as CategoryId }

interface Prefs {
  cityId: string
  areaId: string
  catId: CategoryId
}

/** 记住上次看的城市 / 区 / 品类：饭点打开就能直接用，不用每次重新点一遍 */
function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (!raw) return DEFAULTS
    const saved = JSON.parse(raw) as Partial<Prefs>
    const cityId = CITIES.some((city) => city.id === saved.cityId) ? saved.cityId! : DEFAULTS.cityId
    const areas = areasOfCity(cityId)
    const areaId = areas.some((area) => area.id === saved.areaId) ? saved.areaId! : areas[0].id
    const catId = CATEGORIES.some((cat) => cat.id === saved.catId) ? saved.catId! : DEFAULTS.catId
    return { cityId, areaId, catId }
  } catch {
    // 隐私模式下 localStorage 会直接抛，退回默认值即可，不该因为这个白屏
    return DEFAULTS
  }
}

function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(prefs))
  } catch {
    /* 存不进去就算了 */
  }
}

export default function DiningTool() {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  const [price, setPrice] = useState('')

  const cat = categoryById(prefs.catId)
  const areas = areasOfCity(prefs.cityId)
  const band = bandOf(prefs.areaId, prefs.catId)
  const value = Number(price)
  const valid = price.trim() !== '' && Number.isFinite(value) && value > 0
  const verdict = valid && band ? judge(value, band, cat) : null

  const rows = buildMatrix(prefs.cityId, prefs.catId)
  const pct = valid ? needlePercent(value, cat) : null
  const unit = unitText(cat)

  const update = (next: Partial<Prefs>) => {
    const merged = { ...prefs, ...next }
    setPrefs(merged)
    savePrefs(merged)
  }

  const pickCity = (cityId: string) => {
    // 换城市时区域必须跟着换，否则会残留上一个城市的区
    const nextAreas = areasOfCity(cityId)
    update({ cityId, areaId: nextAreas[0].id })
  }

  const pickCat = (catId: CategoryId) => {
    // 正餐 158 切到快餐没有意义，量级完全不同，直接清空
    setPrice('')
    update({ catId })
  }

  const marks = band
    ? [
        { key: 'min', text: cat.axis.min, at: 0, align: 'start', tone: '' },
        { key: 'hard', text: band.hard, at: needlePercent(band.hard, cat), align: 'center', tone: 'hard' },
        { key: 'caution', text: band.caution, at: needlePercent(band.caution, cat), align: 'center', tone: 'caution' },
        { key: 'normal', text: band.normal, at: needlePercent(band.normal, cat), align: 'center', tone: 'normal' },
        { key: 'max', text: cat.axis.max, at: 1, align: 'end', tone: '' },
      ]
    : []

  return (
    <div className="tool">
      <div className="tool-bar">
        <span className="tool-inline">城市</span>
        <Select
          className="tool-select"
          panelClassName="tool-select-panel"
          ariaLabel="城市"
          panelMinWidth={104}
          value={prefs.cityId}
          options={CITY_OPTIONS}
          onChange={pickCity}
        />
        <span className="tool-inline">吃</span>
        <Select
          className="tool-select"
          panelClassName="tool-select-panel"
          ariaLabel="品类"
          panelMinWidth={96}
          value={prefs.catId}
          options={CAT_OPTIONS}
          onChange={(next) => pickCat(next as CategoryId)}
        />
        {/* 标签和输入框包成一组：手机上换行时不会把「双人合计」和输入框拆到两行 */}
        <span className="tool-inline dining-field">
          <span>{unit}</span>
          <input
            className="tool-input dining-input"
            value={price}
            inputMode="decimal"
            spellCheck={false}
            placeholder="元"
            aria-label={`${unit}价（元）`}
            onChange={(event) => setPrice(event.target.value)}
          />
        </span>
      </div>

      {areas.length > 1 && (
        <div className="dining-chips" role="group" aria-label="区域">
          {areas.map((area) => (
            <button
              key={area.id}
              type="button"
              className={area.id === prefs.areaId ? 'dining-chip is-active' : 'dining-chip'}
              aria-pressed={area.id === prefs.areaId}
              onClick={() => update({ areaId: area.id })}
            >
              {area.name}
            </button>
          ))}
        </div>
      )}

      {/* 快捷价：团购就那几个数，点一下比敲键盘快，手机上尤其明显 */}
      <div className="dining-chips" role="group" aria-label="常见价位">
        {cat.quick.map((quick) => (
          <button
            key={quick}
            type="button"
            className={price === String(quick) ? 'dining-quick is-active' : 'dining-quick'}
            onClick={() => setPrice(String(quick))}
          >
            {quick}
          </button>
        ))}
        <span className="tool-meta">常见团购价</span>
      </div>

      {verdict && (
        <div className={`dining-verdict is-${verdict.tier}`}>
          <div className="dining-verdict-main">
            <strong>{verdict.title}</strong>
            <span className="dining-verdict-risk">
              约 {Math.round((verdict.risk.min + verdict.risk.max) * 50)}%
              {verdict.risk.source === 'estimate' && <em>估</em>}
            </span>
          </div>
          <p className="dining-verdict-reason">{verdict.reason}</p>
          <p className="dining-verdict-meta">
            {areas.find((area) => area.id === prefs.areaId)?.name} · {cat.name} · {unit} {price} 元 ·{' '}
            {verdict.risk.percentile} · {verdict.gap}
            {band?.source === 'estimate' && <span className="dining-flag">该区红线为推算</span>}
          </p>
        </div>
      )}

      {!verdict && band && (
        <div className="dining-scale">
          <span className="dining-scale-item">
            <b>{`<${band.hard}`}</b>别去
          </span>
          <span className="dining-scale-item">
            <b>{`${band.hard}–${band.caution}`}</b>谨慎
          </span>
          <span className="dining-scale-item">
            <b>{`${band.caution}–${band.normal}`}</b>正常
          </span>
          <span className="dining-scale-item">
            <b>{`>${band.normal}`}</b>偏贵
          </span>
          {band.source === 'estimate' && <span className="dining-flag">该区红线为推算</span>}
        </div>
      )}

      {!band && (
        <p className="tool-note">这个区还没收录「{cat.name}」的红线，先看别的品类或城市。</p>
      )}

      <div className="dining-chart">
        <div className="dining-chart-head">
          <h3>{prefs.cityId === 'shenzhen' ? '各区的红线在哪' : `${cat.name}红线`}</h3>
          <span className="tool-meta">越深越容易踩 · 横轴{unit}价 · 点格子取价</span>
        </div>

        <div className="dining-plot">
          <div className="dining-axis">
            <span />
            <div className="dining-axis-ticks">
              {marks.map((mark) => (
                <span
                  key={mark.key}
                  className={mark.tone ? `dining-mark is-${mark.tone}` : 'dining-mark'}
                  style={{
                    left: `${mark.at * 100}%`,
                    transform:
                      mark.align === 'start'
                        ? 'none'
                        : mark.align === 'end'
                          ? 'translateX(-100%)'
                          : 'translateX(-50%)',
                  }}
                >
                  {mark.text}
                </span>
              ))}
            </div>
          </div>

          {rows.map((row) => (
            <div className="dining-row" key={row.area.id}>
              <span
                className={
                  row.area.id === prefs.areaId ? 'dining-row-label is-active' : 'dining-row-label'
                }
              >
                {row.area.name}
              </span>
              <div
                className="dining-cells"
                style={{ gridTemplateColumns: `repeat(${axisBounds(cat).length - 1}, minmax(0, 1fr))` }}
              >
                {row.cells.map((cell) => (
                  <button
                    key={cell.from}
                    type="button"
                    className="dining-cell"
                    style={{ background: fill(cell.tier) }}
                    title={`${cell.from}–${cell.to} 元 · ${TIER_NAME[cell.tier]}`}
                    aria-label={`${row.area.name} ${cell.from} 到 ${cell.to} 元 ${TIER_NAME[cell.tier]}`}
                    onClick={() => setPrice(String(cell.from))}
                  />
                ))}
              </div>
            </div>
          ))}

          {pct !== null && (
            <span
              className="dining-needle"
              style={{ '--p': String(pct) } as CSSProperties}
              aria-hidden="true"
            />
          )}
        </div>

        <div className="dining-legend">
          {(['hard', 'caution', 'normal', 'pricey'] as Tier[]).map((tier) => (
            <span key={tier} className="dining-legend-item">
              <i style={{ background: fill(tier) }} />
              {TIER_NAME[tier]}
            </span>
          ))}
        </div>
      </div>

      <p className="tool-note">
        红线按门店房租、人工、食材成本倒推。深圳{areas.length > 1 ? '分到区' : ''}
        ，其余城市只到市一级；标了「推算」的区是按房租梯度估的，等实测样本替换。
      </p>
    </div>
  )
}