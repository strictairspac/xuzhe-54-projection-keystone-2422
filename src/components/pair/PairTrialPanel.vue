<script setup lang="ts">
import { computed } from 'vue'
import { evaluate } from '../../domain/analysis'
import { scenarios } from '../../domain/controls'
import { serializeQuad } from '../../domain/pairGeometry'
import { pairActions, usePairDoc } from '../../pair/pairStore'
import ResultPanel from '../ResultPanel.vue'
import ScenarioPicker from '../ScenarioPicker.vue'

const doc = usePairDoc()

const session = computed(() => doc.value.session)
/**
 * 试校坐标永远取 lastConfirmed：
 * - 定稿前它是“上次确认的四角”（默认 P-01 正中桌位）；
 * - 定稿动作把本次合角新坐标提升为 lastConfirmed，两个页面经存储同步后读到同一组新坐标。
 */
const trialPoints = computed(() => session.value.lastConfirmed.points)
const trialCoords = computed(() => serializeQuad(trialPoints.value))
const isNewSet = computed(() => !!session.value.finalized)

const parameters = computed(() => ({ ...scenarios[session.value.trialScenario].values }))
const trialItem = computed(() => ({
  id: 'PAIR-TRIAL',
  name: '双人合角 · 梯形试校',
  group: '协同合角',
  values: { corners: trialCoords.value, aspect: session.value.trialAspect },
  note: '',
}))
const result = computed(() => evaluate([trialItem.value], parameters.value))

function chooseScenario(index: number) {
  pairActions.setTrialScenario(index)
}

function chooseAspect(event: Event) {
  pairActions.setTrialAspect((event.target as HTMLSelectElement).value)
}
</script>

<template>
  <section class="panel pair-trial" data-testid="trial-panel">
    <header class="trial-head">
      <div>
        <h2>梯形试校</h2>
        <p class="trial-source" :data-state="isNewSet ? 'new' : 'old'" data-testid="trial-source">
          <StatusPill :tone="isNewSet ? 'good' : 'neutral'">
            {{ isNewSet ? '定稿后 · 甲、乙两页共用同一组新坐标' : '定稿前 · 沿用上次确认的四角' }}
          </StatusPill>
          <span class="trial-source-label">{{ session.lastConfirmed.label }}</span>
        </p>
        <p class="trial-coords" data-testid="trial-coords">{{ trialCoords }}</p>
      </div>
      <label class="aspect-pick">原始画幅
        <select :value="session.trialAspect" data-testid="trial-aspect" @change="chooseAspect">
          <option value="16:9">16:9</option>
          <option value="4:3">4:3</option>
          <option value="16:10">16:10</option>
        </select>
      </label>
    </header>

    <ScenarioPicker :active="session.trialScenario" @choose="chooseScenario" />
    <ResultPanel :result="result" />
  </section>
</template>

<style scoped>
.pair-trial { display: grid; gap: 16px; }
.trial-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; flex-wrap: wrap; }
.trial-head h2 { margin-bottom: 8px; }
.trial-source { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin: 0 0 6px; }
.trial-source-label { font-size: 13px; color: var(--muted); }
.trial-coords { margin: 0; font-family: var(--code); font-size: 13px; color: var(--accent); overflow-wrap: anywhere; }
.aspect-pick { display: grid; gap: 5px; font-size: 13px; font-weight: 600; color: var(--fg); min-width: 132px; }
.aspect-pick select { min-height: 38px; }
.pair-trial :deep(.result-stack) { gap: 14px; }
</style>
