# 系统架构

## 1. 架构原则

- **内容先于 AI**：已审核内容是主路径，AI 是候选内容和辅助解释的生产工具。
- **本地优先、可迁移**：匿名用户可学习；注册后可将进度迁移到账号。
- **异步处理重任务**：PDF 解析和 AI 内容加工不可阻塞上传请求。
- **可追溯**：学习内容、题目、译文与 AI 结果都保留来源、版本和审核状态。
- **最小化隐私暴露**：用户材料和模型调用仅在必要范围内处理。
- **单人可维护**：不为假设中的规模拆分服务；MVP 只有静态应用，后端阶段也保持单机、单实例和一个代码仓库。
- **静态优先**：MVP 不依赖 API、数据库或运行时 AI，内容与应用一起版本化发布。

## 1.1 已确定的技术决策

| 领域 | 选择 | 说明 |
|---|---|---|
| MVP 运行形态 | Vue 静态应用 + IndexedDB | 可免费部署，运行时不依赖 LLM 或服务端。 |
| 前端界面 | Tailwind CSS v4 + Lucide | 使用少量项目组件，不引入完整 UI 组件库；需要复杂无障碍部件时再评估 Reka UI。 |
| Web API（可选） | Hono + Node.js | 只有账号、同步或 PDF 需要时启用。 |
| 数据库（可选） | PostgreSQL + Drizzle ORM | 启用后端时使用版本化迁移。 |
| 校验 | Zod；后端阶段再加 Hono Zod Validator | IndexedDB、内容包、LLM 结构化输出和未来 API 共用 schema。 |
| 认证 | Better Auth（后续阶段） | 采用 Drizzle Adapter 和 Cookie Session；MVP 先使用匿名本地模式。 |
| 语音 | Kokoro ONNX 离线生成 MP3；Web Speech API 兜底 | 模型只在开发环境运行，浏览器和部署环境只加载静态文件。 |
| 后台任务 | API 包中的独立命令 + PostgreSQL 任务表 | 不维护独立服务代码；仅在真实需要时再引入队列。 |
| 离线能力 | 构建期资源指纹 + 原生 Service Worker | Node 标准库按生产产物生成缓存版本；首次成功加载后缓存应用壳、清单、图标与静态语音。 |
| 前端服务端状态（可选） | TanStack Query for Vue | 只有启用 API 后才加入，避免 MVP 的无效依赖。 |
| 测试 | Vitest + Playwright | MVP 覆盖学习规则、内容 schema、离线缓存与浏览器主路径。 |

匿名 MVP 的学习状态存储在 IndexedDB，非敏感的每日时间、起始兴趣和时区偏好存储在 LocalStorage，公共内容随静态构建发布。内容与 `DailySession` 等模型先在单包 `src` 中定义；出现第二个真实运行单元后再抽取共享包。账号阶段才持久化到 PostgreSQL。详细规则见 [学习与复习规则](LEARNING-RULES.md)。

## 2. 逻辑架构图

```mermaid
flowchart TB
  subgraph Build["开发阶段 · 不随应用运行"]
    Spec["850 词 + 场景规格 + Schema"]
    Gen["离线生成与独立 AI 审核脚本"]
    Check["Zod / 去重 / 覆盖率 / 题目校验"]
    LLM["LLM API"]
    Pack["版本化 JSON 内容包"]
    Voice["Kokoro ONNX 离线生成"]
    Audio["静态 MP3 语音包"]
    Spec --> Gen
    Gen --> LLM
    LLM --> Gen
    Gen --> Check
    Check --> Pack
    Pack --> Voice
    Voice --> Audio
  end

  subgraph Client["静态 MVP · Vue 3 PWA"]
    UI["学习页面"]
    Store["Pinia 状态"]
    Local[("IndexedDB 本地进度")]
    Cache["Service Worker 缓存"]
    TTS["静态语音 + 浏览器兜底"]
    Pack --> Cache
    Audio --> Cache
    Cache --> UI
    UI --> Store
    Store --> Local
    UI --> TTS
  end

  subgraph Online["后续可选在线能力"]
    API["Hono / Node.js"]
    Auth["Better Auth（账号阶段）\n与匿名迁移"]
    DB[("PostgreSQL")]
    PDF["PDF / 私有内容任务"]
    API --> Auth
    Auth --> DB
    API --> PDF
    PDF --> DB
  end

  UI -. "仅启用在线功能后" .-> API
```

## 3. 核心数据模型

### 3.1 静态 MVP

```mermaid
erDiagram
  CATEGORY ||--o{ WORD : contains
  SENTENCE ||--o{ SENTENCE_WORD : maps
  WORD ||--o{ SENTENCE_WORD : appears_in
  DAILY_SESSION ||--o{ DAILY_ITEM : contains
  SENTENCE ||--o{ DAILY_ITEM : scheduled_as
  SENTENCE ||--o{ REVIEW_CARD : schedules
  READING ||--o{ READING_SEGMENT : contains
  READING ||--o{ DAILY_ITEM : scheduled_as
  REVIEW_CARD ||--o{ REVIEW_LOG : records
```

| 实体 | 关键字段 | 存储与说明 |
|---|---|---|
| `Word` | word、pos、phonetics、cn、category | 静态 JSON；850 词基础数据，保留导入版本。 |
| `Sentence` | text、text_zh、level、source、rights、review_status | 静态 JSON；学习内容的最小单元。 |
| `SentenceWord` | sentence_id、word_id、offset、is_target | 静态 JSON；解决一句多词关联。 |
| `Reading` | content_version、level、linked_scenario_ids、target_words、review_status | 静态 JSON；60–90 词的版本化微阅读内容包。 |
| `ReadingSegment` | reading_id、text、text_zh、target_words、order | 静态 JSON；逐段展示、翻译和朗读，不重复存储全文。 |
| `ReadingProgress` | reading_id、content_version、position、completed_exercise_ids、completed_at | IndexedDB；独立恢复阅读位置，不混入场景进度。 |
| `ScenarioProgress` | scenario_id、content_version、position、completed_exercise_ids、completed_at | IndexedDB；恢复场景位置并保留已完成练习，内容版本变化时使用新记录。 |
| `DailySession` | local_date、timezone、created_at、completed_at | IndexedDB；同日任务稳定，全部已分配项目完成后才记录完成时间。 |
| `DailyItem` | kind、content_version、scenario_id/expression_id 或 reading_id、completed_at | IndexedDB；用联合类型表示复习、新表达或微阅读，不为阅读伪造表达关联；完成写入幂等。 |
| `ReviewCard` | scenario_id、expression_id、content_version、box、next_review_date、last_reviewed_at | IndexedDB；完成场景时按表达幂等创建，保存五盒状态和当地到期日期。 |
| `ReviewLog` | review_card_id、grade、reviewed_at、previous_box、next_box、previous_next_review_date、next_review_date | IndexedDB；与复习卡在同一事务写入，保留可审计的评分与调度变化。 |
| `LearningPreferences` | goal、daily_minutes、interest、timezone、completed_at | LocalStorage；仅保存非敏感偏好，Zod 校验失败时回到入门设置。 |
| `ContentFeedback` | collection_type/id、content_version、content_type/id、category、note、status、timestamps | IndexedDB；保存当前设备的待处理反馈，稳定键避免同版本内容重复记录。 |
| `ExerciseAttempt` | collection_type/id、content_version、exercise_id/type、correct、attempted_at | IndexedDB；记录理解选择、听辨选择和填空的首次提交正误，不保存原始答案。 |
| `LocalLearningSnapshot` | schema_version、exported_at、preferences、data | 用户主动下载的 JSON；导入先完整校验，再以单个 IndexedDB 事务非破坏性合并。 |
| `WordContentBatch` | content_version、word_library_version、generation、review_status、items | 版本化 JSON；候选与 published 目录隔离，每项包含一个基础例句、可还原原句的填空题和可选独立审核。 |
| `WordContentPlan` | id、word_library_version、prompt_version、scope、words | 模型调用前的静态计划；最多 25 词，固定分类和 L0/L1 范围，并排除已经计划、生成或发布的词。 |
| `WordContentGenerationResult` | plan_id、model、prompt_version、items | 供应商无关的语言结果；只接收英文、中文、等级、句型和难度依据，固定 ID、练习和指纹由本地程序生成。 |
| `WordContentReviewResult` | batch_id、review_model、prompt_version、items | 与生成分离的逐词六项审核结果；应用后最高为 `ai_reviewed`。 |
| `PublishedWordContent` | word_library_version、items | 构建期从所有 published 批次生成的扁平静态清单；浏览器只读取该清单，不读取候选目录。 |

### 3.2 后续在线扩展

启用账号和 PDF 后才增加 `User`、`LearningProfile`、`Book` 与 `ProcessingJob`，并为学习记录增加服务端用户归属。MVP 不为这些实体创建数据库表。

## 4. 关键流程

### 4.1 创建每日任务

```mermaid
sequenceDiagram
  participant U as 用户
  participant W as Web
  participant I as IndexedDB

  U->>W: 打开“今日”
  W->>W: 读取偏好并按时区确定自然日
  W->>I: 查询当日 DailySession
  alt 已存在
    I-->>W: 返回既有任务
  else 不存在
    W->>I: 读取到期复习与内容进度
    W->>W: 稳定规则生成今日任务
    W->>I: 写入 DailySession 与 DailyItem
  end
  W-->>U: 展示固定任务
```

任务生成时，每日时长限制新表达上限；IANA 时区同时进入自然日、复习卡创建和评分调度。到期卡读取既有 `ReviewLog`，优先排列最近一次 `good` 之后仍有较多 `again` 或 `hard` 的卡，再写入稳定的 `DailySession`。已存在的同日任务优先返回，不因新增评分、修改偏好或刷新而重写。

本地任务读取反馈集合后，过滤已报告表达的新增与到期复习候选；既有 `DailySession` 中命中的表达按跳过完成。复习卡和日志保留，不做破坏性删除。反馈数据不改变随应用发布的静态内容状态。

复习评分、场景完成或微阅读完成后，Web 在同一个 `DailySession` 记录对应项目的首次完成时间；最后一个项目完成时同时记录会话完成时间。旧会话打开时根据现有复习、场景和阅读进度补齐缺失标记，不另建完成记录表。

进度页通过现有 repository 一次读取 `DailySession`、当前版本的场景/阅读进度和 `ReviewCard`，在客户端生成只读摘要；不新增统计表、图表依赖或重复写入的汇总数据。

场景听辨题在浏览器中由同场景已发布表达确定性派生，复用表达英文、中文、目标词和音频 ID；选项去重且不修改静态内容包。可判分练习提交后异步写入 `ExerciseAttempt`；失败只影响统计，不阻断反馈或进入下一题。薄弱项读取 `ExerciseAttempt` 与既有 `ReviewLog` 后即时聚合，并先排除 `ContentFeedback` 标记的问题内容。

词汇内容先由离线计划命令按规范词库顺序选择最多 25 个未占用词，固定分类、L0/L1 范围和版本化生成提示词；计划文件使用独占写入，避免静默覆盖。离线构建命令读取计划、候选和 published JSON，并使用共享 Zod Schema 校验计划词条元数据、目标词、稳定 ID、生成元数据、单一空位、答案还原和审核状态。构建命令同时生成应用使用的扁平 published 清单和覆盖率报告，并由 `--check` 阻止过期或无效生成物进入构建；浏览器不会导入计划或候选目录。模型供应商只负责产生结构化候选或独立审核结果，不进入浏览器，也不决定内容能否发布。

供应商适配器的生成调用只需输出 `WordContentGenerationResult`；本地物化命令验证它与计划完全一致，并确定性派生稳定 ID、单空位练习和指纹。审核调用另行输出 `WordContentReviewResult`，本地审核命令先完整校验，再用临时文件原子替换 draft 候选。该边界避免模型生成哈希、固定字段或发布状态，也允许后续在不改内容 Schema 的情况下选择云模型或本地模型。密钥只属于未来供应商适配器的本地环境变量。

当前离线适配器通过 Node 原生 `fetch` 调用 localhost Ollama `/api/chat`，把现有 Zod Schema 转为 JSON Schema，并在模型响应后再次用 Zod 校验。生成和审核默认按 5 项分块，所有分块成功后才独占写入指定结果文件；生成输出还必须通过候选物化检查。非 loopback URL、HTTP 失败、超时、非法 JSON、词序错误和目标词形错误均停止流程。生成与审核是不同提示词版本的独立调用并分别记录模型身份；适配器本身不创建 candidate、不修改审核状态，也不发布内容。

本地数据导出通过一个只读事务读取全部学习记录，连同 LocalStorage 偏好组成版本化 JSON 快照，并使用浏览器原生 Blob 下载。导入先校验完整快照，读取现有记录并按稳定键合并，再用单个读写事务写回；不引入压缩、文件服务或运行时 API。偏好在 IndexedDB 合并成功后单独写回 LocalStorage，因此设置写入失败不会破坏学习记录。

PWA Service Worker 不再作为容易失配的固定公共文件维护。Vite 完成生产构建后，Node 标准库脚本根据实际输出计算 SHA-256 缓存版本并生成预缓存清单，包含 HTML、JS、CSS、图标和现有 MP3；新版本激活时删除本应用的旧缓存。新 Worker 等待用户点击“更新并刷新”，避免学习途中自动重载；开发模式禁用注册，并注销旧的本地 Worker。

### 4.2 PDF 内容管线（后续阶段）

```mermaid
sequenceDiagram
  participant U as 用户
  participant A as API
  participant S as 私有存储
  participant J as 任务执行器
  participant L as LLM
  participant D as 数据库

  U->>A: 上传文字型英文 PDF
  A->>S: 保存原文件
  A->>D: 创建 Book 与 ProcessingJob
  A-->>U: 返回处理中状态
  J->>S: 读取文件并提取文本
  J->>J: 清洗、拆句、过滤噪声
  J->>L: 请求候选句、翻译、分级
  L-->>J: 结构化候选内容
  J->>J: 校验、去重、标记审核状态
  J->>D: 保存 Sentence / SentenceWord
  J->>D: 更新 Book 状态
```

## 5. 接口边界

以下接口不属于 MVP，只是启用后端阶段的候选边界：

- `GET /api/words`：词库与分类筛选；
- `GET /api/content`：公开句子、对话或短读；
- `GET /api/today`：获取或创建当日稳定任务；
- `POST /api/learning/complete`：完成学习项；
- `POST /api/reviews/rate`：提交复习评分；
- `POST /api/quiz/generate`：生成或读取缓存题，必须有模板兜底；
- `POST /api/auth/migrate-anonymous`：匿名进度迁移；
- `POST /api/books`、`GET /api/books/:id`、`DELETE /api/books/:id`：后续个人材料流程。

## 6. 安全与可靠性底线

- 上传 API 做大小、页数、MIME、文件签名和速率限制。
- 用户私有服务端写接口做认证、授权、schema 校验和审计日志；MVP 本地学习写入不经过 API。
- MVP 的 AI 只由本地离线脚本调用，不向浏览器发布密钥或原始响应；若未来加入运行时 AI，只能在服务端执行并提供失败回退。
- 删除用户材料时删除原始文件、衍生内容和任务记录。
- 不在日志中记录原始 PDF、认证令牌、提示词密钥或完整敏感输入。

## 7. 部署基线

MVP 优先免费静态托管。若启用在线能力，演示和正式环境再采用单机 Docker Compose：Caddy、Web 静态文件、Hono API 与 PostgreSQL。详细方案见 [本地与免费部署](DEPLOYMENT.md)。
