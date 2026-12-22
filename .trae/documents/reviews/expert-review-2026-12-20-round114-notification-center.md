# Expert review — notification-center（round 114）

> scope = `modules: ["notification-center"]`；评审仓：`fewbie-modules`（模块真源）。报告为该时点快照，写完不改写 findings。
> 编号沿用 devbie 全局台账序列（R114-xx），与本仓 `reviews/expert-review-2026-11-26-round1|2.md` 的局部轮次号不混用。

## 1. 锚点

| 仓                  | 分支 | HEAD       | 工作树  | 角色                                                 |
| ------------------- | ---- | ---------- | ------- | ---------------------------------------------------- |
| fewbie-modules      | dev  | `79a28b6`  | 0 dirty | 模块真源 + CLI 快照源                                |
| nightwatch-frontend | dev  | `3af1cd38` | 0 dirty | 宿主（已装配，live）                                 |
| crewbie-web         | dev  | `7c161f7`  | 0 dirty | 宿主（已装配，live）                                 |
| fewbie-starter      | dev  | `167b47f`  | 0 dirty | **排除**：`src/fewbie/modules/` 不存在，未安装本模块 |

- 评审时间：2026-12-20 05:45 – 06:05（CST）。
- 并行会话：无（四个仓工作树全干净，`git status --porcelain` 为空）。
- 装配一致性：`diff -rq nightwatch-frontend/src/fewbie/modules/notification-center  packages/modules/notification-center` → 仅 `fewbie.module.json`、`test` 两处「Only in」，载荷逐字节一致；crewbie-web 同结论；`devbie/packages/fewbie-cli/registry/notification-center` 快照同样只差 `test`。宿主 `fewbie.lock.json` 的 `registry.commit` = `79a28b611fd0…` = 真源 HEAD，无漂移。

## 2. 范围与方法

- 范围：`notification-center` 的全部载荷（21 个文件，`fewbie.module.json:files` 长度经命令计得）、manifest、模块测试；两个已装配宿主的接线层（`src/components/notification-center-host/**`、`src/fewbie/adapters/notification-center.tsx`）。
- 方法：全文逐文件阅读（载荷 21/21）+ 前端风险域模式扫描（`dangerouslySetInnerHTML`、`window.open`、`router.`、`decodeURIComponent`、`localStorage` 等 6 条正则，模块内零命中）+ 门禁实跑 + 运行时探针。
- 反驳轮：2 次独立代理复核（只移交主张与 `file:line`，不移交主会话推理），5 条核心主张全部判定「成立」，无一条被推翻；分歧为 0，无需主会话裁决。声明：代理与主会话同基础模型，仅部分独立。
- 偏差披露：按 §0.2「只读」未写入 devbie findings 台账，台账行为 §11 的现成条目；评审用的临时探针文件跑完即删（`git status --porcelain` 已回到 0 dirty）。

## 3. 结论摘要

模块本体结构清晰：分层（features / widgets / components）、端口注入、无 fetch、无路由依赖都成立，门禁全绿。问题集中在**「宿主已传入的配置没有贯穿到模块内部」**与**「错误态被空态/静默吞掉」**两类，另外还残留一处 ADR-002 没清完的宿主词汇。

| 维度 | 评分 | 依据                                                                        |
| ---- | ---- | --------------------------------------------------------------------------- |
| 安全 | 通过 | 无 HTML 注入点、无自行导航、链接安全由宿主谓词承担                          |
| 架构 | 良   | 分层与依赖方向正确；`usePolled` 自造轮子但与「不引入 query 库」的契约一致   |
| 契约 | 差   | locale/timeZone 未贯穿（P1）、宿主词汇与硬编码路由残留（P2）                |
| 测试 | 差   | 21 个载荷文件仅 1 个测试文件 / 4 个用例，页面主面在测试环境不可挂载（P2）   |
| 门禁 | 通过 | `check:contract`、`check:types`、`format:check`、shell 测试 4/4 全绿        |
| 治理 | 中   | ADR-002 D1 只清了 `project` 轴；`resolved` / `alert` / `/alert-center` 仍在 |

## 4. P0

无。

## 5. P1

### R114-01（fewbie-modules，P1，live）模块内部的相对时间与 hover 绝对时间忽略 `presentation.locale` / `presentation.timeZone`

- 证据（`file:line`，路径自仓库根起）：
  - 未传参的调用点：`packages/modules/notification-center/features/notification-list/notification-row.tsx:54`、`packages/modules/notification-center/components/notification-presentation/notification-detail.tsx:279`、`packages/modules/notification-center/components/notification-presentation/push-failures.tsx:48`、`packages/modules/notification-center/widgets/notification-center-shell/notification-ticker.tsx:66`。
  - 同一页面里已按 config 渲染的对照点：`notification-detail.tsx:74`、`:228`（`formatTimestamp(..., resolved, "short", timeZone)`）、`:168`、`:277`；列表日头 `features/notification-list/notification-list.tsx:397`（`formatDayLabel(day.label, locale)`）。
  - 组件本身支持这两个 prop：`components/notification-presentation/relative-time.tsx:14-40`。
  - 契约层承诺：`components/notification-presentation/types.ts:105-107`（locale 注释明确写「for relative time and timestamps」）。
- 可达性：任意登录用户；暴露面 live（nightwatch-frontend、crewbie-web 两宿主均已装配）。
- 违反的既有决策：devbie ADR-077 D3「2026-11-24 修订」段——「模块已改为接受可选 `timeZone`，宿主传 `useTimeZone()`…这样模块绝对时间与全站展示时区一致」。两宿主确实传了（`nightwatch-frontend/src/components/notification-center-host/notification-host.tsx:52-55,79-80`；crewbie-web 同形），但 4 个内部调用点把值丢了。
- 运行时证据（executed，环境断言：被测树 `fewbie-modules` HEAD `79a28b6`、0 dirty；容器 `nightwatch-shell`、镜像 `devbie-node:24`；临时探针 `test/zz-probe.test.tsx` 跑完即删）：

```
PROBE navigator.language: en-US
PROBE row html: <time datetime="2026-12-16T21:48:38.610Z" title="12/16/26, 9:48:38 PM" …>3 days ago</time>
PROBE failure html: <time … title="12/19/26, 9:48:38 PM" …>now</time>
```

探针在 `NotificationPresentationProvider` 里配 `locale: "zh-CN", timeZone: "Asia/Shanghai"`，行内与 push-failure 仍输出英文 `3 days ago` 与浏览器时区的 `12/16/26, 9:48:38 PM`。

- 用户可见形态：账号/界面语言切到英文（或中文）而浏览器语言相反时，同一列表里日头是界面语言、行内相对时间是浏览器语言；同一记录的行 tooltip 与右侧详情页头显示两个不同的绝对时间（浏览器时区 vs 账号时区）。
- 修复方向：4 个调用点从 `useNotificationPresentation()` 取 `locale`/`timeZone` 传给 `RelativeTime`；`push-failures`/`ticker` 已在 Provider 内，直接取值即可。

## 6. P2 / P3

### P2

#### R114-02（fewbie-modules，P2，artifact + live）模块残留宿主业务词汇与硬编码路由兜底

- `packages/modules/notification-center/components/notification-presentation/notification-detail.tsx:18`（`status === "resolved"`）、`:101`、`:105`、`:232-235`（`sourceType === "alert"` + `alertCenterPath ?? "/alert-center"`）；`features/notification-list/notification-row.tsx:57`（同一 `resolved` 判定）。
- 违反 fewbie-modules `AGENTS.md` 模块准入第一条（「不含宿主业务词汇：无产品名、实体、状态或枚举」）。同一轮治理（ADR-002 D1）只泛化了 `projectId → scopeId`，`status` / `sourceType` / `alertCenterPath` 三个宿主词没进那次清单。
- 具体风险不止是词汇：`alertCenterPath` 是可选字段，缺省时模块直接跳 `/alert-center`。crewbie-web 的 `src/components/notification-center-host/notification-host.tsx` 未设置该字段，且该宿主无 `src/app/(console)/alert-center` 路由目录——一旦某条记录 `sourceType === "alert"`，按钮指向 404。
- 修复方向：把「是否显示次级入口 / 跳到哪」改成宿主提供的 `renderSecondaryAction?: (record) => ReactNode` 或 `secondaryPathKey` 映射，模块不再持有 `alert` 与 `/alert-center` 字面量；`resolved` 同理改为 `presentation.isRecovered?: (record) => boolean`（或宿主把状态映射进 `resolveMeta` 的返回值）。属契约变更，按仓库约定先写 ADR 再改码。

#### R114-03（fewbie-modules，P2，live）`fetchPage` 失败被渲染成「无匹配通知」空态

- `features/notification-list/notification-list.tsx:109-123`：`.catch` 里 `setResult({ key: requestKey })`（无 `data`），随后 `loading = result.key !== requestKey` 为 false、`data` undefined，命中 `:380-388` 的 `labels.emptyFiltered` 分支。
- 运行时证据（executed，同上环境）：`fetchPage: () => Promise.reject(new Error("500 boom"))` → 页面渲染出 `emptyFiltered` 文案（探针输出 `PROBE empty state rendered after fetch failure`），仅靠宿主 `onError` 的 toast 提示。
- 影响面：后端 5xx/网关超时时，用户看到的是「没有匹配的通知」这一**确定的错误结论**，而不是「加载失败可重试」；`usePolled` 结果里的 `reload` 在该分支也不可达。
- 修复方向：把失败记为独立状态（如 `result.status = "error"`）并渲染错误态 + 重试；契约 `states` 目前只有 `loading/empty/ready`，需同步加 `error`。

#### R114-04（fewbie-modules，P2，live）轮询错误被静默吞掉，push-failure 面失败即消失

- `components/notification-presentation/polling.ts:29-52` 把异常写进返回的 `error`；`widgets/notification-center-shell/notification-center-shell.tsx:38-45` 与 `features/notification-list/notification-list.tsx:127-130` 都只用 `data`/`loading`，从不读 `error`，也不调用 `presentation.onError`。
- 后果：未读计数轮询失败 → 徽标静默停在旧值（无提示）；`fetchPushFailures` 失败 → `failures.data ?? []` 为空，`NotificationPushFailures` 直接 `return null`（`push-failures.tsx:21`），于是模块自己宣称的「永久故障必须显示在 UI 而不是服务器日志」这条语义（`push-failures.tsx:8-12`）在网络/权限故障下失效。
- 宿主侧已把该调用设为 `enabledDefaultErrorToast: false`（`nightwatch-frontend/…/notification-host.tsx:163`），即宿主主动放弃了兜底 toast，期望模块上报。
- 修复方向：`usePolled` 的错误在两个调用点消费一次并调 `onError`（去重，避免每 60s 一次 toast）。

#### R114-05（fewbie-modules，P2，source）页面主面在测试环境不可挂载，模块测试只覆盖 shell

- `features/notification-list/use-is-desktop.ts:11-14`：初始化直接 `window.matchMedia(DESKTOP_QUERY)`，只判 `typeof window`，jsdom/happy-dom 无该 API。
- 运行时证据（executed）：渲染 `<NotificationCenter>` 时抛 `TypeError: window.matchMedia is not a function`（栈指向 `use-is-desktop.ts:13`），探针必须自己给 `window.matchMedia` 打桩才能继续。
- 计数（命令出处）：载荷文件 21（`node -e 'console.log(require("./packages/modules/notification-center/fewbie.module.json").files.length)'`）；测试文件 1（`ls packages/modules/notification-center/test | wc -l`）；用例 4（`grep -c '^  it(' …/test/*.tsx`）；同仓其它模块的测试文件数为 1–4。
- 结论：`grouping.ts`（合并/`latest`/日桶）、`format.ts`（相对时间分档、`stripTitleMarker`、severity 映射）、`polling.ts`、`notification-detail`、`push-failures` 全部零覆盖；四个既有用例只验证 bell 的跳转、`99+` 截断与 aria 文案。这一缺口直接掩盖了 R114-01 与 R114-03。
- 修复方向：`useIsDesktop` 守卫 `typeof window.matchMedia !== "function"`（回落桌面），随后补 grouping / format / 失败态三组用例。

### P3（登记，不阻塞）

| ID      | 位置                                                                                                  | 内容                                                                                                                                                                                                                                                                                                       |
| ------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R114-06 | `features/notification-list/grouping.ts:49-55`                                                        | `latest` 取「首个遇到的记录」，隐含依赖宿主返回「新→旧」顺序，契约（`features/notification-list/types.ts:34-48`）未声明该不变量。live 无缺陷：后端 `orderBy: { createdAt: "desc" }`（`nightwatch-backend/src/modules/notification-center/notification-center.service.ts:653`）。建议把顺序写进 port 注释。 |
| R114-07 | `components/notification-presentation/format.ts:35-45,48-59`、`relative-time.tsx:33-38`               | 无效 `createdAt` 无守卫：`Intl.RelativeTimeFormat.format(NaN)` 与 `Intl.DateTimeFormat.format(new Date("nope"))` 均抛 `RangeError`（容器内实跑确认），单条坏数据会打穿整个列表/详情面（模块无错误边界）。                                                                                                  |
| R114-08 | `components/notification-presentation/presentation.tsx:36-38`                                         | `useOptionalNotificationPresentation` 未从 `components/notification-presentation/index.ts` 导出，三个仓零消费（`d2b44b1` 引入）。死 API。                                                                                                                                                                  |
| R114-09 | 宿主 `nightwatch-frontend/src/components/notification-center-host/notification-meta.ts:94-97,144-157` | `getNotificationIcon` / `getNotificationIconClass` / `getNotificationDotClass` 三个导出零引用；`getNotificationDisplayTitle` 与模块 `stripTitleMarker` 是同一不变量的两份实现（当前谓词逐字一致，仅重复未分叉）。                                                                                          |
| R114-10 | `components/notification-presentation/presentation.tsx:41-48`、`relative-time.tsx:31`                 | 每个 `RelativeTime` 实例一条 60s `setInterval`（50 行列表 ≈ 50 个定时器 + 每次全列表行重渲染），且每次渲染 `new Intl.RelativeTimeFormat`。属性能项，量级不构成阻塞。                                                                                                                                       |
| R114-11 | `components/notification-presentation/notification-detail.tsx:132-141`                                | `DeliveryReasonBlock` 的 `catch` 静默置 `null`，不调 `onError`，与 R114-04 同源；`ruleId.slice(0, 8)` 截断无提示。                                                                                                                                                                                         |

## 7. 误报剔除

| 候选                                                                               | 判定             | 理由                                                                                                                                        |
| ---------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| manifest 未声明 `lucide-react` 依赖（模块 6 处裸 import）                          | 不成立           | `scripts/check-contract.mjs:80-88` 的 `FRAMEWORK_PACKAGES` 已把 `lucide-react` 列为框架必供；`check:contract` 实跑通过                      |
| 真源与宿主/CLI 快照漂移                                                            | 不成立           | 三处 `diff -rq` 仅差 `test/` 与 manifest，载荷逐字节一致                                                                                    |
| `Tabs` 只渲染 Trigger、无 `TabsContent`，违反 ARIA tabs 模式                       | 剔除             | `account-access/features/login-page/login-page.tsx` 用法相同，属仓内既定模式，非本模块新增偏差                                              |
| shell `markRead(id: string)` 与页面 `markRead(ids: string[])` 签名不一致是缺陷     | 不成立           | 两层各自声明端口（`widgets/notification-center-shell/types.ts:18-22`、`features/notification-list/types.ts:54-60`），两宿主均按各自签名实现 |
| `NotificationDetailSheet` 的 `notification === null` 分支渲染无标题 `SheetContent` | 不成立（不可达） | `open` 只在 `setSelected` 之后置 true（`presentation.tsx:77-78`），空分支无触达路径                                                         |
| 模块渲染 `payload` 存在注入面                                                      | 不成立           | 值经 React 转义输出（`context-table.tsx:37`），无 `dangerouslySetInnerHTML`，6 条前端风险正则全仓零命中                                     |

## 8. 已核验通过的不变量

- **契约三方一致**：`contract.labels` 49 = 三层标签和 49 = 层并集 49；`ports` 7 = 层并集 7；`ui` 声明的 7 个原语与实际 import 相符（命令：`node -e` 读 manifest 计数；`check:contract` 实跑「7 module contract(s) match their types.ts interface」）。
- **门禁绿**：`npm run check:contract`（含 `check-paths`）、`npm run check:types`（tsc 退出 0）、`npm run format:check`（All matched files）、模块测试 4/4 通过（容器 `nightwatch-shell` 内 `npx vitest run packages/modules/notification-center`，宿主直跑因缺少 `@rolldown/binding-wasm32-wasi` 不可用，属环境差异非代码缺陷）。
- **传输边界**：模块内零 fetch、零 router、零 `window.open`、零 `localStorage`；链接安全完全由宿主 `isSafeNotificationLink`（`nightwatch-frontend/src/components/notification-center-host/notification-link.ts:8-23`，委托框架 `isSafeInternalPath`/`isSafeExternalUrl`）承担，模块只调用 `onOpenLink`。
- **依赖方向**：widgets → components、features → components，无反向 import；`components`/`lib` 不引用 features/widgets。
- **分组正确性（live）**：重复告警按 `day|key|title|source` 合并、`unreadIds` 与 `records` 同步累积；后端 `createdAt desc` 使 `latest` 为最新一条。
- **i18n 完整性**：宿主 `modules.notification-center` 命名空间 en/zh 各 49 键且零差集（`node -e` 比对），与 manifest 49 个标签一一对应。
- **安装一致性**：`fewbie.lock.json` 的 `registry.commit` 与真源 HEAD 相同，两宿主载荷与真源逐字节一致。

## 9. 覆盖率清单

**审了**：模块 21/21 载荷文件 + `fewbie.module.json` + `test/shell-conformance.test.tsx`；宿主接线 `notification-host.tsx`、`notification-meta.ts`、`notification-link.ts`、`src/fewbie/adapters/notification-center.tsx`、`app/(dashboard)/notifications/page.tsx`；crewbie-web 的 `notification-host.tsx`（前 60 行 + 关键字段 grep）与路由目录存在性；后端排序单点 `notification-center.service.ts:650-657`；6 个仓的锚点与装配一致性。

**没审（明确排除）**：

- 同仓另外 9 个模块、`scripts/`、`harness/` 全量、`devbie` 的 CLI 实现（只校验快照一致性）；
- `nightwatch-backend` 的 notification 服务（只读了分页排序一行，未审投递/推送/规则链路）；
- 宿主通知设置页（`notifications/settings/*`、`notification-settings-card.tsx`）——仅用于 R114-09 的引用判定；
- crewbie-web 除 `notification-center-host` 外的页面与 API 层；
- i18n 文案译文质量（只校验 key 集合）；
- 生成物、迁移、Docker/compose（本模块不涉及）。

## 10. 修复优先级

1. **R114-01**：4 处补 `locale`/`timeZone` prop，改动最小、用户可见收益最大（先补一条能红的用例，再修）。
2. **R114-05**：`matchMedia` 守卫 1 行，解锁页面侧测试——它是 R114-01/03 回归测试的前置。
3. **R114-03 / R114-04**：错误态与错误上报，需同步扩 `contract.states`（加 `error`）。
4. **R114-02**：契约去宿主词汇，属跨宿主契约变更，先 ADR 后改码，两个宿主与 CLI 快照同窗口更新。
5. **R114-06..11**：随手清理（注释补顺序不变量、无效时间守卫、删死导出、定时器上收），不单开批次。

## 11. 台账指针

本次按 §0.2 只读执行，未写入台账。待登记的 11 行（仓 / 标题 / 严重度 / 暴露面 / 可达性 / 状态）见 §5–§6，建议追加到 `devbie/.trae/documents/findings.md` 的 round 114 段落；本仓 `backlog.md` 只需引用 ID，不复制正文。
