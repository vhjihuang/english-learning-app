<script setup lang="ts">
import { ArrowRight, Check } from "@lucide/vue";
import { computed, ref } from "vue";

import {
  type LearningPreferences,
  preferredScenarioId,
  saveLearningPreferences,
} from "../learning/preferences.ts";

const props = defineProps<{
  mode: "onboarding" | "settings";
  initialPreferences: LearningPreferences;
}>();

const dailyMinutes = ref(props.initialPreferences.dailyMinutes);
const interest = ref(props.initialPreferences.interest);
const timeZone = ref(props.initialPreferences.timeZone);
const saving = ref(false);
const errorMessage = ref("");

const timeZones = computed(() => [...new Map([
  [props.initialPreferences.timeZone, `当前设备 · ${props.initialPreferences.timeZone}`],
  ["Asia/Shanghai", "中国 · Asia/Shanghai"],
  ["Asia/Tokyo", "日本 · Asia/Tokyo"],
  ["Europe/London", "英国 · Europe/London"],
  ["America/New_York", "美国东部 · America/New_York"],
]).entries()].map(([value, label]) => ({ value, label })));

function save() {
  if (saving.value) return;
  saving.value = true;
  errorMessage.value = "";
  try {
    saveLearningPreferences({
      ...props.initialPreferences,
      dailyMinutes: dailyMinutes.value,
      interest: interest.value,
      timeZone: timeZone.value,
      completedAt:
        props.mode === "onboarding"
          ? new Date().toISOString()
          : props.initialPreferences.completedAt,
    });
    window.location.href = props.mode === "onboarding"
      ? `?scenario=${preferredScenarioId(interest.value)}`
      : "?view=progress";
  } catch {
    errorMessage.value = "设置暂时无法保存在这台设备上，请检查浏览器存储权限后重试。";
    saving.value = false;
  }
}
</script>

<template>
  <main class="min-h-svh bg-paper px-4 py-8 sm:px-6 sm:py-12">
    <div class="mx-auto max-w-2xl">
      <a
        v-if="mode === 'settings'"
        class="text-sm font-semibold text-muted underline decoration-line underline-offset-4 hover:text-ink"
        href="?view=progress"
      >
        返回学习进度
      </a>

      <header :class="mode === 'settings' ? 'mt-8' : ''">
        <p class="eyebrow">{{ mode === "onboarding" ? "开始前的小设置" : "学习设置" }}</p>
        <h1 class="mt-4 text-4xl leading-tight font-semibold tracking-[-0.04em] sm:text-5xl">
          {{ mode === "onboarding" ? "安排适合你的第一天。" : "调整每天的学习节奏。" }}
        </h1>
        <p class="mt-5 max-w-xl leading-7 text-muted">
          这些偏好只保存在当前浏览器。兴趣仅用于选择首次进入的场景，不代表长期个性化推荐。
        </p>
      </header>

      <form class="mt-10 space-y-10" @submit.prevent="save">
        <section aria-labelledby="goal-label">
          <p id="goal-label" class="text-sm font-semibold">课程目标</p>
          <div class="mt-3 flex items-start gap-3 rounded-2xl border border-ink bg-surface p-4">
            <Check class="mt-0.5 shrink-0 text-success" :size="20" aria-hidden="true" />
            <div>
              <p class="font-semibold">基础沟通与受控阅读</p>
              <p class="mt-1 text-sm leading-6 text-muted">练习生活场景表达，并阅读与已学词汇匹配的短文。</p>
            </div>
          </div>
        </section>

        <fieldset>
          <legend class="text-sm font-semibold">每天学习多久？</legend>
          <div class="mt-3 grid grid-cols-3 gap-2">
            <label
              v-for="minutes in ([10, 15, 20] as const)"
              :key="minutes"
              class="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border bg-surface px-2 text-center font-semibold transition"
              :class="dailyMinutes === minutes ? 'border-ink bg-ink text-white' : 'border-line hover:border-ink'"
            >
              <input v-model="dailyMinutes" class="sr-only" type="radio" name="daily-minutes" :value="minutes">
              {{ minutes }} 分钟
            </label>
          </div>
          <p class="mt-3 text-sm leading-6 text-muted">10 分钟最多安排 2 条新表达；15 或 20 分钟最多安排 4 条。到期复习优先。</p>
        </fieldset>

        <fieldset>
          <legend class="text-sm font-semibold">想从哪类场景开始？</legend>
          <div class="mt-3 grid gap-2 sm:grid-cols-3">
            <label
              v-for="option in [
                { value: 'daily_life', label: '日常生活', note: '从餐饮开始' },
                { value: 'travel', label: '出行', note: '从出行开始' },
                { value: 'work', label: '工作', note: '从工作与联系开始' },
              ] as const"
              :key="option.value"
              class="cursor-pointer rounded-2xl border bg-surface p-4 transition"
              :class="interest === option.value ? 'border-ink ring-1 ring-ink' : 'border-line hover:border-ink'"
            >
              <input v-model="interest" class="sr-only" type="radio" name="interest" :value="option.value">
              <span class="block font-semibold">{{ option.label }}</span>
              <span class="mt-1 block text-sm text-muted">{{ option.note }}</span>
            </label>
          </div>
        </fieldset>

        <div>
          <label class="text-sm font-semibold" for="time-zone">学习时区</label>
          <select
            id="time-zone"
            v-model="timeZone"
            class="mt-3 min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base text-ink focus:border-ink focus:outline-none"
          >
            <option v-for="option in timeZones" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
          <p class="mt-3 text-sm leading-6 text-muted">时区用于判断“今天”、连续学习天数和下一次复习日期。</p>
        </div>

        <p
          v-if="errorMessage"
          class="rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
          role="status"
        >
          {{ errorMessage }}
        </p>

        <button class="primary-button sm:max-w-xs" type="submit" :disabled="saving">
          {{ saving ? "正在保存…" : mode === "onboarding" ? "保存并开始" : "保存设置" }}
          <ArrowRight v-if="!saving" :size="19" aria-hidden="true" />
        </button>
      </form>
    </div>
  </main>
</template>
