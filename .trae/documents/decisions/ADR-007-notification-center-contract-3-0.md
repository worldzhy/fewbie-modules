# ADR-007: notification-center 契约 3.0.0 —— 模块只渲染宿主给的数据，错误态进入契约

状态：已采纳
日期：2026-12-20
更新：2026-12-20 — 按 D1–D6 落地于 fewbie-modules，并同步两个已装配宿主；采纳时更正标签计数为 49 → 50（`-openAlertCenter`、`badgeAlertRecovered→badgeRecovered`、`+loadFailed`、`+retry`）
更新：2026-12-20 — 随后的 P3 清理（R114-06/-07/-08/-10/-11）不改契约：端口注释写明 newest-first、无效时间戳回落 `—`、删除死 hook `useOptionalNotificationPresentation`、全页共享一条 60s 心跳并缓存 `Intl.RelativeTimeFormat`、投递原因查询失败经 `onError` 上报
关系：落实 round 114 评审（`reviews/expert-review-2026-12-20-round114-notification-center.md`）的 R114-01/-02/-03/-04/-05；补充 ADR-002 D1（只清了 `project` 轴）与 devbie ADR-077 D3「2026-11-24 修订」的实施
Supersedes: 无（ADR-002 D1 继续生效，本 ADR 清同一规则的剩余部分）

## 背景

`notification-center` 是注册表里唯一被两个产品宿主（nightwatch-frontend、crewbie-web）同时装配的 block，21 个载荷文件、49 个标签、7 个端口。round 114 评审确认四类问题，其中两类是**归属错位**——本该属于宿主的语义被写进了共享模块：

1. **模块在解释宿主生命周期**：`notification.status === "resolved"` 决定是否渲染「已恢复」徽章（`components/notification-presentation/notification-detail.tsx:18`、`features/notification-list/notification-row.tsx:57`）；`notification.sourceType === "alert"` 决定是否显示次级入口，且缺省路由硬编码为 `/alert-center`（`notification-detail.tsx:101,105,232-235`）。后者在 crewbie-web 是活缺陷：该宿主没有 `/alert-center` 路由，也没设置 `alertCenterPath`。
2. **配置没有贯穿**：宿主已按 ADR-077 D3 传入 `locale`/`timeZone`，但模块内部 4 处 `<RelativeTime>` 调用点不传参（`notification-row.tsx:54`、`notification-detail.tsx:279`、`push-failures.tsx:48`、`notification-ticker.tsx:66`），同一页面里日头用宿主 locale、行内用浏览器 locale，行 tooltip 与详情页头显示两个不同绝对时间。
3. **失败被渲染成正常态**：`fetchPage` 拒绝时写入「无 data 的已完成结果」，页面落到 `emptyFiltered` 空态（`features/notification-list/notification-list.tsx:109-123,380-388`）；`usePolled` 的错误无人消费，未读轮询与 push-failure 轮询失败时 UI 无任何提示（`polling.ts:29-52`）。模块的契约 `states` 只有 `loading/empty/ready`，没有「加载失败」这一合法状态。
4. **主面不可测**：`useIsDesktop` 未守卫 `window.matchMedia`，jsdom 下渲染页面即抛 `TypeError`（`features/notification-list/use-is-desktop.ts:11-14`），导致 21 个载荷文件只有 shell 的 4 个用例。

## 决策

**D1 模块不再解释宿主状态与来源；次级入口改为宿主回调。**

`NotificationPresentationConfig` 增加两个宿主钩子，删除三个宿主词面：

| 变更         | 旧                                                                    | 新                                                                                                  |
| ------------ | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 生命周期判定 | 模块内 `status === "resolved"`                                        | `isRecovered?: (notification) => boolean`，缺省 = 永不渲染恢复徽章                                  |
| 次级入口     | `alertCenterPath` + `sourceType === "alert"` + 标签 `openAlertCenter` | `resolveSecondaryAction?: (notification) => { label: string; path: string } \| null`，缺省 = 不渲染 |
| 记录字段     | `NotificationRecord.status`、`sourceType`                             | 从模块类型删除（宿主记录可带，模块不再读）                                                          |
| 徽章标签     | `badgeAlertRecovered`                                                 | `badgeRecovered`                                                                                    |

- 模块只负责「渲染按钮 + 把 `path` 交回 `onNavigate`」，路由存在性、文案、显示条件是宿主知识。
- 恢复徽章文案仍由宿主提供（`labels.badgeRecovered`），模块不再从 `status` 猜。

**D2 契约新增 `error` 状态。**

- `contract.states`（顶层与 `features` 层）由 `loading/empty/ready` 变为 `loading/empty/error/ready`；`widgets` 层不加（shell 只展示过期数据，不显示错误态）。
- `features` 层与顶层标签增加 `loadFailed`（错误说明）与 `retry`（重试按钮）。
- 页面在 `fetchPage` 拒绝时进入 `error` 态并渲染重试按钮（复用 `reload`），不再借用 `emptyFiltered`。

**D3 轮询失败必须上报，不新增契约面。**

`usePolled` 的错误由两个调用点各消费一次（按「同一错误对象只报一次」去重）并调用既有的 `presentation.onError`，避免宿主每 60 秒被 toast 一次。shell 的未读计数失败同样上报。

**D4 `locale`/`timeZone` 贯穿模块内部（ADR-077 D3 的实施勘误，不推翻该决策）。**

4 个 `<RelativeTime>` 调用点从 `useNotificationPresentation()` 取 `locale`/`timeZone` 传入；`RelativeTime` 保持 provider-free（ADR-083 不变）。

**D5 `useIsDesktop` 守卫 `matchMedia`，解除主面不可测。**

`typeof window.matchMedia !== "function"` 时回落桌面（与服务端渲染同值），使页面 feature 可在 jsdom 下挂载，从而为 D2/D4 补回归测试。

**D6 契约版本 2.0.0 → 3.0.0。** 破坏面：删除 `alertCenterPath`、`openAlertCenter`、`NotificationRecord.status/sourceType`，`badgeAlertRecovered` 改名。宿主必须同窗口升级。

## 三栏归属

| 方案                                                | 归属                             | 影响面                                                                      |
| --------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------- |
| A（选定）宿主钩子 + 模块错误态                      | fewbie-modules 契约 + 两宿主接线 | 两个已装配宿主都要改；契约 3.0.0；不涉及框架代码                            |
| B 保留现状，只在宿主侧回避                          | 宿主                             | 模块继续携带 `alert`/`/alert-center`，第三个宿主必须 fork；错误态问题不解决 |
| C 模块内置「恢复」与「告警中心」概念，用 props 开关 | fewbie-modules                   | 词面仍在模块里；开关组合随宿主增长而膨胀                                    |

选 A：模块只保留「记录 + 标签 + 回调」这层可搬运面。

## Cross-host check

| 维度     | 契约 / 模块（fewbie-modules）                                                                         | 宿主层（nightwatch-frontend、crewbie-web）                                                                                                            |
| -------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 接口签名 | 新增 `isRecovered?`、`resolveSecondaryAction?`；删除 `alertCenterPath`；`states` + `error`            | 宿主实现两个钩子：nightwatch 用 `status === "resolved"`、`sourceType === "alert"` 与 `/alert-center`；crewbie 的 `resolveSecondaryAction` 返回 `null` |
| 词面     | 契约内零宿主词（`status`/`sourceType`/`alert`/`/alert-center` 全部退场）                              | 宿主词留在宿主                                                                                                                                        |
| 路由     | 模块不持有任何路径字面量                                                                              | 路径由宿主钩子给出，仍经 `onNavigate` 与 `isSafeNotificationLink`                                                                                     |
| 失败模式 | `isRecovered`/`resolveSecondaryAction` 缺省 = 不渲染（fail-closed，无默认路由）                       | 忘记接线只丢失功能，不会跳到错误页面                                                                                                                  |
| 可移植性 | 任意宿主可装配；无告警概念的宿主零配置                                                                | 无                                                                                                                                                    |
| i18n     | 标签总数 49 → 50（`-openAlertCenter`、`badgeAlertRecovered→badgeRecovered`、`+loadFailed`、`+retry`） | 宿主 `modules.notification-center` 命名空间同步改名/新增；adapter 由 `fewbie modules adapters` 重生成                                                 |

## 影响

- **fewbie-modules**：`features/notification-list/{notification-list.tsx,notification-row.tsx,types.ts}`、`components/notification-presentation/{notification-detail.tsx,push-failures.tsx,types.ts,polling.ts}`、`widgets/notification-center-shell/{notification-center-shell.tsx,notification-ticker.tsx}`、`fewbie.module.json`（labels/states/contract.version）；新增页面级测试（错误态、locale 贯穿、分组）。
- **nightwatch-frontend / crewbie-web**：`components/notification-center-host/notification-host.tsx` 接线两个钩子；`src/fewbie/adapters/notification-center.tsx` 重生成；`src/i18n/messages/{en,zh}.json` 改名与新增；`npx fewbie modules update` 刷新载荷与锁；顺带删除宿主 `notification-meta.ts` 里与模块重复的 4 个死导出（round 114 R114-09）。
- **devbie**：`packages/fewbie-cli/registry/**` 快照在发布窗口用 `registry:sync` 重生成，`test/modules.test.ts` 断言随快照更新；不在本 ADR 的代码改动内。
- **验证**：`npm run check:contract`、`npm run check:types`、`npm test`、`npm run format:check`（fewbie-modules）；两个宿主各自 `npx fewbie modules apply --check`、`modules update --check`、`modules adapters --check`、`lint`、`build`。

## 不在本 ADR 范围

- R114-06（`latest` 依赖宿主排序：只在 port 注释写明，不改契约）、R114-07（无效时间戳守卫）、R114-10（定时器上收）、R114-11（`DeliveryReasonBlock` 静默 catch 并入 D3 的上报路径）。
- 宿主 `notifications` 命名空间里的重复词条清理（宿主自身的仓内整理）。
- push-failure 面是否也在 shell 展示（现有产品决策未变）。
