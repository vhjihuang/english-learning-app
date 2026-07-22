<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  Eye,
  EyeOff,
  RotateCcw,
  Volume2,
} from "@lucide/vue";
import { computed, onMounted, ref, watch } from "vue";

import ReadingView from "./components/ReadingView.vue";
import ProgressView from "./components/ProgressView.vue";
import OnboardingView from "./components/OnboardingView.vue";
import ContentFeedback from "./components/ContentFeedback.vue";
import PwaStatus from "./components/PwaStatus.vue";
import WordLibraryView from "./components/WordLibraryView.vue";

import type { Exercise } from "./content/course.ts";
import {
  publishedExpressionById,
  publishedScenarios,
  scenarioById,
} from "./content/scenarios.ts";
import { publishedReadings, readingById } from "./content/readings.ts";
import { wordById } from "./content/word-library.ts";
import { answersMatch } from "./learning/answers.ts";
import {
  contentFeedbackKey,
  type ContentFeedback as ContentFeedbackRecord,
  type FeedbackTarget,
  listContentFeedback,
} from "./learning/content-feedback.ts";
import {
  buildDailySession,
  completeDailySessionItems,
  getOrCreateDailySession,
  prioritizeDueReviewCards,
  selectCompletedDailySessionItemIds,
  selectNewSessionItems,
  selectReadingSessionItem,
  type DailySession,
} from "./learning/daily-session.ts";
import { recordExerciseAttempt } from "./learning/exercise-attempts.ts";
import {
  deriveListeningChoiceExercise,
  type ListeningChoiceExercise,
} from "./learning/listening-exercise.ts";
import { loadScenarioProgress, saveScenarioProgress } from "./learning/progress.ts";
import { loadReadingProgress } from "./learning/reading-progress.ts";
import {
  defaultLearningPreferences,
  loadLearningPreferences,
  newExpressionLimit,
} from "./learning/preferences.ts";
import {
  createInitialReviewCards,
  ensureReviewCards,
  listDueReviewCards,
  listReviewLogs,
  recordReview,
  type ReviewCard,
} from "./learning/review-store.ts";
import { localDateForInstant, type ReviewGrade } from "./learning/review.ts";

const searchParams = new URLSearchParams(window.location.search);
const storedPreferences = loadLearningPreferences();
const preferences = storedPreferences ?? defaultLearningPreferences();
const selectedSettings = searchParams.get("view") === "settings";
const needsOnboarding = !storedPreferences;
const scenario = scenarioById(searchParams.get("scenario"));
const selectedReading = readingById(searchParams.get("reading"));
const selectedProgress = searchParams.get("view") === "progress";
const selectedWord = wordById(searchParams.get("word"));
const selectedWords = searchParams.get("view") === "words" || searchParams.has("word");
const expressionById = new Map(scenario.expressions.map((expression) => [expression.id, expression]));
const exercises: Array<Exercise | ListeningChoiceExercise> = [
  ...scenario.exercises,
  deriveListeningChoiceExercise(scenario),
];
const totalItems = 1 + exercises.length;
const targetWordsLabel = scenario.targetWords.map((word) => (word === "i" ? "I" : word)).join(" · ");

const position = ref(0);
const selectedExpressionId = ref<string>();
const translationShown = ref(false);
const selectedAnswer = ref("");
const fillAnswer = ref("");
const submitted = ref(false);
const outputCompleted = ref(false);
const completedExerciseIds = ref<string[]>([]);
const completedAt = ref<string>();
const restoringProgress = ref(true);
const progressMessage = ref("");
const reviewMessage = ref("");
const reviewQueueMessage = ref("");
const dueReviewCards = ref<ReviewCard[]>([]);
const dailySession = ref<DailySession>();
const dailySessionMessage = ref("");
const reviewQueue = ref<Array<{ card: ReviewCard; retry: boolean }>>([]);
const reviewIndex = ref(0);
const reviewing = ref(false);
const reviewRevealed = ref(false);
const reviewSaving = ref(false);
const ttsMessage = ref("");
const contentFeedbackMessage = ref("");
const attemptMessage = ref("");
const reportedExpressionKeys = ref(new Set<string>());
let activeAudio: HTMLAudioElement | undefined;

const isIntro = computed(() => position.value === 0);
const isDone = computed(() => position.value > totalItems);
const isDialogue = computed(() => position.value === 1);
const dailyReviewCardIds = computed(() => new Set(
  dailySession.value?.items
    .filter(({ kind }) => kind === "review")
    .map(({ id }) => id.slice("review:".length)) ?? [],
));
const scheduledReviewCount = computed(() => dailyReviewCardIds.value.size);
const dailyCompletedCount = computed(() =>
  dailySession.value?.items.filter(({ completedAt }) => completedAt).length ?? 0,
);
const dailyTaskCount = computed(() => dailySession.value?.items.length ?? 0);
const dailySessionCompleted = computed(() => Boolean(dailySession.value?.completedAt));
const dailySessionEmpty = computed(() => dailyTaskCount.value === 0);
const remainingReviewCards = computed(() => {
  const cardById = new Map(dueReviewCards.value.map((card) => [card.id, card]));
  return dailySession.value?.items.flatMap((item) => {
    if (item.kind !== "review" || item.completedAt) return [];
    const card = cardById.get(item.id.slice("review:".length));
    return card ? [card] : [];
  }) ?? [];
});
const dailyNewItems = computed(() =>
  dailySession.value?.items.flatMap((item) => item.kind === "new" ? [item] : []) ?? [],
);
const dailyNewScenario = computed(() => {
  const item = dailyNewItems.value[0];
  return item
    ? publishedScenarios.find(({ id, contentVersion }) =>
      id === item.scenarioId && contentVersion === item.contentVersion,
    )
    : undefined;
});
const dailyReadingItem = computed(() =>
  dailySession.value?.items.find((item) => item.kind === "reading"),
);
const dailyReading = computed(() => {
  const item = dailyReadingItem.value;
  const reading = item ? readingById(item.readingId) : undefined;
  return reading?.contentVersion === item?.contentVersion ? reading : undefined;
});
const currentReview = computed(() => reviewQueue.value[reviewIndex.value]);
const currentReviewExpression = computed(() =>
  currentReview.value
    ? publishedExpressionById.get(currentReview.value.card.expressionId)
    : undefined,
);
const reviewFinished = computed(
  () => reviewing.value && reviewIndex.value >= reviewQueue.value.length,
);
const reviewProgressLabel = computed(() =>
  reviewFinished.value
    ? "完成"
    : `${Math.min(reviewIndex.value + 1, reviewQueue.value.length)} / ${reviewQueue.value.length}`,
);
const reviewProgressPercent = computed(() =>
  reviewQueue.value.length === 0
    ? 100
    : Math.round((reviewIndex.value / reviewQueue.value.length) * 100),
);
const selectedExpression = computed(() =>
  selectedExpressionId.value ? expressionById.get(selectedExpressionId.value) : undefined,
);
const currentExercise = computed<Exercise | ListeningChoiceExercise | undefined>(() => {
  const index = position.value - 2;
  return index >= 0 && index < exercises.length ? exercises[index] : undefined;
});
const isChoiceExercise = (exercise: Exercise | ListeningChoiceExercise) =>
  exercise.type === "multiple_choice" || exercise.type === "listening_choice";
const exerciseNumber = computed(() => position.value - 1);
const progressPercent = computed(() => {
  if (isDone.value) return 100;
  return Math.round((Math.max(position.value, 0) / totalItems) * 100);
});
const progressLabel = computed(() => {
  if (isIntro.value) return "准备";
  if (isDone.value) return "完成";
  if (isDialogue.value) return "完整对话";
  return `${position.value} / ${totalItems}`;
});
const answerIsCorrect = computed(() => {
  const exercise = currentExercise.value;
  if (!exercise || exercise.type === "output") return false;
  const answer = isChoiceExercise(exercise) ? selectedAnswer.value : fillAnswer.value;
  return answersMatch(answer, exercise.correctAnswer);
});
const canAdvance = computed(() => {
  if (isDialogue.value) return true;
  const exercise = currentExercise.value;
  if (!exercise) return false;
  if (completedExerciseIds.value.includes(exercise.id)) return true;
  return exercise.type === "output" ? outputCompleted.value : submitted.value;
});

onMounted(async () => {
  if (
    needsOnboarding
    || selectedSettings
    || selectedReading
    || selectedProgress
    || selectedWords
  ) return;
  try {
    const [savedProgress, savedReadingProgress, savedFeedback] = await Promise.all([
      Promise.all(publishedScenarios.map((item) =>
        loadScenarioProgress(item.id, item.contentVersion),
      )),
      Promise.all(publishedReadings.map((item) =>
        loadReadingProgress(item.id, item.contentVersion),
      )),
      listContentFeedback(),
    ]);
    reportedExpressionKeys.value = new Set(
      savedFeedback
        .filter(({ contentType }) => contentType === "expression")
        .map(({ id }) => id),
    );
    const saved = savedProgress.find((item) =>
      item?.scenarioId === scenario.id && item.contentVersion === scenario.contentVersion,
    );
    if (saved) {
      const exerciseIds = new Set(exercises.map(({ id }) => id));
      position.value = Math.min(saved.position, totalItems + 1);
      completedExerciseIds.value = saved.completedExerciseIds.filter((id) =>
        exerciseIds.has(id),
      );
      completedAt.value = saved.completedAt;
      if (saved.completedAt) await ensureScenarioReviewCards(saved.completedAt);
    }
    const now = new Date();
    const localDate = localDateForInstant(now, preferences.timeZone);
    const [listedDueCards, reviewLogs] = await Promise.all([
      listDueReviewCards(localDate, 100),
      listReviewLogs(),
    ]);
    dueReviewCards.value = prioritizeDueReviewCards(
      listedDueCards.filter((card) =>
        !isExpressionReported(card.scenarioId, card.contentVersion, card.expressionId),
      ),
      reviewLogs,
    );
    const session = await getOrCreateDailySession(buildDailySession({
      localDate,
      timeZone: preferences.timeZone,
      createdAt: now.toISOString(),
      dueCards: dueReviewCards.value,
      newItems: selectNewSessionItems({
        scenarios: publishedScenarios.map((item) => ({
          ...item,
          expressions: item.expressions.filter(({ id }) =>
            !isExpressionReported(item.id, item.contentVersion, id),
          ),
        })),
        progress: savedProgress.filter((item): item is NonNullable<typeof item> => Boolean(item)),
        currentScenarioId: scenario.id,
        dueCards: dueReviewCards.value,
      }),
      newItemLimit: newExpressionLimit(preferences.dailyMinutes),
      readingItem: selectReadingSessionItem({
        readings: publishedReadings,
        scenarios: publishedScenarios,
        scenarioProgress: savedProgress.filter(
          (item): item is NonNullable<typeof item> => Boolean(item),
        ),
        readingProgress: savedReadingProgress.filter(
          (item): item is NonNullable<typeof item> => Boolean(item),
        ),
      }),
    }));
    const completedItemIds = [...new Set([
      ...selectCompletedDailySessionItemIds({
        session,
        dueCards: dueReviewCards.value,
        scenarioProgress: savedProgress.filter(
          (item): item is NonNullable<typeof item> => Boolean(item),
        ),
        readingProgress: savedReadingProgress.filter(
          (item): item is NonNullable<typeof item> => Boolean(item),
        ),
      }),
      ...session.items.flatMap((item) =>
        item.kind === "new"
        && isExpressionReported(item.scenarioId, item.contentVersion, item.expressionId)
          ? [item.id]
          : [],
      ),
    ])];
    dailySession.value = completedItemIds.length > 0
      ? await completeDailySessionItems(localDate, completedItemIds, now.toISOString()) ?? session
      : session;
    if (dailySession.value.completedAt || dailySession.value.items.length === 0) {
      position.value = 0;
    }
  } catch {
    progressMessage.value = "无法使用本地进度；本页仍可继续学习，刷新后可能丢失。";
    dailySessionMessage.value = "暂时无法保存今日任务；你仍可继续场景学习。";
  } finally {
    restoringProgress.value = false;
  }
});

watch(position, () => {
  if (!restoringProgress.value) void persistProgress();
});

async function persistProgress() {
  try {
    await saveScenarioProgress({
      scenarioId: scenario.id,
      contentVersion: scenario.contentVersion,
      position: position.value,
      completedExerciseIds: completedExerciseIds.value,
      completedAt: completedAt.value,
      updatedAt: new Date().toISOString(),
    });
    progressMessage.value = "";
  } catch {
    progressMessage.value = "无法使用本地进度；本页仍可继续学习，刷新后可能丢失。";
  }
}

async function ensureScenarioReviewCards(completedAt: string) {
  try {
    await ensureReviewCards(
      createInitialReviewCards({
        scenarioId: scenario.id,
        contentVersion: scenario.contentVersion,
        expressionIds: scenario.expressions.map(({ id }) => id),
        completedAt,
        timeZone: preferences.timeZone,
      }),
    );
    reviewMessage.value = "";
  } catch {
    reviewMessage.value = "学习已完成，但复习安排暂未保存；稍后重新打开页面会再次尝试。";
  }
}

async function markDailyItemsComplete(itemIds: string[], completedAt: string) {
  const session = dailySession.value;
  if (!session || itemIds.length === 0) return;
  try {
    dailySession.value = await completeDailySessionItems(
      session.localDate,
      itemIds,
      completedAt,
    ) ?? session;
    dailySessionMessage.value = "";
  } catch {
    dailySessionMessage.value = "学习进度已保存，但今日任务完成状态暂未更新。";
  }
}

function startReview() {
  reviewQueue.value = remainingReviewCards.value
    .filter(({ expressionId }) => publishedExpressionById.has(expressionId))
    .map((card) => ({ card, retry: false }));
  if (reviewQueue.value.length === 0) return;
  reviewIndex.value = 0;
  reviewRevealed.value = false;
  reviewing.value = true;
}

async function gradeReview(grade: ReviewGrade) {
  const item = currentReview.value;
  if (!item || reviewSaving.value) return;
  reviewSaving.value = true;
  try {
    const updatedCard = await recordReview(
      item.card.id,
      grade,
      new Date().toISOString(),
      preferences.timeZone,
    );
    await markDailyItemsComplete([`review:${item.card.id}`], updatedCard.lastReviewedAt);
    dueReviewCards.value = dueReviewCards.value.filter(({ id }) => id !== item.card.id);
    const remainingCards = reviewQueue.value.length - reviewIndex.value - 1;
    if (grade === "again" && !item.retry && remainingCards >= 3) {
      reviewQueue.value.splice(reviewIndex.value + 4, 0, {
        card: updatedCard,
        retry: true,
      });
    }
    reviewIndex.value += 1;
    reviewRevealed.value = false;
    reviewQueueMessage.value = "";
  } catch {
    reviewQueueMessage.value = "复习结果暂未保存，请再试一次。";
  } finally {
    reviewSaving.value = false;
  }
}

function finishReview() {
  reviewing.value = false;
  reviewQueue.value = [];
  reviewIndex.value = 0;
}

function resetStepState() {
  stopPlayback();
  selectedExpressionId.value = undefined;
  translationShown.value = false;
  selectedAnswer.value = "";
  fillAnswer.value = "";
  submitted.value = false;
  outputCompleted.value = false;
  ttsMessage.value = "";
  attemptMessage.value = "";
}

function start() {
  position.value = 1;
}

function advance() {
  if (!canAdvance.value) return;
  const exercise = currentExercise.value;
  if (exercise && !completedExerciseIds.value.includes(exercise.id)) {
    completedExerciseIds.value = [...completedExerciseIds.value, exercise.id];
  }
  if (exerciseNumber.value === exercises.length) {
    completedAt.value ??= new Date().toISOString();
    void ensureScenarioReviewCards(completedAt.value);
    void markDailyItemsComplete(
      dailyNewItems.value
        .filter((item) =>
          item.scenarioId === scenario.id && item.contentVersion === scenario.contentVersion,
        )
        .map(({ id }) => id),
      completedAt.value,
    );
  }
  resetStepState();
  position.value += 1;
}

function goBack() {
  if (position.value <= 1) {
    position.value = 0;
  } else {
    position.value -= 1;
  }
  resetStepState();
}

function restart() {
  completedExerciseIds.value = [];
  position.value = 0;
  resetStepState();
}

async function submitAnswer() {
  const exercise = currentExercise.value;
  if (!exercise || exercise.type === "output" || submitted.value) return;
  const answer = isChoiceExercise(exercise) ? selectedAnswer.value : fillAnswer.value;
  if (!answer.trim()) return;
  submitted.value = true;
  attemptMessage.value = "";
  try {
    await recordExerciseAttempt({
      collectionType: "scenario",
      collectionId: scenario.id,
      contentVersion: scenario.contentVersion,
      exerciseId: exercise.id,
      exerciseType: exercise.type,
      correct: answersMatch(answer, exercise.correctAnswer),
      attemptedAt: new Date().toISOString(),
    });
  } catch {
    attemptMessage.value = "答案已检查，但这次结果未能保存到本地统计。";
  }
}

function completeOutput() {
  outputCompleted.value = true;
}

function selectExpression(expressionId: string) {
  stopPlayback();
  ttsMessage.value = "";
  translationShown.value = false;
  selectedExpressionId.value =
    selectedExpressionId.value === expressionId ? undefined : expressionId;
}

function expressionFeedbackTarget(
  scenarioId: string,
  contentVersion: string,
  expressionId: string,
): FeedbackTarget {
  return {
    collectionType: "scenario",
    collectionId: scenarioId,
    contentVersion,
    contentType: "expression",
    contentId: expressionId,
  };
}

function isExpressionReported(
  scenarioId: string,
  contentVersion: string,
  expressionId: string,
): boolean {
  return reportedExpressionKeys.value.has(contentFeedbackKey(
    expressionFeedbackTarget(scenarioId, contentVersion, expressionId),
  ));
}

function removeReportedExpression(target: FeedbackTarget) {
  const next = new Set(reportedExpressionKeys.value);
  next.delete(contentFeedbackKey(target));
  reportedExpressionKeys.value = next;
}

async function handleExpressionFeedback(feedback: ContentFeedbackRecord) {
  reportedExpressionKeys.value = new Set([...reportedExpressionKeys.value, feedback.id]);
  const reviewItem = currentReview.value;
  if (
    reviewing.value
    && reviewItem
    && reviewItem.card.scenarioId === feedback.collectionId
    && reviewItem.card.contentVersion === feedback.contentVersion
    && reviewItem.card.expressionId === feedback.contentId
  ) {
    await markDailyItemsComplete([`review:${reviewItem.card.id}`], new Date().toISOString());
    dueReviewCards.value = dueReviewCards.value.filter(({ id }) => id !== reviewItem.card.id);
    reviewIndex.value += 1;
    reviewRevealed.value = false;
    contentFeedbackMessage.value = "已记录问题并跳过这张复习卡；它不会继续进入本地复习队列。";
    return;
  }
  await markDailyItemsComplete([`new:${feedback.contentId}`], new Date().toISOString());
}

function handleExerciseFeedback(exerciseId: string) {
  if (!completedExerciseIds.value.includes(exerciseId)) {
    completedExerciseIds.value = [...completedExerciseIds.value, exerciseId];
  }
}

function stopPlayback() {
  activeAudio?.pause();
  activeAudio = undefined;
  window.speechSynthesis?.cancel();
}

function speakWithBrowser(text: string) {
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    ttsMessage.value = "当前浏览器不支持语音播放，可以报告本题问题并跳过。";
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = 0.85;
  utterance.onerror = () => {
    ttsMessage.value = "语音暂时不可用，可以报告本题问题并跳过。";
  };
  utterance.onend = () => {
    ttsMessage.value = "";
  };
  ttsMessage.value = "正在朗读…";
  window.speechSynthesis.speak(utterance);
}

function speak(text: string, audioName: string) {
  stopPlayback();
  ttsMessage.value = "正在朗读…";

  const audio = new Audio(`${import.meta.env.BASE_URL}audio/${scenario.id}/${audioName}.mp3`);
  let fallbackStarted = false;
  activeAudio = audio;
  audio.onended = () => {
    if (activeAudio === audio) activeAudio = undefined;
    ttsMessage.value = "";
  };
  const fallback = () => {
    if (fallbackStarted || activeAudio !== audio) return;
    fallbackStarted = true;
    activeAudio = undefined;
    speakWithBrowser(text);
  };
  audio.onerror = fallback;
  void audio.play().catch(fallback);
}

function choiceClasses(option: string) {
  if (!submitted.value) {
    return selectedAnswer.value === option ? "border-ink bg-ink text-white" : "";
  }

  const exercise = currentExercise.value;
  if (!exercise || !isChoiceExercise(exercise)) return "";
  if (option === exercise.correctAnswer) return "border-success bg-success-soft text-success";
  if (option === selectedAnswer.value) return "border-error bg-error-soft text-error";
  return "opacity-55";
}
</script>

<template>
  <OnboardingView
    v-if="needsOnboarding || selectedSettings"
    :mode="storedPreferences && selectedSettings ? 'settings' : 'onboarding'"
    :initial-preferences="preferences"
  />
  <ProgressView v-else-if="selectedProgress" />
  <ReadingView v-else-if="selectedReading" :reading="selectedReading" />
  <WordLibraryView v-else-if="selectedWords" :word="selectedWord" />
  <main v-else class="min-h-svh bg-paper px-4 py-5 sm:px-6 sm:py-8">
    <div class="mx-auto flex min-h-[calc(100svh-2.5rem)] max-w-2xl flex-col sm:min-h-[calc(100svh-4rem)]">
      <section
        v-if="restoringProgress"
        class="flex flex-1 flex-col justify-center py-12"
        role="status"
      >
        <p class="eyebrow">本地进度</p>
        <p class="mt-4 text-2xl font-semibold">正在恢复学习进度…</p>
      </section>

      <template v-else>
        <header v-if="reviewing || !isIntro" class="mb-8 flex items-center gap-4" aria-label="学习进度">
        <button
          v-if="!reviewing && !isDone"
          class="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition hover:border-ink"
          type="button"
          aria-label="返回上一步"
          @click="goBack"
        >
          <ArrowLeft :size="19" aria-hidden="true" />
        </button>
        <div class="flex-1">
          <div class="mb-2 flex items-center justify-between text-xs font-semibold text-muted">
            <span>{{ reviewing ? "今日复习" : scenario.titleZh }}</span>
            <span>{{ reviewing ? reviewProgressLabel : progressLabel }}</span>
          </div>
          <div class="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
            <div
              class="h-full rounded-full bg-accent transition-[width] duration-300"
              :style="{ width: `${reviewing ? reviewProgressPercent : progressPercent}%` }"
            />
          </div>
        </div>
        </header>

        <nav
          v-if="!reviewing"
          class="mb-6 flex flex-wrap gap-2"
          aria-label="选择学习场景"
        >
          <a
            v-for="item in publishedScenarios"
            :key="item.id"
            :href="`?scenario=${item.id}`"
            class="inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            :class="item.id === scenario.id ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:border-ink'"
            :aria-current="item.id === scenario.id ? 'page' : undefined"
          >
            {{ item.titleZh }}
          </a>
        </nav>

        <nav
          v-if="!reviewing"
          class="mb-6 flex flex-wrap gap-2"
          aria-label="选择微阅读"
        >
          <a
            v-for="item in publishedReadings"
            :key="item.id"
            :href="`?reading=${item.id}`"
            class="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold transition hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            微阅读 · {{ item.titleZh }}
          </a>
        </nav>

        <p
          v-if="progressMessage"
          class="mb-6 rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
          role="status"
        >
          {{ progressMessage }}
        </p>

        <p
          v-if="reviewMessage"
          class="mb-6 rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
          role="status"
        >
          {{ reviewMessage }}
        </p>

        <p
          v-if="reviewQueueMessage"
          class="mb-6 rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
          role="status"
        >
          {{ reviewQueueMessage }}
        </p>

        <p
          v-if="dailySessionMessage"
          class="mb-6 rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
          role="status"
        >
          {{ dailySessionMessage }}
        </p>

        <p
          v-if="contentFeedbackMessage"
          class="mb-6 rounded-2xl bg-success-soft px-4 py-3 text-sm leading-6 text-success"
          role="status"
        >
          {{ contentFeedbackMessage }}
        </p>

        <p
          v-if="attemptMessage"
          class="mb-6 rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
          role="status"
        >
          {{ attemptMessage }}
        </p>

        <section v-if="reviewing" class="flex flex-1 flex-col justify-center py-8">
          <template v-if="reviewFinished">
            <div class="grid size-16 place-items-center rounded-full bg-success-soft text-success">
              <CircleCheck :size="32" aria-hidden="true" />
            </div>
            <p class="eyebrow mt-8">今日复习完成</p>
            <h1 class="mt-4 text-5xl leading-[1.05] font-semibold tracking-[-0.045em] sm:text-6xl">
              到期表达已经处理完了。
            </h1>
            <p class="mt-6 max-w-lg text-lg leading-8 text-muted">
              下一次复习日期已根据你的选择安排。
            </p>
            <button class="primary-button mt-10 sm:max-w-xs" type="button" @click="finishReview">
              返回场景
              <ArrowRight :size="19" aria-hidden="true" />
            </button>
          </template>

          <template v-else-if="currentReviewExpression">
            <p class="eyebrow">核心表达 · 第 {{ currentReview.card.box }} 盒</p>
            <h1
              class="sentence-type mt-6 text-4xl leading-tight sm:text-5xl"
              lang="en"
            >
              {{ currentReviewExpression.text }}
            </h1>
            <p class="mt-5 text-sm leading-6 text-muted">
              先回想它的意思，再查看中文。
            </p>

            <button
              v-if="!reviewRevealed"
              class="secondary-button mt-10 sm:max-w-xs"
              type="button"
              @click="reviewRevealed = true"
            >
              <Eye :size="18" aria-hidden="true" />
              显示中文
            </button>

            <div v-else class="mt-10 border-y border-line py-7">
              <p class="text-xl leading-8" lang="zh-CN">{{ currentReviewExpression.textZh }}</p>
              <p class="mt-6 text-sm font-semibold text-muted">这次感觉如何？</p>
              <div class="mt-4 grid gap-3 sm:grid-cols-3">
                <button
                  class="secondary-button"
                  type="button"
                  :disabled="reviewSaving"
                  @click="gradeReview('again')"
                >
                  再练一次
                </button>
                <button
                  class="secondary-button"
                  type="button"
                  :disabled="reviewSaving"
                  @click="gradeReview('hard')"
                >
                  有点难
                </button>
                <button
                  class="primary-button"
                  type="button"
                  :disabled="reviewSaving"
                  @click="gradeReview('good')"
                >
                  记住了
                </button>
              </div>
              <ContentFeedback
                :key="`review-feedback:${currentReview.card.id}`"
                :target="expressionFeedbackTarget(
                  currentReview.card.scenarioId,
                  currentReview.card.contentVersion,
                  currentReview.card.expressionId,
                )"
                @loaded="handleExpressionFeedback"
                @saved="handleExpressionFeedback"
                @removed="removeReportedExpression"
              />
            </div>
          </template>
        </section>

        <Transition v-else name="step" mode="out-in">
        <section v-if="isIntro" key="intro" class="flex flex-1 flex-col justify-between py-3">
          <div>
            <p class="eyebrow">{{ dailySession ? "今日任务" : "Basic English · 场景学习" }}</p>
            <h1 class="mt-5 max-w-xl text-5xl leading-[1.02] font-semibold tracking-[-0.045em] text-ink sm:text-6xl">
              {{ scenario.titleZh }}
            </h1>
            <p class="mt-6 max-w-lg text-lg leading-8 text-muted">
              {{ scenario.realTaskZh }}
            </p>

            <div v-if="dailySession" class="mt-8 rounded-2xl border border-line bg-surface px-5 py-4">
              <p class="flex items-center gap-2 text-sm font-semibold">
                <CircleCheck
                  v-if="dailySessionCompleted"
                  :size="17"
                  class="text-success"
                  aria-hidden="true"
                />
                {{ dailySessionCompleted ? "今日任务已完成" : `今天约 ${preferences.dailyMinutes} 分钟` }}
              </p>
              <p class="mt-2 text-sm leading-6 text-muted">
                {{ scheduledReviewCount }} 张到期复习 ·
                {{ dailyReading ? "1 篇微阅读" : `${dailyNewItems.length} 条新表达` }}；今天重新打开时任务不变。
              </p>
              <p v-if="scheduledReviewCount" class="mt-2 text-sm leading-6 text-muted">
                到期卡中如有近期仍未解决的困难，会优先安排。
              </p>
              <p class="mt-2 text-sm leading-6 text-muted">
                {{
                  dailySessionEmpty
                    ? "今天暂无需要完成的任务，可以自由复习。"
                    : `已完成 ${dailyCompletedCount} / ${dailyTaskCount} 项。`
                }}
              </p>
              <p v-if="dailyReading" class="mt-2 text-sm leading-6 text-muted">
                今日微阅读：{{ dailyReading.titleZh }}
              </p>
              <p v-if="dailyNewScenario" class="mt-2 text-sm leading-6 text-muted">
                今日新学场景：{{ dailyNewScenario.titleZh }}
              </p>
            </div>
          </div>

          <div class="my-12 border-y border-line py-6">
            <div class="grid gap-6 sm:grid-cols-2">
              <div>
                <p class="text-xs font-bold tracking-wider text-muted uppercase">本课句型</p>
                <p class="sentence-type mt-2 text-2xl leading-snug" lang="en">
                  {{ scenario.corePattern.pattern }}
                </p>
                <p class="mt-2 text-sm leading-6 text-muted">
                  {{ scenario.corePattern.explanationZh }}
                </p>
              </div>
              <div>
                <p class="text-xs font-bold tracking-wider text-muted uppercase">学习内容</p>
                <p class="mt-2 text-base font-semibold">
                  1 段完整对话 · {{ exercises.length }} 项练习
                </p>
                <p class="mt-2 text-sm leading-6 text-muted">
                  目标词：{{ targetWordsLabel }}
                </p>
              </div>
            </div>
          </div>

          <div>
            <p class="mb-4 flex items-center gap-2 text-sm text-muted">
              <CircleCheck :size="17" class="text-success" aria-hidden="true" />
              AI 辅助生成，六项独立审核通过
            </p>
            <button
              v-if="remainingReviewCards.length"
              class="primary-button mb-3 sm:max-w-xs"
              type="button"
              @click="startReview"
            >
              先复习 {{ remainingReviewCards.length }} 张
              <ArrowRight :size="19" aria-hidden="true" />
            </button>
            <a
              v-if="dailyReading"
              class="primary-button sm:max-w-xs"
              :href="`?reading=${dailyReading.id}`"
            >
              {{ dailyReadingItem?.completedAt ? "重新阅读今日内容" : "阅读今日内容" }}
              <ArrowRight :size="19" aria-hidden="true" />
            </a>
            <a
              v-else-if="dailyNewScenario && dailyNewScenario.id !== scenario.id"
              class="primary-button sm:max-w-xs"
              :href="`?scenario=${dailyNewScenario.id}`"
            >
              学习今日场景
              <ArrowRight :size="19" aria-hidden="true" />
            </a>
            <button
              v-else
              :class="remainingReviewCards.length ? 'secondary-button' : 'primary-button'"
              class="sm:max-w-xs"
              type="button"
              @click="start"
            >
              {{ dailySessionCompleted || dailySessionEmpty ? "自由复习本场景" : "开始学习" }}
              <ArrowRight :size="19" aria-hidden="true" />
            </button>
            <a class="secondary-button mt-3 sm:max-w-xs" href="?view=progress">
              查看学习进度
            </a>
            <a class="secondary-button mt-3 sm:max-w-xs" href="?view=words">
              浏览基础词库
            </a>
          </div>
        </section>

        <section v-else-if="isDialogue" key="dialogue" class="flex flex-1 flex-col">
          <div>
            <p class="eyebrow">完整对话 · {{ scenario.dialogue.length }} 句</p>
            <h1 class="mt-4 text-4xl leading-tight font-semibold tracking-[-0.04em] sm:text-5xl">
              先听懂对话的节奏
            </h1>
            <p class="mt-3 text-sm leading-6 text-muted">点击任意一句，查看中文、句型并听发音。</p>
          </div>

          <ol class="my-9 space-y-5 sm:my-12" :aria-label="`${scenario.titleZh}完整对话`">
            <li
              v-for="turn in scenario.dialogue"
              :key="turn.id"
              class="flex flex-col"
              :class="turn.speaker === 'learner' ? 'items-end' : 'items-start'"
            >
              <button
                class="dialogue-line group"
                :class="[
                  turn.speaker === 'learner' ? 'dialogue-line-learner' : 'dialogue-line-partner',
                  selectedExpressionId === turn.expressionId ? 'dialogue-line-selected' : '',
                ]"
                type="button"
                :aria-expanded="selectedExpressionId === turn.expressionId"
                @click="selectExpression(turn.expressionId)"
              >
                <span
                  class="text-[0.68rem] font-bold tracking-[0.14em] uppercase"
                  :class="turn.speaker === 'learner' ? 'text-white/60' : 'text-muted'"
                >
                  {{ turn.speaker === "learner" ? "你" : "对方" }}
                </span>
                <span class="sentence-type mt-1.5 block text-xl leading-snug sm:text-2xl" lang="en">
                  {{ expressionById.get(turn.expressionId)?.text }}
                </span>
              </button>

              <Transition name="reveal">
                <div
                  v-if="selectedExpressionId === turn.expressionId && selectedExpression"
                  class="mt-3 w-full border-l-2 border-accent py-1 pl-4 sm:w-[92%]"
                >
                  <div class="flex items-center justify-between gap-4">
                    <p class="text-sm font-semibold text-muted">{{ selectedExpression.level }} · 句子精学</p>
                    <button
                      class="icon-button"
                      type="button"
                      aria-label="播放当前英文"
                      @click.stop="speak(selectedExpression.text, selectedExpression.id)"
                    >
                      <Volume2 :size="18" aria-hidden="true" />
                    </button>
                  </div>

                  <button
                    class="mt-3 inline-flex min-h-10 items-center gap-2 text-sm font-semibold"
                    type="button"
                    @click.stop="translationShown = !translationShown"
                  >
                    <component :is="translationShown ? EyeOff : Eye" :size="17" aria-hidden="true" />
                    {{ translationShown ? "隐藏中文" : "显示中文" }}
                  </button>

                  <Transition name="reveal">
                    <div v-if="translationShown" class="pb-2">
                      <p class="text-base leading-7" lang="zh-CN">{{ selectedExpression.textZh }}</p>
                      <p class="mt-1 text-sm leading-6 text-muted">
                        {{ selectedExpression.grammarPoints.join(" · ") }}
                      </p>
                    </div>
                  </Transition>

                  <p v-if="ttsMessage" class="mt-2 text-sm text-muted" role="status">
                    {{ ttsMessage }}
                  </p>
                  <ContentFeedback
                    :key="`expression-feedback:${selectedExpression.id}`"
                    :target="expressionFeedbackTarget(
                      scenario.id,
                      scenario.contentVersion,
                      selectedExpression.id,
                    )"
                    @loaded="handleExpressionFeedback"
                    @saved="handleExpressionFeedback"
                    @removed="removeReportedExpression"
                  />
                </div>
              </Transition>
            </li>
          </ol>

          <button class="primary-button" type="button" @click="advance">
            开始练习
            <ArrowRight :size="19" aria-hidden="true" />
          </button>
        </section>

        <section
          v-else-if="currentExercise"
          :key="currentExercise.id"
          class="flex flex-1 flex-col"
        >
          <div>
            <p class="eyebrow">练习 {{ exerciseNumber }} / {{ exercises.length }}</p>
            <h2 class="mt-4 text-3xl leading-tight font-semibold tracking-[-0.03em] sm:text-4xl">
              {{ currentExercise.promptZh }}
            </h2>
            <p class="mt-3 text-sm leading-6 text-muted" lang="en">{{ currentExercise.prompt }}</p>
          </div>

          <div class="my-auto py-9 sm:py-12">
            <div v-if="isChoiceExercise(currentExercise)" class="space-y-3">
              <button
                v-if="currentExercise.type === 'listening_choice'"
                class="secondary-button mb-5"
                type="button"
                @click="speak(currentExercise.text, currentExercise.audioName)"
              >
                <Volume2 :size="18" aria-hidden="true" />
                播放英文
              </button>
              <p
                v-if="currentExercise.type === 'listening_choice' && ttsMessage"
                class="mb-5 text-sm leading-6 text-muted"
                role="status"
              >
                {{ ttsMessage }}
              </p>
              <button
                v-for="option in currentExercise.options"
                :key="option"
                type="button"
                class="choice-button"
                :class="choiceClasses(option)"
                :disabled="submitted"
                @click="selectedAnswer = option"
              >
                <span :lang="currentExercise.type === 'listening_choice' ? 'zh-CN' : 'en'">
                  {{ option }}
                </span>
                <Check
                  v-if="selectedAnswer === option || (submitted && option === currentExercise.correctAnswer)"
                  :size="19"
                  aria-hidden="true"
                />
              </button>
            </div>

            <div v-else-if="currentExercise.type === 'fill_blank'">
              <p class="sentence-type mb-7 text-4xl leading-tight sm:text-5xl" lang="en">
                {{ currentExercise.text }}
              </p>
              <label class="block text-sm font-semibold" for="fill-answer">填写缺少的英文单词</label>
              <input
                id="fill-answer"
                v-model="fillAnswer"
                class="mt-3 min-h-13 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-lg transition focus:border-ink"
                :class="submitted ? (answerIsCorrect ? 'border-success' : 'border-error') : ''"
                type="text"
                inputmode="text"
                autocomplete="off"
                autocapitalize="none"
                :disabled="submitted"
                @keyup.enter="submitAnswer"
              />
            </div>

            <div v-else class="border-y border-line py-7">
              <Transition name="reveal" mode="out-in">
                <div
                  v-if="currentExercise.mode === 'read_aloud' || outputCompleted"
                  :key="outputCompleted ? 'answer' : 'reading'"
                >
                  <p v-if="currentExercise.mode === 'situational_response'" class="eyebrow mb-3">
                    参考表达
                  </p>
                  <p class="sentence-type text-3xl leading-snug sm:text-4xl" lang="en">
                    {{ currentExercise.sampleAnswer }}
                  </p>
                </div>
                <p v-else key="prompt" class="text-lg leading-8">
                  先用英文介绍自己，不确定也可以先说出会的部分。
                </p>
              </Transition>
              <button
                v-if="currentExercise.mode === 'read_aloud'"
                class="secondary-button mt-6"
                type="button"
                @click="speak(currentExercise.sampleAnswer, currentExercise.id)"
              >
                <Volume2 :size="18" aria-hidden="true" />
                先听一遍
              </button>
              <p class="mt-5 text-sm leading-6 text-muted">
                {{
                  currentExercise.mode === "read_aloud"
                    ? "请跟着读一遍。本版只记录完成，不评价发音。"
                    : outputCompleted
                      ? "这是参考表达，不要求逐字相同。"
                      : "完成后再查看参考表达。"
                }}
              </p>
              <button
                class="secondary-button mt-5"
                type="button"
                :disabled="outputCompleted"
                @click="completeOutput"
              >
                <Check :size="18" aria-hidden="true" />
                {{
                  outputCompleted
                    ? "已完成"
                    : currentExercise.mode === "read_aloud"
                      ? "我已朗读"
                      : "我已尝试回答"
                }}
              </button>
              <p v-if="ttsMessage" class="mt-4 text-sm text-muted" role="status">
                {{ ttsMessage }}
              </p>
            </div>

            <div
              v-if="submitted"
              class="mt-6 rounded-2xl px-4 py-3 text-sm leading-6"
              :class="answerIsCorrect ? 'bg-success-soft text-success' : 'bg-error-soft text-error'"
              role="status"
            >
              <strong>{{ answerIsCorrect ? "回答正确。" : "再看一下正确答案。" }}</strong>
              <span
                v-if="!answerIsCorrect && currentExercise.type !== 'output'"
                :lang="currentExercise.type === 'listening_choice' ? 'zh-CN' : 'en'"
              >
                正确答案：{{ currentExercise.correctAnswer }}
              </span>
            </div>

            <ContentFeedback
              :target="{
                collectionType: 'scenario',
                collectionId: scenario.id,
                contentVersion: scenario.contentVersion,
                contentType: 'exercise',
                contentId: currentExercise.id,
              }"
              @loaded="handleExerciseFeedback(currentExercise.id)"
              @saved="handleExerciseFeedback(currentExercise.id)"
            />
          </div>

          <button
            v-if="!canAdvance && currentExercise.type !== 'output'"
            class="primary-button"
            type="button"
            :disabled="
              isChoiceExercise(currentExercise)
                ? !selectedAnswer
                : !fillAnswer.trim()
            "
            @click="submitAnswer"
          >
            检查答案
          </button>
          <button v-else class="primary-button" type="button" :disabled="!canAdvance" @click="advance">
            {{ exerciseNumber === exercises.length ? "完成学习" : "下一项" }}
            <ArrowRight :size="19" aria-hidden="true" />
          </button>
        </section>

        <section v-else key="done" class="flex flex-1 flex-col justify-center py-8">
          <div class="grid size-16 place-items-center rounded-full bg-success-soft text-success">
            <CircleCheck :size="32" aria-hidden="true" />
          </div>
          <p class="eyebrow mt-8">场景学习完成</p>
          <h1 class="mt-4 text-5xl leading-[1.05] font-semibold tracking-[-0.045em] sm:text-6xl">
            你完成了“{{ scenario.titleZh }}”场景的基础表达。
          </h1>
          <p class="mt-6 max-w-lg text-lg leading-8 text-muted">
            你听读了完整对话，并完成理解、填空、朗读、情境回应和听辨练习。
          </p>
          <div class="mt-10 border-y border-line py-6">
            <p class="text-sm font-semibold text-muted">本课核心句型</p>
            <p class="sentence-type mt-2 text-2xl" lang="en">{{ scenario.corePattern.pattern }}</p>
          </div>
          <button
            v-if="remainingReviewCards.length"
            class="primary-button mt-10 sm:max-w-xs"
            type="button"
            @click="startReview"
          >
            开始今日复习 · {{ remainingReviewCards.length }} 张
            <ArrowRight :size="19" aria-hidden="true" />
          </button>
          <button
            :class="remainingReviewCards.length ? 'secondary-button mt-3' : 'primary-button mt-10'"
            class="sm:max-w-xs"
            type="button"
            @click="restart"
          >
            <RotateCcw :size="18" aria-hidden="true" />
            重新学习
          </button>
        </section>
        </Transition>
      </template>
    </div>
  </main>
  <PwaStatus />
</template>
