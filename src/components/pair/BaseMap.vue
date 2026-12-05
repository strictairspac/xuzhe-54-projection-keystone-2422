<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  SIDE_COLOR,
  SIDE_LABEL,
  SLOTS,
  clampToMap,
  quadIssue,
  type SideId,
  type SlotKey,
  type XY,
} from '../../domain/pairGeometry'
import { pairActions, usePairDoc } from '../../pair/pairStore'

const props = defineProps<{ activeSide: SideId }>()

const doc = usePairDoc()
const svgRef = ref<SVGSVGElement>()

const gridX = Array.from({ length: MAP_WIDTH / 10 + 1 }, (_, i) => i * 10)
const gridY = Array.from({ length: MAP_HEIGHT / 10 + 1 }, (_, i) => i * 10)
const tickX = Array.from({ length: MAP_WIDTH / 20 + 1 }, (_, i) => i * 20)
const tickY = Array.from({ length: MAP_HEIGHT / 20 + 1 }, (_, i) => i * 20)
const candidateSides: SideId[] = ['A', 'B']

const sides = computed(() => doc.value.sides)
const merge = computed(() => doc.value.session.merge)
const inReview = computed(() => merge.value.stage === 'review' && !!merge.value.working)
const mergedQuad = computed(() => merge.value.working ?? null)
const mergedIssue = computed(() => (mergedQuad.value ? quadIssue(mergedQuad.value) : null))
const mergedTone = computed(() => (mergedIssue.value && !mergedIssue.value.convex ? 'warn' : 'good'))

const slotIndex = (key: SlotKey) => SLOTS.findIndex(slot => slot.key === key)

function pointsOf(quad: XY[] | undefined): string {
  return quad ? quad.map(p => `${p.x},${p.y}`).join(' ') : ''
}

function outlineFor(side: SideId): XY[] {
  const state = sides.value[side]
  // 叠图/合并阶段展示提交快照（被比较的两份轮廓）；测量阶段展示实时草稿。
  if (merge.value.stage !== 'waiting' && state.submittedPoints) return state.submittedPoints
  return state.points
}

function draftPoint(slot: SlotKey): XY {
  return sides.value[props.activeSide].points[slotIndex(slot)]
}

function candidatePoint(slot: SlotKey, side: SideId): XY | undefined {
  return sides.value[side].submittedPoints?.[slotIndex(slot)]
}

function sourceOf(slot: SlotKey): string {
  return merge.value.sources?.[slotIndex(slot)] ?? 'A'
}

type DragTarget = { kind: 'side'; side: SideId; slot: SlotKey } | { kind: 'merged'; slot: SlotKey }
const dragTarget = ref<DragTarget | null>(null)

function eventToMap(event: PointerEvent): XY {
  const svg = svgRef.value
  if (!svg) return { x: 0, y: 0 }
  const ctm = svg.getScreenCTM()
  if (!ctm) return { x: 0, y: 0 }
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse())
  return clampToMap({ x: Math.round(point.x), y: Math.round(point.y) })
}

function applyTarget(target: DragTarget, point: XY) {
  const index = slotIndex(target.slot)
  if (target.kind === 'side') pairActions.updateDraftPoint(target.side, index, point)
  else pairActions.updateMergedPoint(target.slot, point)
}

function currentPoint(target: DragTarget): XY | null {
  if (target.kind === 'side') return doc.value.sides[target.side].points[slotIndex(target.slot)] ?? null
  return merge.value.working?.[slotIndex(target.slot)] ?? null
}

function onPointerMove(event: PointerEvent) {
  const target = dragTarget.value
  if (!target) return
  event.preventDefault()
  applyTarget(target, eventToMap(event))
}

function endDrag() {
  dragTarget.value = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
}

function startDrag(event: PointerEvent, target: DragTarget) {
  event.preventDefault()
  event.stopPropagation()
  dragTarget.value = target
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}

function onKeyNudge(event: KeyboardEvent, target: DragTarget) {
  const step = event.shiftKey ? 5 : 1
  const deltas: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }
  const delta = deltas[event.key]
  if (!delta) return
  event.preventDefault()
  const current = currentPoint(target)
  if (!current) return
  applyTarget(target, clampToMap({ x: current.x + delta[0], y: current.y + delta[1] }))
}

function pickCandidate(slot: SlotKey, side: SideId) {
  pairActions.chooseCandidate(slot, side)
}
</script>

<template>
  <svg
    ref="svgRef"
    class="base-map"
    data-testid="base-map"
    viewBox="-18 -20 256 176"
    role="img"
    aria-label="同一份白墙坐标底图：220 乘 132 厘米，原点在左上角"
  >
    <title>白墙坐标底图（220 × 132 cm）</title>
    <rect x="-18" y="-20" width="256" height="176" fill="var(--panel)" />

    <!-- 坐标网格 -->
    <g class="map-grid" aria-hidden="true">
      <line v-for="x in gridX" :key="'gx' + x" :x1="x" y1="0" :x2="x" :y2="MAP_HEIGHT"
        :class="{ major: x % 20 === 0 }" />
      <line v-for="y in gridY" :key="'gy' + y" x1="0" :y1="y" :x2="MAP_WIDTH" :y2="y"
        :class="{ major: y % 20 === 0 }" />
    </g>

    <!-- 底图上的现场参照物（两名架机员看到同一份） -->
    <g class="map-landmarks" aria-hidden="true">
      <g data-testid="base-landmark" class="landmark-window">
        <rect x="2" y="40" width="10" height="34" rx="1.5" />
        <line x1="7" y1="40" x2="7" y2="74" />
        <text x="7" y="57" transform="rotate(-90 7 57)" text-anchor="middle">靠窗架</text>
      </g>
      <g data-testid="base-landmark" class="landmark-table">
        <rect x="96" y="94" width="28" height="17" rx="2" />
        <text x="110" y="103.5" text-anchor="middle">正中桌</text>
      </g>
      <g data-testid="base-landmark" class="landmark-chairs">
        <circle v-for="cx in [78, 100, 122, 144]" :key="'chair' + cx" :cx="cx" cy="124" r="2.6" />
        <text x="111" y="131.5" text-anchor="middle">排椅</text>
      </g>
    </g>

    <!-- 白墙坐标边 -->
    <rect class="map-board" x="0" y="0" :width="MAP_WIDTH" :height="MAP_HEIGHT" />

    <!-- 坐标刻度 -->
    <g class="map-ticks" aria-hidden="true">
      <text v-for="x in tickX" :key="'tx' + x" :x="x" y="146" text-anchor="middle">{{ x }}</text>
      <text v-for="y in tickY" :key="'ty' + y" x="-6" :y="y + 2" text-anchor="end">{{ y }}</text>
      <text x="0" y="-7" text-anchor="start" class="map-origin-label">墙坐标(cm) · 左上原点</text>
    </g>

    <!-- 两侧轮廓：测量阶段显示实时草稿，叠图阶段显示提交快照 -->
    <polyline
      class="side-outline"
      :class="{ active: activeSide === 'A', submitted: sides.A.submitted }"
      :stroke="SIDE_COLOR.A"
      :points="pointsOf(outlineFor('A'))"
      data-testid="outline-A"
    />
    <polyline
      class="side-outline"
      :class="{ active: activeSide === 'B', submitted: sides.B.submitted }"
      :stroke="SIDE_COLOR.B"
      :points="pointsOf(outlineFor('B'))"
      data-testid="outline-B"
    />

    <!-- 叠图选点：每个角的两种摆法候选 -->
    <g v-if="inReview && merge.evaluation">
      <template v-for="slot in SLOTS" :key="'cand-' + slot.key">
        <g
          v-for="side in candidateSides"
          :key="'cand-' + slot.key + '-' + side"
          class="candidate"
          :data-testid="'candidate-' + slot.key + '-' + side"
          role="button"
          :aria-label="slot.label + '角采用' + SIDE_LABEL[side] + '摆法'"
          @click="pickCandidate(slot.key, side)"
        >
          <title>{{ slot.label }}角 · {{ SIDE_LABEL[side] }}摆法（{{ candidatePoint(slot.key, side)?.x }},{{ candidatePoint(slot.key, side)?.y }}）</title>
          <circle
            :cx="candidatePoint(slot.key, side)?.x"
            :cy="candidatePoint(slot.key, side)?.y"
            r="6.5"
            :fill="sourceOf(slot.key) === side ? SIDE_COLOR[side] : 'var(--panel)'"
            :stroke="SIDE_COLOR[side]"
            stroke-width="2"
          />
          <text
            :x="(candidatePoint(slot.key, side)?.x ?? 0) + 7"
            :y="(candidatePoint(slot.key, side)?.y ?? 0) - 7"
            class="candidate-tag"
            :fill="SIDE_COLOR[side]"
          >{{ side === 'A' ? '甲' : '乙' }}</text>
        </g>
      </template>
    </g>

    <!-- 合并轮廓（review 可拖；merged 为结果展示） -->
    <polyline
      v-if="mergedQuad"
      class="merged-outline"
      :data-tone="mergedTone"
      :points="pointsOf(mergedQuad)"
      data-testid="merged-outline"
    />

    <!-- 测量阶段：本侧可拖动四角 -->
    <g v-if="merge.stage === 'waiting'">
      <template v-for="slot in SLOTS" :key="'handle-' + slot.key">
        <circle
          class="draft-handle"
          :data-testid="'handle-' + activeSide + '-' + slot.key"
          :cx="draftPoint(slot.key).x"
          :cy="draftPoint(slot.key).y"
          r="7"
          :fill="SIDE_COLOR[activeSide]"
          stroke="var(--panel)"
          stroke-width="2.5"
          tabindex="0"
          role="slider"
          :aria-label="SIDE_LABEL[activeSide] + slot.label + '角拖动点，方向键微调'"
          @pointerdown="startDrag($event, { kind: 'side', side: activeSide, slot: slot.key })"
          @keydown="onKeyNudge($event, { kind: 'side', side: activeSide, slot: slot.key })"
        />
        <text class="slot-tag" :x="draftPoint(slot.key).x + 8" :y="draftPoint(slot.key).y - 8">{{ slot.label }}</text>
      </template>
    </g>

    <!-- 叠图修正阶段：合并角可拖动，方向键微调 -->
    <g v-if="inReview && mergedQuad">
      <template v-for="slot in SLOTS" :key="'merged-handle-' + slot.key">
        <circle
          class="merged-handle"
          :data-testid="'merged-handle-' + slot.key"
          :cx="mergedQuad[slotIndex(slot.key)].x"
          :cy="mergedQuad[slotIndex(slot.key)].y"
          r="7"
          :fill="mergedTone === 'good' ? 'var(--good)' : 'var(--warn)'"
          stroke="var(--inverse)"
          stroke-width="2"
          tabindex="0"
          role="slider"
          :aria-label="slot.label + '合并角修正点，方向键微调'"
          @pointerdown="startDrag($event, { kind: 'merged', slot: slot.key })"
          @keydown="onKeyNudge($event, { kind: 'merged', slot: slot.key })"
        />
        <text
          class="slot-tag merged"
          :x="mergedQuad[slotIndex(slot.key)].x + 8"
          :y="mergedQuad[slotIndex(slot.key)].y - 8"
        >{{ slot.label }}</text>
      </template>
    </g>

    <!-- 合并完成后的固定角点 -->
    <g v-if="merge.stage === 'merged' && mergedQuad">
      <circle
        v-for="(p, index) in mergedQuad"
        :key="'merged-dot-' + index"
        class="merged-dot"
        :data-testid="'merged-dot-' + SLOTS[index].key"
        :cx="p.x"
        :cy="p.y"
        r="4.5"
        :fill="mergedTone === 'good' ? 'var(--good)' : 'var(--warn)'"
      />
    </g>
  </svg>
</template>

<style scoped>
.base-map { display: block; width: 100%; height: auto; touch-action: none; user-select: none; background: var(--panel); border: 1px solid var(--line); }
.map-grid line { stroke: var(--line); stroke-width: 0.6; vector-effect: non-scaling-stroke; opacity: .55; }
.map-grid line.major { stroke-width: 1; opacity: .9; }
.map-board { fill: none; stroke: var(--muted); stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.map-ticks text { fill: var(--muted); font: 600 5.6px var(--code); }
.map-origin-label { fill: var(--accent); font: 600 6.2px var(--heading); }
.map-landmarks rect { fill: color-mix(in oklch, var(--accent-soft), var(--panel) 55%); stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; }
.map-landmarks line { stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; }
.map-landmarks circle { fill: none; stroke: var(--muted); stroke-width: 1; vector-effect: non-scaling-stroke; }
.map-landmarks text { fill: var(--muted); font: 600 5.4px var(--heading); }
.side-outline { fill: none; stroke-width: 2; stroke-dasharray: 7 5; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; opacity: .55; }
.side-outline.active { stroke-width: 2.6; opacity: .95; }
.side-outline.submitted { stroke-dasharray: none; }
.merged-outline { fill: color-mix(in oklch, var(--good) 12%, transparent); stroke: var(--good); stroke-width: 3.2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.merged-outline[data-tone=warn] { stroke: var(--warn); fill: color-mix(in oklch, var(--warn) 12%, transparent); }
.draft-handle { cursor: grab; outline: none; }
.draft-handle:active { cursor: grabbing; }
.draft-handle:focus-visible { stroke: var(--fg); stroke-width: 3; }
.merged-handle { cursor: grab; outline: none; }
.merged-handle:active { cursor: grabbing; }
.merged-handle:focus-visible { stroke: var(--fg); stroke-width: 3; }
.candidate { cursor: pointer; }
.candidate circle { transition: r .12s ease; }
.candidate:hover circle { r: 8; }
.candidate-tag, .slot-tag { font: 600 6.4px var(--heading); pointer-events: none; paint-order: stroke; stroke: var(--panel); stroke-width: 2.4; }
.slot-tag { fill: var(--fg); }
.slot-tag.merged { fill: var(--good); }
.merged-dot { pointer-events: none; }
</style>
