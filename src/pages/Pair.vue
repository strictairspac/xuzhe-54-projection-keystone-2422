<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SIDE_COLOR, SIDE_LABEL, formatClock, type SideId } from '../domain/pairGeometry'
import { pairActions, usePairDoc } from '../pair/pairStore'
import SectionHead from '../components/SectionHead.vue'
import BaseMap from '../components/pair/BaseMap.vue'
import SideMeasureCard from '../components/pair/SideMeasureCard.vue'
import MergeStatusCard from '../components/pair/MergeStatusCard.vue'
import PairTrialPanel from '../components/pair/PairTrialPanel.vue'

const route = useRoute()
const router = useRouter()
const doc = usePairDoc()

const activeSide = computed<SideId>(() => (route.query.side === 'B' ? 'B' : 'A'))
const otherSide = computed<SideId>(() => (activeSide.value === 'A' ? 'B' : 'A'))

onMounted(() => {
  pairActions.ensureSide(activeSide.value)
})

function switchSide(side: SideId) {
  router.replace({ path: '/pair', query: { side } })
  pairActions.ensureSide(side)
}

function openOtherPage() {
  const url = router.resolve({ path: '/pair', query: { side: otherSide.value } }).href
  window.open(url, '_blank', 'noopener')
}

const syncLine = computed(() =>
  `甲页位置更新 ${formatClock(doc.value.sides.A.updatedAt || undefined)} · 乙页位置更新 ${formatClock(doc.value.sides.B.updatedAt || undefined)}`,
)
</script>

<template>
  <main class="pair-page" data-testid="pair-page">
    <SectionHead
      title="双人合角 · 同底图实测"
      hint="两名架机员在同一台电脑上各开一个页面，照着同一份 220×132 cm 底图拖动实测四角；两边提交后能围成凸四边形即合在一起，同一角有两种摆法或墙边交叉时叠图选点修正。"
    >
      <div class="side-entry" role="group" aria-label="选择本页面架机员身份">
        <span class="side-entry-label">本页身份</span>
        <button
          type="button"
          class="side-switch"
          :class="{ active: activeSide === 'A' }"
          :aria-pressed="activeSide === 'A'"
          data-testid="side-switch-A"
          @click="switchSide('A')"
        ><i :style="{ background: SIDE_COLOR.A }" />架机员甲页</button>
        <button
          type="button"
          class="side-switch"
          :class="{ active: activeSide === 'B' }"
          :aria-pressed="activeSide === 'B'"
          data-testid="side-switch-B"
          @click="switchSide('B')"
        ><i :style="{ background: SIDE_COLOR.B }" />架机员乙页</button>
        <AppButton primary data-testid="open-other-page" @click="openOtherPage">
          在新页面打开{{ SIDE_LABEL[otherSide] }}页
        </AppButton>
      </div>
    </SectionHead>

    <div class="pair-sync-bar" data-testid="sync-state">
      <span class="sync-dot" aria-hidden="true" />
      <span>跨页自动同步已开启（同一浏览器站点存储）</span>
      <small>{{ syncLine }}</small>
    </div>

    <div class="pair-grid">
      <section class="panel map-panel">
        <div class="map-toolbar">
          <div class="legend" aria-label="图例">
            <span><i class="legend-line dashed" :style="{ borderColor: SIDE_COLOR.A }" />甲轮廓</span>
            <span><i class="legend-line dashed" :style="{ borderColor: SIDE_COLOR.B }" />乙轮廓</span>
            <span><i class="legend-line solid" />合并轮廓</span>
          </div>
          <small>拖动圆点实测 · 方向键微调（Shift 加速）</small>
        </div>
        <BaseMap :active-side="activeSide" />
        <p class="map-caption">
          底图为白墙坐标边 220 × 132 cm，与四角标记册使用同一套坐标；中断关闭后重开，两边待选的位置自动恢复。
        </p>
      </section>

      <aside class="pair-column">
        <SideMeasureCard :key="activeSide" :side="activeSide" />
        <MergeStatusCard />
      </aside>
    </div>

    <PairTrialPanel />
  </main>
</template>

<style scoped>
.side-entry { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: flex-end; }
.side-entry-label { font-size: 13px; font-weight: 600; color: var(--muted); }
.side-switch { display: inline-flex; align-items: center; gap: 7px; min-height: 40px; padding: 8px 14px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); border-radius: 3px; font-weight: 600; font-size: 14px; }
.side-switch i { width: 10px; height: 10px; border-radius: 50%; }
.side-switch.active { border-color: var(--accent); background: var(--panel-strong); box-shadow: inset 0 -2px 0 var(--accent); }
.pair-sync-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin: -4px 0 18px; padding: 9px 14px; border: 1px solid var(--line); background: var(--panel); font-size: 13px; color: var(--muted); }
.pair-sync-bar small { font-family: var(--code); font-size: 11.5px; margin-left: auto; }
.sync-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--good); box-shadow: 0 0 0 4px color-mix(in oklch, var(--good) 18%, transparent); }
.pair-grid { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(360px, .95fr); gap: 20px; align-items: start; margin-bottom: 20px; }
.map-panel { display: grid; gap: 12px; padding: clamp(14px, 1.6vw, 22px); }
.map-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.legend { display: flex; gap: 16px; flex-wrap: wrap; font-size: 13px; color: var(--fg); }
.legend span { display: inline-flex; align-items: center; gap: 7px; }
.legend-line { width: 22px; border-top: 3px dashed var(--line); display: inline-block; }
.legend-line.dashed { border-top-style: dashed; }
.legend-line.solid { border-top: 3px solid var(--good); }
.map-toolbar small { color: var(--muted); }
.map-caption { margin: 0; font-size: 12.5px; }
.pair-column { display: grid; gap: 20px; min-width: 0; }
@media (max-width: 1080px) {
  .pair-grid { grid-template-columns: minmax(0, 1fr); }
  .side-entry { justify-content: flex-start; }
}
@media (max-width: 720px) {
  .pair-sync-bar small { margin-left: 0; width: 100%; }
  .side-entry .app-button { width: 100%; }
}
</style>
