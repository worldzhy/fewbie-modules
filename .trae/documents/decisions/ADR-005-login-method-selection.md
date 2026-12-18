# ADR-005: 登录页内置登录方式由宿主选择

状态：已采纳
日期：2026-12-18
关系：细化 ADR-004 的 login-page 契约；推进 `account-access` 契约到 3.1.0

## 背景

### 要决定什么

`account-access` 的 `login-page` 把密码与邮箱验证码两种内置方式写死：`TabsList` 的两个 trigger 无条件渲染（`features/login-page/login-page.tsx:171-176`），宿主没有任何口子关掉其中一种，也无法只保留第三方登录。真实形态差异是存在的：只挂 NightWatch / Lark 单点登录的部署不需要密码表单；只允许密码、不开放邮箱验证码的部署也不该看到验证码 Tab。

### 为什么先做决定

`LoginPageProps` 是跨宿主契约，加字段属契约变更，按 devbie 的「设计前置 ADR」规则先定形态再改代码。形态选错（例如两个布尔开关）会在类型层留下可表达非法状态的口子，之后再收窄就是破坏性变更。

### 现状取证（2026-12-18）

| 事实                                                              | 位置                                                |
| ----------------------------------------------------------------- | --------------------------------------------------- |
| 两个 Tab 无条件渲染，无开关                                       | `features/login-page/login-page.tsx:171-176`        |
| `LoginMode = "password" \| "code"` 是组件私有类型，未进契约       | `features/login-page/login-page.tsx:15`             |
| 两个表单按 `mode` 二选一渲染，切换时搬运已填邮箱                  | `features/login-page/login-page.tsx:149-158`        |
| 第三方区块已支持显隐（空则整块含分隔线不渲染）                    | `features/login-page/login-page.tsx:160`、`356-380` |
| `labels` 全量必填且扁平，含 `tabPassword` / `tabVerificationCode` | `features/login-page/types.ts:12-42`                |

## 候选方案

| 方案 | 做法                                                                   | 结论                                                                                            |
| ---- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| A    | 两个布尔开关：`showPasswordTab` / `showVerificationCodeTab`            | 拒绝。两个布尔能表达「都关」这一非法组合，也无法表达 Tab 顺序；每加一种方式就再加一个布尔       |
| B    | `methods?: readonly LoginMethod[]`，默认两种，空数组表示不提供内置方式 | 采纳。集合本身是值，顺序即 Tab 顺序，「至少一种方式」由类型层联合约束表达                       |
| C    | 把密码表单、验证码表单拆成两个独立组件，由宿主组装                     | 拒绝。校验、邮箱搬运、TOTP 分支、第三方分隔线都要在宿主重写一遍，回到 ADR-004 拒绝过的复制路径  |
| D    | 什么都不做，宿主需要差异化就 fork                                      | 拒绝。fork 已经存在（nightwatch-frontend `login-page-view.tsx` 569 行），继续放任就是永久双实现 |

## 决策

### 1. `methods` 是值数组，不是多个布尔

```ts
export type LoginMethod = "password" | "verificationCode";

export interface LoginPageProps {
  /** Built-in credential methods the host offers; the array order is the tab order. */
  methods?: readonly LoginMethod[];
}
```

省略即 `["password", "verificationCode"]`，与今天的渲染完全一致，因此对现有调用是源码兼容的增量，契约版本走 minor（3.0.0 → 3.1.0）。组件内私有类型 `LoginMode` 撤掉，统一用导出的 `LoginMethod`，消除同概念两套拼法。

### 2. 非法状态由类型层排除：至少要有一种登录方式

「内置方式为空」是合法形态（纯第三方登录页），非法形态只有「内置方式为空且第三方为空」：

```ts
type LoginMethodSelection =
  | { methods?: readonly [LoginMethod, ...LoginMethod[]]; oauthProviders?: readonly LoginOAuthProvider[] }
  | { methods?: readonly []; oauthProviders: readonly [LoginOAuthProvider, ...LoginOAuthProvider[]] };

export type LoginPageProps = LoginPageBaseProps & LoginMethodSelection;
```

代价已知并接受：宿主从运行时配置读入的 `LoginMethod[]` 不能直接赋值，需 `as const` 或断言。这是把「宿主配置错误」从运行期提前到编译期的必要成本。

### 3. 渲染规则随集合基数变化

| `methods`   | 渲染                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| 省略 / 两个 | 现状：TabsList 两个 trigger，顺序按数组                                                              |
| 单个        | 不渲染 TabsList（单 Tab 是无意义 chrome），直接渲染该表单                                            |
| `[]`        | 不渲染 TabsList，也不渲染「Or continue with」分隔线，卡片只剩 header + `notices` + 插槽 + 第三方按钮 |

`mode` 初值取 `methods[0]`；单一方式时 `handleModeChange` 的邮箱搬运分支不再可达，随之删除。TOTP 挑战仍由后端 `multiFactorRequired` 驱动，不受 `methods` 影响。

### 4. `labels` 保持全量必填

关闭某种方式后，对应的 `tabPassword` / `tabVerificationCode` 等文案成为死数据，但不在类型层收窄。决定性理由：条件化 `labels` 需要 `LoginPageProps` 变成泛型并用映射类型，而只有宿主传字面量 tuple 时收窄才生效——一旦 `methods` 来自运行时配置，类型退化为全量，收益不稳定而复杂度恒定。死文案不是非法状态，不值得为它引入泛型契约。

## 跨宿主 / 演进检验

- 三种形态都能被同一个组件表达：全量（现状）、单方式（只密码 / 只验证码）、纯第三方（只 Lark / 只 NightWatch）。任一 fewbie 宿主无需 fork 即可接入。
- 模块不出现任何宿主词汇：`LoginMethod` 是方式类目，不含厂商名。
- 新增一种内置方式（例如将来的 passkey）是给 `LoginMethod` 加一个成员加一个渲染分支，契约形状不变；这与 ADR-004 对 provider 目录「新增只能改 registry」的口径一致。

## 影响

- `features/login-page/types.ts`：新增 `LoginMethod`、`methods`；`LoginPageProps` 拆为「基础 props + 方式选择联合」。
- `features/login-page/login-page.tsx`：`mode` 初值取 `methods[0]`，TabsList 与分隔线按基数条件渲染，删除不可达的邮箱搬运分支。
- `fewbie.module.json`：`contract.version` 3.0.0 → 3.1.0；`labels` / `ports` / `ui` / `layers` 列表不变。
- 测试新增四条：省略时的现状行为、单方式无 TabsList、`[]` 只剩第三方且无分隔线、顺序可换。
- 门禁：`npm run format:check`、`check:contract`、vitest、TypeScript 编译。
- 宿主能否在编译期通过，取决于它是否以字面量声明 `methods`；运行时配置的宿主须自行断言，这是本决策已知成本。
