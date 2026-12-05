import { shallowRef } from 'vue'
import { meta } from '../core/workspace'
import { workspace } from '../core/state'
import type { Item } from '../core/types'
import {
  SLOTS,
  cloneQuad,
  defaultSidePoints,
  evaluateMerge,
  serializeQuad,
  validateMeasuredQuad,
  type Quad,
  type SideId,
  type SlotComparison,
  type SlotSource,
} from '../domain/pairGeometry'

/**
 * 协同合角状态分三片存储，避免两个页面高频拖动时互相覆盖：
 * - pair:side:A / pair:side:B：各自页面拥有的实测草稿与提交快照；
 * - pair:session：合角阶段、叠图选点工作轮廓、上次确认四角与定稿结果。
 * 同机多个标签页通过 storage 事件（并以 BroadcastChannel 兜底）同步。
 */

export type SideState = {
  side: SideId
  /** 本侧当前拖动中的四角（草稿，始终为 4 点）。 */
  points: Quad
  updatedAt: string
  submitted: boolean
  submittedAt?: string
  /** 点击“提交”时冻结的四角，合角判定只认这份快照。 */
  submittedPoints?: Quad
}

export type MergeStage = 'waiting' | 'review' | 'merged'

export type MergeEvaluationDto = {
  comparisons: SlotComparison[]
  conflictSlots: string[]
  kind: 'auto' | 'review'
}

export type MergeState = {
  stage: MergeStage
  /** 叠图修正中的合并轮廓；自动合角时为两角中点/一致点。 */
  working?: Quad
  /** 每个角当前采用的摆法来源。 */
  sources?: SlotSource[]
  /** true 表示两边同角一致、系统自动合成。 */
  auto?: boolean
  evaluation?: MergeEvaluationDto
  basedOn?: { aAt: string; bAt: string }
  confirmedAt?: string
}

export type ConfirmedSet = { points: Quad; at: string; label: string }

export type PairSession = {
  version: 1
  /** 定稿前梯形试校沿用的“上次确认四角”；定稿时被新坐标替换。 */
  lastConfirmed: ConfirmedSet
  /** 最近一次定稿的新坐标；存在即表示两页应切换到新坐标试校。 */
  finalized: { points: Quad; at: string } | null
  merge: MergeState
  trialScenario: number
  trialAspect: string
  updatedAt: string
}

export type PairDoc = { sides: Record<SideId, SideState>; session: PairSession }

const SIDE_KEY = (side: SideId) => `${meta.slug}:pair:side:${side}:v1`
const SESSION_KEY = `${meta.slug}:pair:session:v1`
const CHANNEL_NAME = `${meta.slug}:pair-sync`

const nowIso = () => new Date().toISOString()

function defaultSide(side: SideId): SideState {
  return { side, points: defaultSidePoints(side), updatedAt: '', submitted: false }
}

function defaultSession(): PairSession {
  const points = defaultSidePoints('A')
  return {
    version: 1,
    // 与四角标记册样例 P-01「正中桌位」一致，作为首次演练的上次确认四角。
    lastConfirmed: { points: cloneQuad(points), at: '2026-12-05T05:40:00.000Z', label: '上次确认 · 正中桌位 P-01' },
    finalized: null,
    merge: { stage: 'waiting' },
    trialScenario: 0,
    trialAspect: '16:9',
    updatedAt: nowIso(),
  }
}

function readSide(side: SideId): SideState {
  try {
    const raw = localStorage.getItem(SIDE_KEY(side))
    if (!raw) return defaultSide(side)
    const data = JSON.parse(raw) as SideState
    if (data.side !== side || !Array.isArray(data.points) || data.points.length !== 4) return defaultSide(side)
    if (data.points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) return defaultSide(side)
    return { ...defaultSide(side), ...data, points: data.points.map(p => ({ x: p.x, y: p.y })) }
  } catch {
    return defaultSide(side)
  }
}

function readSession(): PairSession {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return defaultSession()
    const data = JSON.parse(raw) as PairSession
    if (data.version !== 1 || !data.lastConfirmed || !Array.isArray(data.lastConfirmed.points) ||
      data.lastConfirmed.points.length !== 4 || !data.merge) return defaultSession()
    return { ...defaultSession(), ...data }
  } catch {
    return defaultSession()
  }
}

function loadDoc(): PairDoc {
  return { sides: { A: readSide('A'), B: readSide('B') }, session: readSession() }
}

const doc = shallowRef<PairDoc>(loadDoc())
const listeners = new Set<() => void>()

let channel: BroadcastChannel | null = null
try {
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL_NAME)
    channel.onmessage = () => hydrateFromStorage()
  }
} catch {
  channel = null
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === SIDE_KEY('A')) {
      const previous = doc.value.sides.A
      const next = readSide('A')
      doc.value = { ...doc.value, sides: { ...doc.value.sides, A: next } }
      if (next.submittedAt !== previous.submittedAt) reconcileAndPublish()
      for (const refresh of listeners) refresh()
    } else if (event.key === SIDE_KEY('B')) {
      const previous = doc.value.sides.B
      const next = readSide('B')
      doc.value = { ...doc.value, sides: { ...doc.value.sides, B: next } }
      if (next.submittedAt !== previous.submittedAt) reconcileAndPublish()
      for (const refresh of listeners) refresh()
    } else if (event.key === SESSION_KEY) {
      doc.value = { ...doc.value, session: readSession() }
      for (const refresh of listeners) refresh()
    }
  })
  // 页面关闭前把尚未落盘的状态写好（当前实现每次改动都立即写盘，这里仅作兜底）。
  window.addEventListener('pagehide', () => {
    try {
      localStorage.setItem(SIDE_KEY('A'), JSON.stringify(doc.value.sides.A))
      localStorage.setItem(SIDE_KEY('B'), JSON.stringify(doc.value.sides.B))
      localStorage.setItem(SESSION_KEY, JSON.stringify(doc.value.session))
    } catch {
      /* 存储不可用时静默 */
    }
  })
}

function hydrateFromStorage() {
  doc.value = { sides: { A: readSide('A'), B: readSide('B') }, session: readSession() }
  for (const refresh of listeners) refresh()
}

function publishSide(side: SideId, next: SideState) {
  try {
    localStorage.setItem(SIDE_KEY(side), JSON.stringify(next))
  } catch {
    /* 配额等错误由界面坐标校验与导出流程兜底 */
  }
  doc.value = { ...doc.value, sides: { ...doc.value.sides, [side]: next } }
  channel?.postMessage({ type: 'side', side })
  for (const refresh of listeners) refresh()
}

function publishSession(session: PairSession) {
  const next = { ...session, updatedAt: nowIso() }
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  doc.value = { ...doc.value, session: next }
  channel?.postMessage({ type: 'session' })
  for (const refresh of listeners) refresh()
}

function dtoOf(evaluation: ReturnType<typeof evaluateMerge>): MergeEvaluationDto {
  return {
    comparisons: evaluation.comparisons.map(row => ({ ...row, a: { ...row.a }, b: { ...row.b } })),
    conflictSlots: evaluation.conflictSlots,
    kind: evaluation.kind,
  }
}

/** 依据两侧最新提交快照重算合角阶段；review 且提交未变时保留人工修正中的工作轮廓。 */
function reconcile(session: PairSession, sides: Record<SideId, SideState>): PairSession {
  const a = sides.A
  const b = sides.B
  if (!a.submitted || !a.submittedPoints || !b.submitted || !b.submittedPoints) {
    return session.merge.stage === 'waiting' ? session : { ...session, merge: { stage: 'waiting' } }
  }
  const evaluation = evaluateMerge(a.submittedPoints, b.submittedPoints)
  const basedOn = { aAt: a.submittedAt ?? '', bAt: b.submittedAt ?? '' }
  const sameBasis = session.merge.basedOn?.aAt === basedOn.aAt && session.merge.basedOn?.bAt === basedOn.bAt

  if (evaluation.kind === 'auto' && evaluation.issue.convex) {
    const merge: MergeState = {
      stage: 'merged',
      auto: true,
      working: evaluation.autoPoints.map(p => ({ ...p })),
      sources: SLOTS.map(() => 'A' as SlotSource),
      evaluation: dtoOf(evaluation),
      basedOn,
      confirmedAt: session.merge.stage === 'merged' && sameBasis ? session.merge.confirmedAt : nowIso(),
    }
    return { ...session, merge }
  }

  if (evaluation.kind === 'auto' && !evaluation.issue.convex) {
    // 理论上提交前已校验凸性；兜底进入叠图修正，而不是合出交叉轮廓。
    const merge: MergeState = {
      stage: 'review',
      auto: false,
      working: cloneQuad(a.submittedPoints),
      sources: SLOTS.map(() => 'A' as SlotSource),
      evaluation: dtoOf(evaluation),
      basedOn,
    }
    return { ...session, merge }
  }

  if (session.merge.stage === 'review' && sameBasis && session.merge.working?.length === 4) {
    return { ...session, merge: { ...session.merge, evaluation: dtoOf(evaluation) } }
  }

  // 出现“同一角两种摆法”：把两份轮廓叠起来，工作轮廓默认取已校验为凸的甲轮廓。
  const merge: MergeState = {
    stage: 'review',
    auto: false,
    working: cloneQuad(a.submittedPoints),
    sources: SLOTS.map(() => 'A' as SlotSource),
    evaluation: dtoOf(evaluation),
    basedOn,
  }
  return { ...session, merge }
}

function reconcileAndPublish() {
  const nextSession = reconcile(doc.value.session, doc.value.sides)
  if (JSON.stringify(nextSession.merge) !== JSON.stringify(doc.value.session.merge)) {
    publishSession(nextSession)
  }
}

/** 把定稿新坐标镜像为四角标记册中的一条固定记录，让既有梯形试校/记录页共用。 */
function mirrorToRecords(points: Quad, aspect: string) {
  const item: Item = {
    id: 'PAIR-FINAL',
    name: '双人合角定稿',
    group: '协同合角',
    values: { corners: serializeQuad(points), aspect },
    note: `两名架机员同底图合角定稿 · ${new Date().toLocaleString('zh-CN')}`,
  }
  try {
    workspace.upsert(item)
  } catch {
    /* 身份或存储异常不阻断协同定稿 */
  }
}

export type PairActions = {
  subscribe: (refresh: () => void) => () => void
  /** 页面挂载时确保本侧初始摆位已落盘，重开即可恢复。 */
  ensureSide: (side: SideId) => void
  updateDraftPoint: (side: SideId, index: number, point: { x: number; y: number }) => void
  setDraftCoordinate: (side: SideId, index: number, axis: 'x' | 'y', value: number) => void
  resetSide: (side: SideId) => void
  submitSide: (side: SideId) => string
  withdrawSide: (side: SideId) => void
  chooseCandidate: (slot: string, side: SideId) => void
  updateMergedPoint: (slot: string, point: { x: number; y: number }) => void
  setMergedCoordinate: (slot: string, axis: 'x' | 'y', value: number) => void
  backToReview: () => void
  confirmMerge: () => string
  finalize: () => string
  newRound: () => void
  setTrialScenario: (index: number) => void
  setTrialAspect: (aspect: string) => void
}

export const pairActions: PairActions = {
  subscribe(refresh) {
    listeners.add(refresh)
    return () => { listeners.delete(refresh) }
  },

  ensureSide(side) {
    if (!localStorage.getItem(SIDE_KEY(side))) {
      publishSide(side, { ...defaultSide(side), updatedAt: nowIso() })
    }
  },

  updateDraftPoint(side, index, point) {
    const current = doc.value.sides[side]
    const points = current.points.map((p, i) => i === index ? { x: point.x, y: point.y } : p)
    publishSide(side, { ...current, points, updatedAt: nowIso() })
  },

  setDraftCoordinate(side, index, axis, value) {
    if (!Number.isFinite(value)) return
    const current = doc.value.sides[side]
    const points = current.points.map((p, i) => i === index ? { ...p, [axis]: value } : p)
    publishSide(side, { ...current, points, updatedAt: nowIso() })
  },

  resetSide(side) {
    publishSide(side, { ...defaultSide(side), updatedAt: nowIso() })
  },

  submitSide(side) {
    const current = doc.value.sides[side]
    const error = validateMeasuredQuad(current.points)
    if (error) return error
    const submitted: SideState = {
      ...current,
      points: cloneQuad(current.points),
      submitted: true,
      submittedAt: nowIso(),
      submittedPoints: cloneQuad(current.points),
    }
    publishSide(side, submitted)
    // 新的提交使此前定稿失效；试校坐标回落到上次确认集合。
    if (doc.value.session.finalized) {
      publishSession({ ...doc.value.session, finalized: null })
    }
    reconcileAndPublish()
    return ''
  },

  withdrawSide(side) {
    const current = doc.value.sides[side]
    publishSide(side, { ...current, submitted: false, submittedAt: undefined, submittedPoints: undefined })
    if (doc.value.session.finalized) {
      publishSession({ ...doc.value.session, finalized: null })
    }
    reconcileAndPublish()
  },

  chooseCandidate(slot, side) {
    const session = doc.value.session
    if (session.merge.stage !== 'review' || !session.merge.working) return
    const index = SLOTS.findIndex(item => item.key === slot)
    if (index < 0) return
    const candidate = doc.value.sides[side].submittedPoints?.[index]
    if (!candidate) return
    const working = session.merge.working.map((p, i) => i === index ? { ...candidate } : p)
    const sources = [...(session.merge.sources ?? SLOTS.map(() => 'A' as SlotSource))]
    sources[index] = side
    publishSession({ ...session, merge: { ...session.merge, working, sources } })
  },

  updateMergedPoint(slot, point) {
    const session = doc.value.session
    if (!session.merge.working) return
    const index = SLOTS.findIndex(item => item.key === slot)
    if (index < 0) return
    const working = session.merge.working.map((p, i) => i === index ? { x: point.x, y: point.y } : p)
    const sources = [...(session.merge.sources ?? SLOTS.map(() => 'custom' as SlotSource))]
    sources[index] = 'custom'
    publishSession({ ...session, merge: { ...session.merge, working, sources } })
  },

  setMergedCoordinate(slot, axis, value) {
    if (!Number.isFinite(value)) return
    const session = doc.value.session
    if (!session.merge.working) return
    const index = SLOTS.findIndex(item => item.key === slot)
    if (index < 0) return
    const working = session.merge.working.map((p, i) => i === index ? { ...p, [axis]: value } : p)
    const sources = [...(session.merge.sources ?? SLOTS.map(() => 'custom' as SlotSource))]
    sources[index] = 'custom'
    publishSession({ ...session, merge: { ...session.merge, working, sources } })
  },

  backToReview() {
    const session = doc.value.session
    if (session.merge.stage !== 'merged' || !session.merge.working) return
    publishSession({ ...session, merge: { ...session.merge, stage: 'review' } })
  },

  confirmMerge() {
    const session = doc.value.session
    const working = session.merge.working
    if (session.merge.stage !== 'review' || !working || working.length !== 4) return '请先在叠图上选点修正出完整四角。'
    const error = validateMeasuredQuad(working)
    if (error) return `当前合并轮廓不能合成凸四边形：${error}`
    publishSession({
      ...session,
      merge: { ...session.merge, stage: 'merged', confirmedAt: nowIso() },
    })
    return ''
  },

  finalize() {
    const session = doc.value.session
    const working = session.merge.working
    if (session.merge.stage !== 'merged' || !working || working.length !== 4) return '请先完成合角确认。'
    const error = validateMeasuredQuad(working)
    if (error) return error
    const at = nowIso()
    const points = cloneQuad(working)
    const nextSession: PairSession = {
      ...session,
      lastConfirmed: { points, at, label: '本次定稿 · 甲+乙合角新坐标' },
      finalized: { points, at },
    }
    publishSession(nextSession)
    mirrorToRecords(points, session.trialAspect)
    return ''
  },

  newRound() {
    const sides: Record<SideId, SideState> = {
      A: { ...doc.value.sides.A, submitted: false, submittedAt: undefined, submittedPoints: undefined },
      B: { ...doc.value.sides.B, submitted: false, submittedAt: undefined, submittedPoints: undefined },
    }
    publishSide('A', sides.A)
    publishSide('B', sides.B)
    publishSession({ ...doc.value.session, merge: { stage: 'waiting' }, finalized: null })
  },

  setTrialScenario(index) {
    publishSession({ ...doc.value.session, trialScenario: index })
  },

  setTrialAspect(aspect) {
    publishSession({ ...doc.value.session, trialAspect: aspect })
  },
}

export function usePairDoc() {
  return doc
}
