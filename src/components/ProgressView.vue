<script setup lang="ts">
import { ArrowLeft, CircleCheck, Download, Upload } from "@lucide/vue";
import { computed, onMounted, ref } from "vue";

import {
  publishedExpressionById,
  publishedScenarios,
} from "../content/scenarios.ts";
import { publishedReadings } from "../content/readings.ts";
import { contentFeedbackKey, listContentFeedback } from "../learning/content-feedback.ts";
import { listDailySessions } from "../learning/daily-session.ts";
import { listExerciseAttempts } from "../learning/exercise-attempts.ts";
import {
  exportLocalLearningSnapshot,
  importLocalLearningSnapshot,
  MAX_LOCAL_SNAPSHOT_BYTES,
  parseLocalLearningSnapshotFile,
} from "../learning/local-data.ts";
import {
  buildLearningSummary,
  type LearningSummary,
} from "../learning/progress-summary.ts";
import { loadScenarioProgress } from "../learning/progress.ts";
import { loadReadingProgress } from "../learning/reading-progress.ts";
import { listReviewCards, listReviewLogs } from "../learning/review-store.ts";
import { loadLearningPreferences } from "../learning/preferences.ts";
import {
  DEFAULT_TIME_ZONE,
  localDateForInstant,
} from "../learning/review.ts";

const loading = ref(true);
const timeZone = loadLearningPreferences()?.timeZone ?? DEFAULT_TIME_ZONE;
const errorMessage = ref("");
const summary = ref<LearningSummary>();
const feedbackCount = ref(0);
const dataFileInput = ref<HTMLInputElement>();
const dataMessage = ref("");
const dataError = ref(false);
const transferringData = ref(false);

const hasProgress = computed(() => Boolean(
  summary.value
  && (
    summary.value.completedDays
    || summary.value.completedScenarios
    || summary.value.completedReadings
    || summary.value.reviewCardCount
  ),
));
const reinforcementItems = computed(() => summary.value?.reinforcementCards.map((card) => {
  const expression = publishedExpressionById.get(card.expressionId);
  const scenario = publishedScenarios.find(({ id }) => id === card.scenarioId);
  return {
    ...card,
    text: expression?.text ?? card.expressionId,
    textZh: expression?.textZh ?? "该表达当前不在公开内容中。",
    scenarioTitle: scenario?.titleZh ?? card.scenarioId,
  };
}) ?? []);

async function exportLearningData() {
  if (transferringData.value) return;
  transferringData.value = true;
  dataMessage.value = "";
  try {
    const snapshot = await exportLocalLearningSnapshot();
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], {
      type: "application/json",
    }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `english-learning-data-${snapshot.exportedAt.slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url));
    dataError.value = false;
    dataMessage.value = "学习数据已导出到下载文件。";
  } catch {
    dataError.value = true;
    dataMessage.value = "暂时无法导出本地学习数据，请检查浏览器存储权限后重试。";
  } finally {
    transferringData.value = false;
  }
}

async function importLearningData(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || transferringData.value) return;
  if (file.size > MAX_LOCAL_SNAPSHOT_BYTES) {
    dataError.value = true;
    dataMessage.value = "文件超过 5 MB，未开始导入；现有学习数据没有被修改。";
    input.value = "";
    return;
  }
  transferringData.value = true;
  dataMessage.value = "";
  try {
    const result = await importLocalLearningSnapshot(await parseLocalLearningSnapshotFile(file));
    dataError.value = false;
    dataMessage.value = result.preferencesImported
      ? "导入完成：学习记录已合并，学习设置已恢复。请刷新进度。"
      : "导入完成：学习记录已合并；文件未包含设置，或设置无法写入。请刷新进度。";
  } catch {
    dataError.value = true;
    dataMessage.value = "文件格式、版本或内容无效，现有学习数据没有被清空。";
  } finally {
    input.value = "";
    transferringData.value = false;
  }
}

function reloadProgress() {
  window.location.reload();
}

onMounted(async () => {
  try {
    const [
      sessions,
      scenarioProgress,
      readingProgress,
      reviewCards,
      reviewLogs,
      exerciseAttempts,
      feedback,
    ] = await Promise.all([
      listDailySessions(),
      Promise.all(publishedScenarios.map(({ id, contentVersion }) =>
        loadScenarioProgress(id, contentVersion),
      )),
      Promise.all(publishedReadings.map(({ id, contentVersion }) =>
        loadReadingProgress(id, contentVersion),
      )),
      listReviewCards(),
      listReviewLogs(),
      listExerciseAttempts(),
      listContentFeedback(),
    ]);
    feedbackCount.value = feedback.length;
    const reportedExpressions = new Set(
      feedback.filter(({ contentType }) => contentType === "expression").map(({ id }) => id),
    );
    const reportedExercises = new Set(
      feedback.filter(({ contentType }) => contentType === "exercise").map(({ id }) => id),
    );
    const visibleReviewCards = reviewCards.filter((card) => !reportedExpressions.has(
      contentFeedbackKey({
        collectionType: "scenario",
        collectionId: card.scenarioId,
        contentVersion: card.contentVersion,
        contentType: "expression",
        contentId: card.expressionId,
      }),
    ));
    summary.value = buildLearningSummary({
      today: localDateForInstant(new Date(), timeZone),
      sessions,
      scenarios: publishedScenarios,
      scenarioProgress: scenarioProgress.filter(
        (item): item is NonNullable<typeof item> => Boolean(item),
      ),
      readings: publishedReadings,
      readingProgress: readingProgress.filter(
        (item): item is NonNullable<typeof item> => Boolean(item),
      ),
      reviewCards: visibleReviewCards,
      reviewLogs,
      exerciseAttempts: exerciseAttempts.filter((attempt) => !reportedExercises.has(
        contentFeedbackKey({
          collectionType: attempt.collectionType,
          collectionId: attempt.collectionId,
          contentVersion: attempt.contentVersion,
          contentType: "exercise",
          contentId: attempt.exerciseId,
        }),
      )),
    });
  } catch {
    errorMessage.value = "暂时无法读取本地学习进度，请返回今日任务后重试。";
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <main class="min-h-svh bg-paper px-4 py-5 sm:px-6 sm:py-8">
    <div class="mx-auto max-w-2xl">
      <header class="flex items-center gap-4">
        <a
          class="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition hover:border-ink"
          href="?scenario=dining"
          aria-label="返回今日任务"
        >
          <ArrowLeft :size="19" aria-hidden="true" />
        </a>
        <div>
          <p class="eyebrow">本地学习记录</p>
          <h1 class="mt-2 text-4xl font-semibold tracking-[-0.04em]">学习进度</h1>
        </div>
      </header>

      <a
        class="mt-6 inline-flex text-sm font-semibold text-muted underline decoration-line underline-offset-4 hover:text-ink"
        href="?view=settings"
      >
        调整学习设置
      </a>

      <p v-if="feedbackCount" class="mt-4 text-sm leading-6 text-muted">
        当前设备已记录 {{ feedbackCount }} 条内容反馈；它们尚未发送给维护者。
      </p>

      <section class="mt-8 rounded-2xl border border-line bg-surface p-5" aria-labelledby="local-data-title">
        <p class="eyebrow">备份与迁移</p>
        <h2 id="local-data-title" class="mt-2 text-xl font-semibold">本地学习数据</h2>
        <p class="mt-3 text-sm leading-6 text-muted">
          导出文件包含当前设备的学习记录、内容反馈和设置，不会上传服务器。导入时只合并记录，不会清空当前数据。
        </p>
        <div class="mt-5 grid gap-3 sm:grid-cols-2">
          <button
            class="secondary-button"
            type="button"
            :disabled="transferringData"
            @click="exportLearningData"
          >
            <Download :size="18" aria-hidden="true" />
            导出学习数据
          </button>
          <button
            class="secondary-button"
            type="button"
            :disabled="transferringData"
            @click="dataFileInput?.click()"
          >
            <Upload :size="18" aria-hidden="true" />
            导入学习数据
          </button>
          <input
            ref="dataFileInput"
            class="sr-only"
            type="file"
            accept="application/json,.json"
            @change="importLearningData"
          >
        </div>
        <p
          v-if="dataMessage"
          class="mt-4 rounded-xl px-3 py-2 text-sm leading-6"
          :class="dataError ? 'bg-error-soft text-error' : 'bg-success-soft text-success'"
          role="status"
        >
          {{ dataMessage }}
          <button
            v-if="!dataError && dataMessage.startsWith('导入完成')"
            class="ml-1 font-semibold underline underline-offset-4"
            type="button"
            @click="reloadProgress"
          >
            刷新
          </button>
        </p>
      </section>

      <section v-if="loading" class="py-20" role="status">
        <p class="text-xl font-semibold">正在汇总学习进度…</p>
      </section>

      <p
        v-else-if="errorMessage"
        class="mt-10 rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
        role="status"
      >
        {{ errorMessage }}
      </p>

      <template v-else-if="summary">
        <section v-if="!hasProgress" class="py-20">
          <p class="text-2xl font-semibold">还没有学习记录</p>
          <p class="mt-4 leading-7 text-muted">完成第一个场景后，这里会显示学习天数、课程进度和复习状态。</p>
          <a class="primary-button mt-8 sm:max-w-xs" href="?scenario=dining">开始学习</a>
        </section>

        <template v-else>
          <section class="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="学习概览">
            <div class="rounded-2xl border border-line bg-surface p-4">
              <p class="text-3xl font-semibold">{{ summary.currentStreak }}</p>
              <p class="mt-1 text-sm text-muted">连续天数</p>
            </div>
            <div class="rounded-2xl border border-line bg-surface p-4">
              <p class="text-3xl font-semibold">{{ summary.completedDays }}</p>
              <p class="mt-1 text-sm text-muted">完成天数</p>
            </div>
            <div class="rounded-2xl border border-line bg-surface p-4">
              <p class="text-3xl font-semibold">{{ summary.dueReviewCount }}</p>
              <p class="mt-1 text-sm text-muted">今日到期</p>
            </div>
            <div class="rounded-2xl border border-line bg-surface p-4">
              <p class="text-3xl font-semibold">{{ summary.reviewCardCount }}</p>
              <p class="mt-1 text-sm text-muted">复习卡片</p>
            </div>
          </section>

          <section class="mt-10 border-y border-line py-7">
            <div class="flex items-center justify-between gap-4">
              <div>
                <p class="text-sm font-semibold">场景课程</p>
                <p class="mt-1 text-sm text-muted">完成 {{ summary.completedScenarios }} / {{ publishedScenarios.length }}</p>
              </div>
              <CircleCheck
                v-if="summary.completedScenarios === publishedScenarios.length"
                :size="22"
                class="text-success"
                aria-hidden="true"
              />
              <span v-else class="text-xs font-semibold text-muted">进行中</span>
            </div>
            <div class="mt-4 h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <div
                class="h-full rounded-full bg-accent"
                :style="{ width: `${(summary.completedScenarios / publishedScenarios.length) * 100}%` }"
              />
            </div>

            <div class="mt-7 flex items-center justify-between gap-4">
              <div>
                <p class="text-sm font-semibold">微阅读</p>
                <p class="mt-1 text-sm text-muted">完成 {{ summary.completedReadings }} / {{ publishedReadings.length }}</p>
              </div>
              <CircleCheck
                v-if="summary.completedReadings === publishedReadings.length"
                :size="22"
                class="text-success"
                aria-hidden="true"
              />
              <span v-else class="text-xs font-semibold text-muted">进行中</span>
            </div>
            <div class="mt-4 h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <div
                class="h-full rounded-full bg-accent"
                :style="{ width: `${(summary.completedReadings / publishedReadings.length) * 100}%` }"
              />
            </div>
          </section>

          <section class="py-10">
            <p class="eyebrow">基于本地作答记录</p>
            <h2 class="mt-3 text-3xl font-semibold tracking-[-0.03em]">需要多练的题型</h2>
            <p class="mt-3 text-sm leading-6 text-muted">
              已记录 {{ summary.exerciseAttemptCount }} 次可判分练习和
              {{ summary.reviewRatingCount }} 次复习评分；只汇总实际错误或“有点难/再练一次”。
            </p>

            <ul v-if="summary.weaknessAreas.length" class="mt-7 space-y-3">
              <li
                v-for="area in summary.weaknessAreas"
                :key="area.kind"
                class="rounded-2xl border border-line bg-surface p-5"
              >
                <div class="flex items-center justify-between gap-4">
                  <p class="font-semibold">{{ area.label }}</p>
                  <span class="text-sm font-semibold text-error">
                    {{ area.issueCount }} / {{ area.attemptCount }} 次困难
                  </span>
                </div>
              </li>
            </ul>
            <p v-else class="mt-7 rounded-2xl border border-line bg-surface p-5 text-muted">
              暂无可确认的错误或困难记录。
            </p>
            <p class="mt-4 text-xs leading-5 text-muted">
              听辨选择按实际作答结果统计；当前未评价朗读或复述质量，因此不显示发音或自由表达能力结论。
            </p>
          </section>

          <section class="border-t border-line py-10">
            <p class="eyebrow">近期需要巩固</p>
            <h2 class="mt-3 text-3xl font-semibold tracking-[-0.03em]">仍在盒 1–2 的表达</h2>
            <p class="mt-3 text-sm leading-6 text-muted">
              这里按当前五盒状态展示，不等同于发音、语法或表达能力诊断。
            </p>

            <ul v-if="reinforcementItems.length" class="mt-7 space-y-3">
              <li
                v-for="item in reinforcementItems"
                :key="item.id"
                class="rounded-2xl border border-line bg-surface p-5"
              >
                <div class="flex items-start justify-between gap-4">
                  <p class="sentence-type text-xl leading-7" lang="en">{{ item.text }}</p>
                  <span class="shrink-0 text-xs font-semibold text-muted">盒 {{ item.box }}</span>
                </div>
                <p class="mt-2 text-sm leading-6 text-muted" lang="zh-CN">{{ item.textZh }}</p>
                <p class="mt-3 text-xs text-muted">{{ item.scenarioTitle }} · 下次 {{ item.nextReviewDate }}</p>
              </li>
            </ul>
            <p v-else class="mt-7 rounded-2xl border border-line bg-surface p-5 text-muted">
              暂无盒 1–2 的表达。继续按到期日期复习即可。
            </p>
          </section>

          <a class="primary-button mb-10 sm:max-w-xs" href="?scenario=dining">返回今日任务</a>
        </template>
      </template>
    </div>
  </main>
</template>
