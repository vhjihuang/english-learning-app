<script setup lang="ts">
import { ArrowLeft, ArrowRight, Check, Search } from "@lucide/vue";
import { computed, ref } from "vue";

import {
  publishedWordContentById,
  type WordRecord,
  wordCategories,
  words,
} from "../content/word-library.ts";
import { answersMatch } from "../learning/answers.ts";

const props = defineProps<{ word?: WordRecord }>();

const query = ref("");
const selectedCategory = ref("");
const answer = ref("");
const submitted = ref(false);
const content = computed(() => props.word
  ? publishedWordContentById.get(props.word.id)
  : undefined);
const answerIsCorrect = computed(() => Boolean(
  content.value && answersMatch(answer.value, content.value.exercise.correctAnswer),
));
const filteredWords = computed(() => {
  const normalizedQuery = query.value.trim().toLocaleLowerCase();
  return words.filter((word) => (
    (!selectedCategory.value || word.category === selectedCategory.value)
    && (!normalizedQuery
      || word.word.toLocaleLowerCase().includes(normalizedQuery)
      || word.cn.toLocaleLowerCase().includes(normalizedQuery))
  ));
});

function submitAnswer() {
  if (answer.value.trim()) submitted.value = true;
}
</script>

<template>
  <main class="min-h-svh bg-paper px-4 py-5 sm:px-6 sm:py-8">
    <div class="mx-auto max-w-2xl">
      <template v-if="word">
        <header class="flex items-center gap-4">
          <a
            class="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition hover:border-ink"
            href="?view=words"
            aria-label="返回基础词库"
          >
            <ArrowLeft :size="19" aria-hidden="true" />
          </a>
          <div>
            <p class="eyebrow">Basic English 850</p>
            <h1 class="mt-2 text-4xl font-semibold tracking-[-0.04em]" lang="en">{{ word.word }}</h1>
          </div>
        </header>

        <section class="mt-10 border-y border-line py-7">
          <p class="text-sm font-semibold text-muted">{{ word.pos.join(" · ") }}</p>
          <p class="mt-3 text-sm leading-6 text-muted">
            美 {{ word.phonetic_us }} · 英 {{ word.phonetic_uk }}
          </p>
          <p class="mt-5 text-xl leading-8" lang="zh-CN">{{ word.cn }}</p>
        </section>

        <section v-if="content" class="py-10">
          <div class="flex items-center justify-between gap-4">
            <p class="eyebrow">已审核基础例句</p>
            <span class="rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success">
              {{ content.example.level }}
            </span>
          </div>
          <p class="sentence-type mt-5 text-4xl leading-tight sm:text-5xl" lang="en">
            {{ content.example.text }}
          </p>
          <p class="mt-4 text-lg leading-8" lang="zh-CN">{{ content.example.textZh }}</p>
          <p class="mt-4 text-sm leading-6 text-muted">{{ content.example.levelReason }}</p>

          <form class="mt-10 rounded-2xl border border-line bg-surface p-5" @submit.prevent="submitAnswer">
            <p class="text-sm font-semibold">填空练习</p>
            <p class="mt-2 text-sm leading-6 text-muted">{{ content.exercise.promptZh }}</p>
            <p class="sentence-type mt-6 text-3xl leading-tight" lang="en">
              {{ content.exercise.text }}
            </p>
            <label class="mt-6 block text-sm font-semibold" :for="`${word.id}-answer`">
              填写缺少的英文单词
            </label>
            <input
              :id="`${word.id}-answer`"
              v-model="answer"
              class="mt-3 min-h-13 w-full rounded-2xl border border-line bg-paper px-4 py-3 text-lg transition focus:border-ink"
              type="text"
              autocomplete="off"
              autocapitalize="none"
              :disabled="submitted"
            />
            <button
              v-if="!submitted"
              class="primary-button mt-4 sm:max-w-xs"
              type="submit"
              :disabled="!answer.trim()"
            >
              检查答案
            </button>
            <div
              v-else
              class="mt-4 rounded-2xl px-4 py-3 text-sm leading-6"
              :class="answerIsCorrect ? 'bg-success-soft text-success' : 'bg-error-soft text-error'"
              role="status"
            >
              <strong>{{ answerIsCorrect ? "回答正确。" : "再看一下正确答案。" }}</strong>
              <span v-if="!answerIsCorrect" lang="en">
                正确答案：{{ content.exercise.correctAnswer }}
              </span>
            </div>
          </form>
        </section>

        <section v-else class="py-16">
          <p class="text-2xl font-semibold">例句和练习正在准备中</p>
          <p class="mt-4 leading-7 text-muted">
            当前只展示词库资料；未经发布审核的内容不会出现在这里。
          </p>
        </section>
      </template>

      <template v-else>
        <header class="flex items-center gap-4">
          <a
            class="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition hover:border-ink"
            href="?scenario=dining"
            aria-label="返回今日任务"
          >
            <ArrowLeft :size="19" aria-hidden="true" />
          </a>
          <div>
            <p class="eyebrow">完整基础范围</p>
            <h1 class="mt-2 text-4xl font-semibold tracking-[-0.04em]">基础词库</h1>
          </div>
        </header>

        <p class="mt-6 leading-7 text-muted">
          共 850 个 Basic English 词；目前 {{ publishedWordContentById.size }} 个词已有已审核例句和练习。
        </p>

        <div class="mt-8 grid gap-3 sm:grid-cols-[1fr_auto]">
          <label class="relative block">
            <span class="sr-only">搜索英文或中文</span>
            <Search class="pointer-events-none absolute top-3.5 left-4 text-muted" :size="19" aria-hidden="true" />
            <input
              v-model="query"
              class="min-h-12 w-full rounded-2xl border border-line bg-surface py-3 pr-4 pl-11"
              type="search"
              placeholder="搜索英文或中文"
              autocomplete="off"
            />
          </label>
          <label>
            <span class="sr-only">按分类筛选</span>
            <select
              v-model="selectedCategory"
              class="min-h-12 w-full rounded-2xl border border-line bg-surface px-4 sm:w-auto"
            >
              <option value="">全部分类</option>
              <option v-for="category in wordCategories" :key="category.id" :value="category.id">
                {{ category.name_cn }}（{{ category.count }}）
              </option>
            </select>
          </label>
        </div>

        <p class="mt-5 text-sm text-muted" role="status">找到 {{ filteredWords.length }} 个词</p>
        <ul v-if="filteredWords.length" class="mt-5 divide-y divide-line border-y border-line">
          <li v-for="item in filteredWords" :key="item.id">
            <a
              class="flex min-h-18 items-center justify-between gap-4 py-4 transition hover:text-accent-dark"
              :href="`?word=${item.id}`"
            >
              <span class="min-w-0">
                <span class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <strong class="sentence-type text-2xl" lang="en">{{ item.word }}</strong>
                  <span class="text-xs font-semibold text-muted">{{ item.pos.join(" · ") }}</span>
                </span>
                <span class="mt-1 block truncate text-sm text-muted" lang="zh-CN">{{ item.cn }}</span>
                <span
                  v-if="publishedWordContentById.has(item.id)"
                  class="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-success"
                >
                  <Check :size="14" aria-hidden="true" /> 已有例句
                </span>
              </span>
              <ArrowRight class="shrink-0" :size="19" aria-hidden="true" />
            </a>
          </li>
        </ul>
        <p v-else class="mt-8 rounded-2xl border border-line bg-surface p-5 text-muted">
          没有匹配的词，请尝试其他关键词或分类。
        </p>
      </template>
    </div>
  </main>
</template>
