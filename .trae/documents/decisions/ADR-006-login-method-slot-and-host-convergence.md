# ADR-006: 登录页方法区插槽，nightwatch-frontend 收敛为 adapter

状态：已采纳
日期：2026-12-18
关系：承接 ADR-005；推进 `account-access` 契约到 3.2.0；宿主侧落实 nightwatch-backend ADR-084

## 背景

### 要决定什么

`account-access` 的 `login-page` 在 registry 里已具备完整形态（Card、Tabs、两套表单、TOTP、第三方入口），但没有任何宿主在用它。nightwatch-frontend 自持一份 fork（`src/components/auth/login-page-view.tsx`，569 行），只从模块 import provider 目录与 `TotpChallenge`。ADR-005 让内置方式可选之后，剩下的问题就是：fork 里那部分**模块目前没有的能力**该怎么进模块，以及宿主如何收敛。

### 为什么先做决定

这是跨宿主契约加口子。加「插槽」还是加「端口」决定了模块是否要理解某个宿主的业务语义，判错之后要么模块被宿主业务污染，要么宿主被迫保留半份复制。

### 现状取证（2026-12-18）

| fork 能力                                                         | 位置                                                              | 收敛去向                                   |
| ----------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------ |
| `AuthShell` 品牌外壳、`sr-only h1`                                | `login-page-view.tsx:295-296`                                     | 宿主包在 `LoginPage` 外层，模块不改        |
| `pendingApproval` / `inactive` 横幅                               | `login-page-view.tsx:303-320`                                     | 模块既有 `notices` 插槽，宿主自建 JSX      |
| **会话探测 + 「已登录为 X，继续」+ `continueSubmitted` 结果块**   | `login-page-view.tsx:322-353`、探测 `218-241`、可重试态 `243-249` | **唯一缺口，本 ADR 决策点**                |
| `queryClient.clear()` + `setSession` + `router.push` + 成功 toast | `login-page-view.tsx:137-144`                                     | `onSignedIn`，模块不改                     |
| 发码成功 toast / 失败 toast                                       | `login-page-view.tsx:183-187`                                     | `onCodeSent` / `onError`，模块不改         |
| 忘记密码跳转                                                      | `login-page-view.tsx:417-426`                                     | `onForgotPassword`，模块不改               |
| TOTP 挑战                                                         | `login-page-view.tsx:364-376`                                     | 模块内 `TotpChallenge`                     |
| 第三方按钮 href 拼装                                              | `login-page-view.tsx:553-564`                                     | `oauthProviders`，模块不改                 |
| 校验规则（邮箱 / 8 位 / 6 位数字）                                | `login-page-view.tsx:58-72`                                       | 模块内已有等价实现                         |
| react-hook-form + yup                                             | `login-page-view.tsx:3-5`                                         | 登录页退场；其余 13 个文件仍在用，依赖保留 |

结论：除会话继续区块外，fork 的每一项都已有对应契约，收敛不需要新机制。

### 该区块为什么不能简单内建

nightwatch-backend ADR-084 的归属声明原文：「前端登录页入口属宿主 UI 层，各宿主可自行决定是否展示及展示样式，但后端探测端点的契约……是框架层能力」。同时 `continueSubmitted` 结果块是「唤起桌面客户端后若 deep-link 未接管，1.5 秒后可重试」的行为，语义绑定 OAuth 授权端点被桌面客户端消费这一具体场景，不是通用登录页职责。

## 候选方案

| 方案 | 做法                                                                        | 结论                                                                                                                              |
| ---- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A    | 模块新增位置插槽 `beforeMethods?: ReactNode`，内容由宿主注入                | 采纳。位置由模块固定、内容由宿主注入，与既有 `notices`、oauth-callback 的 `shell(children)` 同构                                  |
| B    | 模块内建会话探测端口 `probeSession` + `onContinueSession` + 文案，UI 归模块 | 拒绝。结果是双机制：「继续」按钮归模块，`continueSubmitted` 结果块仍要插槽塞回宿主，同一区块一半一半；且与 ADR-084 的归属声明冲突 |
| C    | 复用 `notices` 插槽，零 API 改动                                            | 拒绝。`notices` 的契约含义是「常驻横幅」，改成「任意宿主区块」会让文档与实现不符，后来者无法判断该塞什么                          |
| D    | 不收敛，宿主继续持有 fork                                                   | 拒绝。ADR-005 刚把方式选择做成契约能力，宿主却用不上，契约收益为零；fork 与 registry 两份实现会持续漂移                           |

## 决策

### 1. 加位置插槽，不加业务端口

```ts
export interface LoginPageProps {
  /** Host-rendered region above the method tabs (existing session, promos). */
  beforeMethods?: ReactNode;
  // ...其余不变
}
```

渲染位置固定在 `notices` 之后、Tabs 之前，与 fork 现状逐像素一致。模块不为插槽内容承担排版基线，也不理解「已有会话」。

### 2. 宿主翻译键保持宿主命名，adapter 做映射

模块 `labels` 是契约命名，宿主 i18n 键是宿主命名，跨边界由 adapter 显式映射，约 12 行对象字面量：

| 宿主键              | 模块 label         |
| ------------------- | ------------------ |
| `loginTitle`        | `title`            |
| `loginDesc`         | `description`      |
| `emailLabel`        | `email`            |
| `passwordLabel`     | `password`         |
| `codeLabel`         | `verificationCode` |
| `loginButton`       | `submit`           |
| `backLabel`         | `back`             |
| `ariaClearEmail`    | `clearEmail`       |
| `ariaClearPassword` | `clearPassword`    |
| `ariaHidePassword`  | `hidePassword`     |
| `ariaShowPassword`  | `showPassword`     |
| `ariaClearCode`     | `clearCode`        |

决定性理由：翻译键属于宿主边界，label 名属于模块契约边界。若把宿主键改名对齐模块，模块一次 label 重命名就要同时改宿主 `en.json` / `zh.json`，耦合方向反了。映射被 `LoginLabels` 类型全量校验，少一个键编译不过，不会静默漂移。

宿主另需补两条当前不存在的键：`invalidCredentials`、`loginFailed`（现状依赖 fetch 层 toast，模块需要它们做内联失败文案与 `onError` 文案）。

### 3. 收敛后的分工

| 层                        | 职责                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| registry `account-access` | Card、Tabs、密码 / 验证码表单、TOTP 挑战、第三方按钮、分隔线、`methods` / `beforeMethods` / `notices` 三个插槽位                                                                                             |
| 宿主 adapter              | `AuthShell` 外壳、横幅 JSX、继续区块 JSX 与探测副作用、`labels` 映射、`port` 接生成 API、`onSignedIn` / `onCodeSent` / `onError` / `onForgotPassword` 接路由器、toast、queryClient、`oauthProviders` 拼 href |

宿主文件从 569 行降到约 200 行，且不再渲染 Card / Tabs / 表单。

## 跨宿主 / 演进检验

- 插槽是位置的抽象，不含任何宿主概念；任何宿主都能把「已有会话」「公告」「待审批提示」放进同一位置，模块不感知内容。
- 会话探测与 deep-link 重试语义留在 nightwatch，与 ADR-084 的归属声明一致；future crewbie / jdy 若需要同类入口，复用同一个插槽而不复制 Card 结构。
- 若将来三个以上宿主都需要内建「继续」能力，可另立 ADR 把它升级为端口；那时有真实需求支撑，不会被单个宿主的业务语义绑死。

## 影响

- `features/login-page/types.ts`：新增 `beforeMethods`；`features/login-page/index.ts` 不需要额外导出。
- `fewbie.module.json`：`contract.version` 3.1.0 → 3.2.0；`labels` / `ports` / `layers` 不变。
- registry 测试新增：插槽渲染在 `notices` 之后、Tabs 之前；未传时不渲染。
- nightwatch-frontend：`login-page-view.tsx` 重写为 adapter；删除 fork 自带的重复实现；`login-page-view.test.tsx` 的两个用例改为 adapter 级（继续入口出现 / 普通内部跳转不出现 Ledger 文案）。
- 宿主同步待交付物：`fewbie modules apply` 现状只安装新增文件（devbie ADR-086，`--force-update` 尚未实现），因此模块文件以 registry → 宿主的逐文件复制同步，以 `diff -rq` 为空作为同步判据。
- 已知风险：宿主 fetch 层已对 API 错误做 toast，模块再经 `onError` 上报会形成双重提示。收敛时须二选一（登录端点静默或 `onError` 不接 toast），并在浏览器验证中确认只出现一条。
- 验证：容器内运行 lint / tsc / vitest，并在运行中的前端容器里走通密码登录、验证码登录、TOTP、第三方入口、已有会话继续五条路径。
