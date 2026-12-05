<script setup lang="ts">
import { computed, ref } from 'vue'
import { SIDE_COLOR, SIDE_LABEL, SLOTS, formatClock, type SideId } from '../../domain/pairGeometry'
import { pairActions, usePairDoc } from '../../pair/pairStore'
import CoordNumber from './CoordNumber.vue'

const props = defineProps<{ side: SideId }>()

const doc = usePairDoc()
const error = ref('')
const sideState = computed(() => doc.value.sides[props.side])
const color = SIDE_COLOR[props.side]

function setCoordinate(index: number, axis: 'x' | 'y', value: number) {
  error.value = ''
  pairActions.setDraftCoordinate(props.side, index, axis, value)
}

function submit() {
  error.value = pairActions.submitSide(props.side)
}

function withdraw() {
  error.value = ''
  pairActions.withdrawSide(props.side)
}

function reset() {
  error.value = ''
  pairActions.resetSide(props.side)
}
</script>

<template>
  <section class="panel side-card" :data-side="side" data-testid="side-card">
    <header class="side-card-head">
      <h2>
        <span class="side-dot" :style="{ background: color }" aria-hidden="true" />
        {{ SIDE_LABEL[side] }} · 本侧实测四角
      </h2>
      <StatusPill :tone="sideState.submitted ? 'good' : 'neutral'" data-testid="side-status">
        {{ sideState.submitted ? '已提交 ' + formatClock(sideState.submittedAt) : '拖动中 · 未提交' }}
      </StatusPill>
    </header>
    <p class="side-hint">照着同一份底图拖动彩色圆点；也可以直接填写坐标（cm，左上角为原点）。</p>

    <div class="coord-grid" role="group" :aria-label="SIDE_LABEL[side] + '四角坐标'">
      <div v-for="(slot, index) in SLOTS" :key="slot.key" class="coord-row" :data-testid="'coord-row-' + slot.key">
        <span class="coord-name"><i :style="{ background: color }" />{{ slot.label }}<small>{{ slot.tag }}</small></span>
        <label class="coord-cell">x
          <CoordNumber
            :value="sideState.points[index].x"
            :testid="'coord-' + side + '-' + slot.key + '-x'"
            :aria-label="SIDE_LABEL[side] + slot.label + 'x 坐标'"
            @update="value => setCoordinate(index, 'x', value)"
          />
        </label>
        <label class="coord-cell">y
          <CoordNumber
            :value="sideState.points[index].y"
            :testid="'coord-' + side + '-' + slot.key + '-y'"
            :aria-label="SIDE_LABEL[side] + slot.label + 'y 坐标'"
            @update="value => setCoordinate(index, 'y', value)"
          />
        </label>
      </div>
    </div>

    <p v-if="error" class="feedback" role="alert" data-testid="side-error">{{ error }}</p>

    <div class="actions action-row">
      <AppButton
        primary
        :data-testid="'submit-' + side"
        @click="submit"
      >提交本侧四角</AppButton>
      <AppButton v-if="sideState.submitted" :data-testid="'withdraw-' + side" @click="withdraw">撤回重测</AppButton>
      <AppButton :data-testid="'reset-side-' + side" @click="reset">恢复初始摆位</AppButton>
    </div>
  </section>
</template>

<style scoped>
.side-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.side-card-head h2 { display: flex; align-items: center; gap: 9px; margin-bottom: 0; font-size: 19px; }
.side-dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
.side-hint { font-size: 13px; margin: 10px 0 13px; }
.coord-grid { display: grid; gap: 8px; }
.coord-row { display: grid; grid-template-columns: 92px 1fr 1fr; gap: 8px; align-items: center; }
.coord-name { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; white-space: nowrap; }
.coord-name i { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
.coord-name small { color: var(--muted); font: 600 10px var(--code); }
.coord-cell { display: grid; grid-template-columns: 16px 1fr; align-items: center; gap: 4px; font: 600 12px var(--code); color: var(--muted); }
.coord-cell input { min-height: 36px; padding: 6px 8px; font: 600 13px var(--code); }
@media (max-width: 420px) {
  .coord-row { grid-template-columns: 78px 1fr 1fr; }
  .coord-cell { grid-template-columns: 12px 1fr; }
}
</style>
