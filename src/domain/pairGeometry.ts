// 双人协同合角的纯几何与合并判定。
// 坐标沿用墙面坐标边：原点在底图左上角，x 向右、y 向下，单位 cm。
// 四角固定按 左上(TL)、右上(TR)、右下(BR)、左下(BL) 同序排列。

export type XY = { x: number; y: number }
export type Quad = XY[]

export const SLOTS = [
  { key: 'TL', label: '左上', tag: 'TL' },
  { key: 'TR', label: '右上', tag: 'TR' },
  { key: 'BR', label: '右下', tag: 'BR' },
  { key: 'BL', label: '左下', tag: 'BL' },
] as const

export type SlotKey = (typeof SLOTS)[number]['key']
export type SideId = 'A' | 'B'
export type SlotSource = SideId | 'custom'

export const MAP_WIDTH = 220
export const MAP_HEIGHT = 132
/** 同一角两次摆法视为重合的容差（cm）。 */
export const SAME_PLACEMENT_EPS = 2
/** 凸四边形判定容差（叉积，cm²）。 */
export const CONVEX_EPS = 1e-6

export const SIDE_LABEL: Record<SideId, string> = { A: '架机员甲', B: '架机员乙' }
export const SIDE_COLOR: Record<SideId, string> = { A: '#4f5bd5', B: '#c2701d' }

export function point(x: number, y: number): XY {
  return { x, y }
}

export function cloneQuad(quad: Quad): Quad {
  return quad.map(p => ({ x: p.x, y: p.y }))
}

export function distance(a: XY, b: XY): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function midpoint(a: XY, b: XY): XY {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function clampToMap(p: XY): XY {
  return {
    x: Math.min(MAP_WIDTH, Math.max(0, p.x)),
    y: Math.min(MAP_HEIGHT, Math.max(0, p.y)),
  }
}

/** 与 homography.corners 相同的有序叉积约定：TL→TR→BR→BL 时为正。 */
export function turnCross(a: XY, b: XY, c: XY): number {
  return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
}

export function crossValues(quad: Quad): number[] {
  return SLOTS.map((_, index) =>
    turnCross(quad[index], quad[(index + 1) % 4], quad[(index + 2) % 4]),
  )
}

export function isConvexQuad(quad: Quad, eps = CONVEX_EPS): boolean {
  if (quad.length !== 4 || quad.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return false
  return crossValues(quad).every(value => value > eps)
}

function orientation(a: XY, b: XY, c: XY): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

function onSegment(a: XY, b: XY, p: XY): boolean {
  return Math.abs(orientation(a, b, p)) <= 1e-9 &&
    Math.min(a.x, b.x) - 1e-9 <= p.x && p.x <= Math.max(a.x, b.x) + 1e-9 &&
    Math.min(a.y, b.y) - 1e-9 <= p.y && p.y <= Math.max(a.y, b.y) + 1e-9
}

/** 两条线段是否（含端点/共线）相交。 */
export function segmentsIntersect(a: XY, b: XY, c: XY, d: XY): boolean {
  const o1 = orientation(a, b, c)
  const o2 = orientation(a, b, d)
  const o3 = orientation(c, d, a)
  const o4 = orientation(c, d, b)
  if (Math.sign(o1) !== Math.sign(o2) && Math.sign(o3) !== Math.sign(o4) &&
    Math.abs(o1) > 1e-9 && Math.abs(o2) > 1e-9 && Math.abs(o3) > 1e-9 && Math.abs(o4) > 1e-9) {
    return true
  }
  return (Math.abs(o1) <= 1e-9 && onSegment(a, b, c)) ||
    (Math.abs(o2) <= 1e-9 && onSegment(a, b, d)) ||
    (Math.abs(o3) <= 1e-9 && onSegment(c, d, a)) ||
    (Math.abs(o4) <= 1e-9 && onSegment(c, d, b))
}

export type QuadIssue = { convex: boolean; crossing: boolean; crosses: number[] }

/**
 * 检查按 TL、TR、BR、BL 同序给出的四角：
 * - convex：四个连续转向同号且为正（凸四边形）；
 * - crossing：两组对边是否真正交叉（墙线交叉/蝴蝶结）。
 */
export function quadIssue(quad: Quad): QuadIssue {
  const crosses = crossValues(quad)
  const convex = crosses.every(value => value > CONVEX_EPS)
  // 循环边为 0-1（上边）、1-2（右边）、2-3（下边）、3-0（左边）；
  // 对边分别是 (0-1, 2-3) 与 (1-2, 3-0)，交叉即墙线相交/蝴蝶结。
  const crossing =
    segmentsIntersect(quad[0], quad[1], quad[2], quad[3]) ||
    segmentsIntersect(quad[1], quad[2], quad[3], quad[0])
  return { convex, crosses, crossing: crossing || !convex }
}

export type SlotComparison = {
  slot: SlotKey
  label: string
  a: XY
  b: XY
  distance: number
  same: boolean
}

export type MergeEvaluation = {
  comparisons: SlotComparison[]
  conflictSlots: SlotKey[]
  /** 无分歧时每角取两次摆法的中点；有分歧时默认沿用甲轮廓。 */
  autoPoints: Quad
  kind: 'auto' | 'review'
  issue: QuadIssue
}

/** 比较两侧提交的同序四角，决定自动合角还是叠图选点。 */
export function evaluateMerge(a: Quad, b: Quad): MergeEvaluation {
  const comparisons: SlotComparison[] = SLOTS.map((slot, index) => {
    const pa = a[index]
    const pb = b[index]
    const gap = distance(pa, pb)
    return { slot: slot.key, label: slot.label, a: { ...pa }, b: { ...pb }, distance: gap, same: gap <= SAME_PLACEMENT_EPS }
  })
  const conflictSlots = comparisons.filter(row => !row.same).map(row => row.slot)
  const autoPoints: Quad = comparisons.map(row => row.same ? midpoint(row.a, row.b) : { ...row.a })
  const issue = quadIssue(autoPoints)
  return {
    comparisons,
    conflictSlots,
    autoPoints,
    kind: conflictSlots.length === 0 ? 'auto' : 'review',
    issue,
  }
}

/** 校验本侧实测四角是否可以提交：坐标有限、落在底图内、顺序围成凸四边形。 */
export function validateMeasuredQuad(quad: Quad): string {
  if (quad.length !== 4) return '四角不完整，请拖动或填写全部四个角。'
  for (const p of quad) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return '存在无效坐标，请检查四个角的 x、y 数值。'
    if (p.x < -0.01 || p.x > MAP_WIDTH + 0.01 || p.y < -0.01 || p.y > MAP_HEIGHT + 0.01) {
      return `坐标须在底图范围内（x 0–${MAP_WIDTH} cm，y 0–${MAP_HEIGHT} cm）。`
    }
  }
  if (!isConvexQuad(quad)) return '四角须按左上、右上、右下、左下顺序围成凸四边形，当前轮廓交叉或顺序颠倒。'
  return ''
}

export function serializeQuad(quad: Quad): string {
  const round = (value: number) => {
    const fixed = Math.round(value * 100) / 100
    return Number.isInteger(fixed) ? String(fixed) : String(fixed)
  }
  return quad.map(p => `${round(p.x)},${round(p.y)}`).join(';')
}

/** 解析 “x,y;x,y;…” 形式的四角文本，失败返回 null。 */
export function parseQuadText(raw: string): Quad | null {
  const tokens = raw.trim().split(/[;；]/)
  if (tokens.length !== 4) return null
  const quad: Quad = []
  for (const token of tokens) {
    const pair = token.trim().split(/[,，]/)
    if (pair.length !== 2) return null
    const x = Number(pair[0])
    const y = Number(pair[1])
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    quad.push({ x, y })
  }
  return quad
}

/** 每侧初次打开时的初始摆位（均为凸四边形，且略有差异，方便直接拖动）。 */
export function defaultSidePoints(side: SideId): Quad {
  if (side === 'A') {
    // 与样例记录 P-01「正中桌位」一致，即默认的“上次确认四角”。
    return [
      { x: 18, y: 19 },
      { x: 201, y: 18 },
      { x: 200, y: 121 },
      { x: 18, y: 119 },
    ]
  }
  return [
    { x: 25, y: 26 },
    { x: 196, y: 21 },
    { x: 198, y: 115 },
    { x: 23, y: 112 },
  ]
}

export function formatClock(value?: string): string {
  if (!value) return '—'
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value))
}
