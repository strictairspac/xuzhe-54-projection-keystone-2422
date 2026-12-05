<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  SAME_PLACEMENT_EPS,
  SIDE_COLOR,
  SIDE_LABEL,
  SLOTS,
  formatClock,
  quadIssue,
  serializeQuad,
  type SideId,
} from '../../domain/pairGeometry'
import { pairActions, usePairDoc } from '../../pair/pairStore'
import CoordNumber from './CoordNumber.vue'

const doc = usePairDoc()
const error = ref('')

const session = computed(() => doc.value.session)
const sides = computed(() => doc.value.sides)
const merge = computed(() => session.value.merge)
const bothSubmitted = computed(() => sides.value.A.submitted && sides.value.B.submitted)
const working = computed(() => merge.value.working ?? null)
const issue = computed(() => (working.value ? quadIssue(working.value) : null))
const workingValid = computed(() => !!issue.value?.convex)

const phase = computed<{ key: string; text: string; tone: 'good' | 'warn' | 'neutral' }>(() => {
  if (session.value.finalized) {
    return { key: 'finalized', text: '已定稿：两个页面已使用同一组新坐标试校', tone: 'good' }
  }
  if (!bothSubmitted.value) {
    const done = [sides.value.A.submitted, sides.value.B.submitted].filter(Boolean).length
    return {
      key: 'waiting',
      text: done === 0 ? '等待甲、乙两边提交四角' : `已收到 ${done} 侧提交，等待另一侧提交`,
      tone: 'neutral',
    }
  }
  if (merge.value.stage === 'review') {
    if (issue.value && !issue.value.convex) {
      return { key: 'crossing', text: '合起来墙边会交叉，请在叠图上选点修正', tone: 'warn' }
    }
    return { key: 'review', text: '同一角有两种摆法：两份轮廓已叠加，请选点修正', tone: 'warn' }
  }
  if (merge.value.stage === 'merged') {
    return {
      key: 'merged',
      text: merge.value.auto ? '两边提交一致，能围成凸四边形，已合在一起' : '选点修正完成，已合成凸四边形',
      tone: 'good',
    }
  }
  return { key: 'waiting', text: '等待合角', tone: 'neutral' }
})

const rows = computed(() => SLOTS.map((slot, index) => {
  const a = sides.value.A.submittedPoints?.[index] ?? sides.value.A.points[index]
  const b = sides.value.B.submittedPoints?.[index] ?? sides.value.B.points[index]
  const distance = Math.hypot(a.x - b.x, a.y - b.y)
  return { slot, a, b, distance, same: distance <= SAME_PLACEMENT_EPS }
}))

const reviewRows = computed(() => SLOTS.map((slot, index) => ({
  slot,
  index,
  point: working.value?.[index] ?? null,
  source: (merge.value.sources?.[index] ?? 'A') as SideId | 'custom',
})))

const mergedText = computed(() => (working.value ? serializeQuad(working.value) : ''))

function setMergedCoordinate(index: number, axis: 'x' | 'y', value: number) {
  error.value = ''
  pairActions.setMergedCoordinate(SLOTS[index].key, axis, value)
}

function choose(slotKey: string, side: SideId) {
  error.value = ''
  pairActions.chooseCandidate(slotKey, side)
}

function confirmMerge() {
  error.value = pairActions.confirmMerge()
}

function finalize() {
  error.value = pairActions.finalize()
}

function backToReview() {
  error.value = ''
  pairActions.backToReview()
}

function newRound() {
  error.value = ''
  pairActions.newRound()
}
</script>

<template>
  <section class="panel merge-card" data-testid="merge-card">
    <div class="merge-head">
      <h2>合角判定</h2>
      <StatusPill :tone="phase.tone" data-testid="merge-phase">{{ phase.text }}</StatusPill>
    </div>

    <div class="submit-strip">
      <span :data-testid="'submit-state-A'" :class="{ ready: sides.A.submitted }">
        <i :style="{ background: SIDE_COLOR.A }" />甲{{ sides.A.submitted ? '已提交 · ' + formatClock(sides.A.submittedAt) : '待提交' }}
      </span>
      <span :data-testid="'submit-state-B'" :class="{ ready: sides.B.submitted }">
        <i :style="{ background: SIDE_COLOR.B }" />乙{{ sides.B.submitted ? '已提交 · ' + formatClock(sides.B.submittedAt) : '待提交' }}
      </span>
    </div>

    <table class="merge-table" data-testid="merge-table">
      <thead><tr><th>角位</th><th>甲坐标</th><th>乙坐标</th><th>判定</th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.slot.key" :data-testid="'merge-row-' + row.slot.key">
          <th scope="row">{{ row.slot.label }}<small>{{ row.slot.tag }}</small></th>
          <td class="mono">{{ row.a.x }},{{ row.a.y }}</td>
          <td class="mono">{{ row.b.x }},{{ row.b.y }}</td>
          <td>
            <StatusPill v-if="bothSubmitted && !row.same" tone="warn" :data-testid="'slot-conflict-' + row.slot.key">两种摆法</StatusPill>
            <StatusPill v-else-if="bothSubmitted" tone="good" :data-testid="'slot-same-' + row.slot.key">一致</StatusPill>
            <span v-else class="muted">—</span>
          </td>
        </tr>
      </tbody>
    </table>

    <!-- 叠图选点修正 -->
    <div v-if="merge.stage === 'review'" class="review-box" data-testid="review-box">
      <p class="review-title">叠图修正：为每个角选择甲/乙摆法，或直接拖动合并角、填写坐标。</p>
      <p v-if="!workingValid" class="merge-warning" role="alert" data-testid="merge-warning">
        当前合并轮廓{{ issue?.crossing ? '墙边交叉' : '不满足凸四边形' }}，请切换候选点或把交叉角拖回正确位置。
      </p>
      <div v-for="row in reviewRows" :key="'review-' + row.slot.key" class="review-row">
        <div class="review-row-head">
          <strong>{{ row.slot.label }} <small>{{ row.slot.tag }}</small></strong>
          <div class="source-toggle" role="group" :aria-label="row.slot.label + '摆法选择'">
            <button type="button" class="source-choice" :class="{ active: row.source === 'A' }"
              :data-testid="'choose-' + row.slot.key + '-A'" @click="choose(row.slot.key, 'A')">取甲</button>
            <button type="button" class="source-choice" :class="{ active: row.source === 'B' }"
              :data-testid="'choose-' + row.slot.key + '-B'" @click="choose(row.slot.key, 'B')">取乙</button>
          </div>
        </div>
        <div class="review-coords">
          <label class="coord-cell">x
            <CoordNumber :value="row.point?.x ?? 0" :testid="'merged-coord-' + row.slot.key + '-x'"
              :aria-label="row.slot.label + '合并 x 坐标'" @update="value => setMergedCoordinate(row.index, 'x', value)" />
          </label>
          <label class="coord-cell">y
            <CoordNumber :value="row.point?.y ?? 0" :testid="'merged-coord-' + row.slot.key + '-y'"
              :aria-label="row.slot.label + '合并 y 坐标'" @update="value => setMergedCoordinate(row.index, 'y', value)" />
          </label>
        </div>
      </div>
      <p class="merged-coords-line">合并四角：<code data-testid="merged-coords">{{ mergedText }}</code></p>
      <div class="actions action-row">
        <AppButton primary data-testid="confirm-merge" :disabled="!workingValid" @click="confirmMerge">确认合并为凸四边形</AppButton>
      </div>
    </div>

    <!-- 合并完成 / 定稿 -->
    <div v-if="merge.stage === 'merged'" class="merged-box" data-testid="merged-box">
      <p class="merged-coords-line">合并四角：<code data-testid="merged-coords-ready">{{ mergedText }}</code></p>
      <div class="actions action-row">
        <AppButton v-if="!session.finalized" primary data-testid="finalize" @click="finalize">定稿 · 同步两页梯形试校</AppButton>
        <AppButton v-if="!session.finalized" data-testid="back-to-review" @click="backToReview">返回选点修正</AppButton>
        <AppButton v-if="session.finalized" data-testid="new-round" @click="newRound">开始新一轮实测</AppButton>
      </div>
      <p v-if="session.finalized" class="finalized-note" data-testid="finalized-note">
        定稿时间 {{ formatClock(session.finalized.at) }}；甲、乙两个页面的梯形试校已共用这组新坐标。
      </p>
    </div>

    <p v-if="error" class="feedback" role="alert" data-testid="merge-error">{{ error }}</p>
  </section>
</template>

<style scoped>
.merge-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.merge-head h2 { margin-bottom: 0; font-size: 19px; }
.submit-strip { display: flex; flex-wrap: wrap; gap: 8px 16px; margin: 12px 0; font-size: 12.5px; color: var(--muted); }
.submit-strip span { display: inline-flex; align-items: center; gap: 6px; }
.submit-strip i { width: 9px; height: 9px; border-radius: 50%; background: var(--line); display: inline-block; }
.submit-strip span.ready { color: var(--fg); font-weight: 600; }
.merge-table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 4px; }
.merge-table th, .merge-table td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--line); vertical-align: middle; }
.merge-table thead th { color: var(--muted); font-size: 12px; background: var(--bg); }
.merge-table th small { color: var(--muted); font: 600 10px var(--code); margin-left: 4px; }
.mono { font-family: var(--code); font-variant-numeric: tabular-nums; white-space: nowrap; }
.review-box { margin-top: 14px; padding: 13px; border: 1px solid var(--line); background: var(--bg); display: grid; gap: 10px; }
.review-title { font-size: 13px; margin: 0; }
.merge-warning { margin: 0; padding: 8px 10px; background: color-mix(in oklch, var(--warn) 14%, var(--panel)); border-left: 3px solid var(--warn); color: var(--warn); font-size: 13px; }
.review-row { border: 1px solid var(--line); background: var(--panel); padding: 9px 10px; display: grid; gap: 8px; }
.review-row-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.review-row-head strong { font-size: 13.5px; }
.review-row-head small { color: var(--muted); font: 600 10px var(--code); }
.source-toggle { display: inline-flex; border: 1px solid var(--line); border-radius: 2px; overflow: hidden; }
.source-choice { min-height: 30px; padding: 4px 12px; font-size: 12.5px; font-weight: 600; background: var(--panel); color: var(--muted); border: 0; border-right: 1px solid var(--line); }
.source-choice:last-child { border-right: 0; }
.source-choice.active { background: var(--accent); color: var(--inverse); }
.review-coords { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.coord-cell { display: grid; grid-template-columns: 14px 1fr; align-items: center; gap: 4px; font: 600 12px var(--code); color: var(--muted); }
.coord-cell input { min-height: 34px; padding: 5px 8px; font: 600 13px var(--code); }
.merged-coords-line { margin: 0; font-size: 12.5px; color: var(--muted); overflow-wrap: anywhere; }
.merged-coords-line code { font-family: var(--code); color: var(--fg); }
.merged-box { margin-top: 14px; display: grid; gap: 10px; }
.finalized-note { margin: 0; font-size: 13px; color: var(--good); }
</style>
