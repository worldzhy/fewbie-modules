# account-access 登录页与登录组件优化（提案）

> **Status: delivered (2026-12-18).** 三项决策与 ADR-005 / ADR-006 已按本文落地：`account-access` 契约 3.2.0，registry 门禁全绿，nightwatch-frontend 收敛为 adapter。本文保留为交付时点快照。

状态：已交付
日期：2026-12-18
范围：`fewbie-modules/packages/modules/account-access/**`，契约 3.0.0 → 3.2.0（与 ADR-005、ADR-006 同批落地）
基线：`check:contract` / `prettier --check` / `tsc` / `vitest`（36 项）全绿，本提案针对语义、命名与结构，不针对门禁失败

## 一、现状审计

### A. 结构与归属

| ID  | 位置                                     | 问题                                                                                                                                                                                                                              | 证据                                                                                                                               |
| --- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| A1  | `lib/auth.ts`                            | 死 payload：manifest 声明并装进宿主（`fewbie.module.json:18`），但 registry 与 nightwatch-frontend 均零 import                                                                                                                    | `grep initAuth` 仅命中定义处；宿主侧同名文件 `nightwatch-frontend/src/fewbie/modules/account-access/lib/auth.ts:36` 是定义而非调用 |
| A2  | 同文件                                   | 内容与架构冲突：硬编码 `/auth/login`、`/auth/logout`、`/login`（L10-16），查询参数用 `?redirect=` 而模块其他位置统一 `redirectUrl`；自带 `LoginCredentials` / `LoginResult`（L19-27）与 `features/login-page/types.ts` 同名不同义 | 违反「transport 归宿主、模块只经 port」（ADR-003、ADR-004）                                                                        |
| A3  | `features/login-page/totp-challenge.tsx` | 跨 feature 共享的呈现组件放在 login-page 的 target 目录里；`oauth-callback` 反向 import（`oauth-callback.tsx:8`），labels 类型还从 login-page 的 `LoginLabels` 派生（`totp-challenge.tsx:14`）                                    | 违反 AGENTS 粒度规则「无 contract 的文件不占 target 目录」，并造成 feature→feature 隐式耦合                                        |
| A4  | `features/login-page/login-shell.tsx`    | 页面外壳无 contract 却占 login-page 的 target 目录；零宿主消费（fewbie-starter 无引用，nightwatch-frontend 用自持 `AuthShell`）                                                                                                   | 同上；ADR-002 D2 已定 palette 形状，此处只议位置                                                                                   |
| A5  | `lib/login-providers.tsx`                | 文件内无 JSX（只有数据、类型与 mark 引用），扩展名与实际内容不符                                                                                                                                                                  | 全文只有 `satisfies Record<string, LoginProviderBrand>` 与类型导出                                                                 |
| A6  | `fewbie.module.json` 与 AGENTS 准入标准  | `nightwatch` provider 与 `NightWatchMark` 是宿主产品名，与准入第一条「不含宿主业务词汇」冲突；ADR-004 第 3 条以窄例外豁免，但两处口径未互相引用                                                                                   | `lib/login-providers.tsx:21`、`lib/provider-marks.tsx:77`；ADR-004「NightWatch 与外部厂商同等对待」                                |

### B. 重复实现（单一真源）

| ID  | 位置                                                   | 问题                                                                                                                                        |
| --- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | `login-page.tsx:17-19` / `forgot-password.tsx:12-14`   | `EMAIL_PATTERN`、`CODE_LENGTH`、`DEFAULT_RESEND_SECONDS` 三个常量各写一份；`validateEmail` 逻辑各写一份                                     |
| B2  | `login-page.tsx:68-72` / `forgot-password.tsx:152-156` | 发码倒计时 effect 两份逐行相同                                                                                                              |
| B3  | `forgot-password.tsx:16-94`                            | 手写 5 个 SVG 图标组件（Spinner / Clear / Eye / EyeOff / Check），而 login-page 与 totp-challenge 用的是 lucide-react；同一模块两套图标实现 |
| B4  | `login-page.tsx:108` 与 `lib/password-policy.ts:26`    | 密码长度 8 有两处真源：登录表单字面量 `password.length < 8`，策略文件 `length >= 8`                                                         |

### C. 契约一致性

| ID  | 位置                                                              | 问题                                                                                                                                                                                        |
| --- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | `login-page/types.ts:92-95`、`forgot-password/types.ts:53-56`     | 失败通道两套：`LoginPort` 返回 `{ok, invalidCredentials}` / `{ok, secondsOfCountdown}`；`ForgotPasswordPort` 无 `ok`、失败抛错（`forgot-password.tsx:177-181`）。宿主须为两个页面写两种适配 |
| C2  | `login-page/types.ts:110-114` vs `forgot-password/types.ts:58-71` | 宿主反馈通道不一致：`LoginPage` 有 `onError?`，`ForgotPasswordPage` 只有内联错误                                                                                                            |
| C3  | `forgot-password/types.ts`                                        | 导出命名前缀不统一：带上限 `ForgotPasswordLabels` / `ForgotPasswordPort` / `ForgotPasswordProps`，不带前缀 `ResetPasswordInput` / `SendResetCodeResult`；login-page 侧则全部带 `Login` 前缀 |
| C4  | `login-page/types.ts:82-86` vs `forgot-password/types.ts:43-46`   | 同概念两名：`VerificationCodeResult` 与 `SendResetCodeResult` 都是「发码结果 + 冷却秒数」                                                                                                   |

### D. 命名细节（U-02）

| ID  | 位置                                                          | 问题                                                                                                        |
| --- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| D1  | `login-page.tsx:48`                                           | `const [password, setPasswordValue]` 非对称；forgot 页同概念用 `newPassword` / `setNewPassword`             |
| D2  | `totp-challenge.tsx:19`                                       | 布尔 prop 用 `isPending`，而其他组件内部状态用 `pending` / `sendPending` / `resetPending`，同一概念三种拼法 |
| D3  | `login-page.tsx:49-53` vs `forgot-password.tsx:146-147`       | 错误态建模不同：login 侧 `passwordErrors` / `codeErrors` / `error` 三份，forgot 侧 `errors` / `error` 两份  |
| D4  | `login-shell.tsx:35`                                          | `NIGHT_PALETTE` 常量名带产品风格，实为默认调色板                                                            |
| D5  | `provider-marks.tsx:8/40/77`                                  | `{ className?: string }` 内联重复三次，未抽 `ProviderMarkProps`                                             |
| D6  | `login-page/types.ts:56-59`、`forgot-password/types.ts:37-41` | 同一概念两种字段名：登录端口用 `account`，重置端口用 `email`                                                |

### E. labels 命名口径（受门禁约束的真问题）

`check-contract.mjs:686-690` 规定「同一 label 不得由两个 layer 声明」，因此多 layer block 的 label 必须带层前缀。现状三层不一致：

| layer             | 现状                                                                                                                                                                  | 问题                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `login-page`      | 28 个 label 全部无前缀（`title`、`email`、`submit`…）                                                                                                                 | 靠「先到先得」占住无前缀名，后续层无法再使用同名概念 |
| `forgot-password` | 21 个带 `forgot*`，10 个不带（`emailLabel`、`codeLabel`、`newPasswordLabel`、`resetButton`、`requestFailed`、`resetFailed`、`passwordRequirements`、`passwordRule*`） | 部分作用域，混用                                     |
| `oauth-callback`  | 8 个带 `oauth*`，`loginSuccess` 不带                                                                                                                                  | 同上                                                 |

### F. 注释、无障碍与文档

| ID  | 位置                                                                | 问题                                                                                          |
| --- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| F1  | `password-policy.ts:9/15/19`、`totp-challenge.tsx:31`               | 注释含评审轮次编号（`R84-01`、`R107-04`）与变更历史叙述，违反「注释只承载代码无法表达的信息」 |
| F2  | `totp-challenge.tsx:54`                                             | `placeholder="123456"` 是用户可见文案却不在 labels 中                                         |
| F3  | `login-page.tsx:216/264/267`、`forgot-password.tsx:245/284/320/323` | 错误段落无 `role="alert"`，而 `oauth-callback.tsx:126/154` 有；同模块无障碍口径不一致         |
| F4  | `login-page.tsx:171-176`                                            | 进入 MFA 分支后 TabsList 仍渲染且可点击但无效（TabsList 在 `mfaToken` 判断之前）              |
| F5  | `fewbie.module.json:4`                                              | `description` 只描述 provider 目录，未反映 ADR-005/006 的方法选择与插槽                       |

## 二、目标结构

```
packages/modules/account-access/
  components/
    totp-challenge.tsx       ← 从 features/login-page/ 移入，自带 TotpChallengeLabels（A3）
  features/
    login-page/{index,types,login-page,login-shell}.ts(x)   ← login-shell 留原位（见已定决策 AD3）
    forgot-password/{index,types,forgot-password}.ts(x)
    oauth-callback/{index,types,oauth-callback}.ts(x)
  lib/
    credential-form.ts       ← 新增：EMAIL_PATTERN / isEmail / VERIFICATION_CODE_LENGTH / DEFAULT_RESEND_SECONDS（B1）
    resend-countdown.ts      ← 新增：useResendCountdown（B2）
    login-providers.ts       ← 由 .tsx 改名（A5）
    password-policy.ts       ← 增加导出 MIN_PASSWORD_LENGTH（B4）
    provider-marks.tsx       ← 增加 ProviderMarkProps（D5）
    oauth-callback.ts
  test/
    login-page.test.tsx
    forgot-password.test.tsx
    oauth-callback.test.tsx
    credential-form.test.ts  ← 新增：常量与谓词的行为
```

删除：`lib/auth.ts`（A1/A2）。依赖方向不变：`components` 与 `lib` 不 import `features`；`totp-challenge` 迁入 `components` 后只依赖 ui 与 React。`features/login-page/index.ts` 不再转发 `TotpChallenge`（不保留兼容再导出），`oauth-callback` 与宿主改为直接从 `components/totp-challenge` 引入。

## 三、重命名对照表

### 文件级

| 旧                                       | 新                              | 动作 |
| ---------------------------------------- | ------------------------------- | ---- |
| `lib/auth.ts`                            | —                               | 删除 |
| `lib/login-providers.tsx`                | `lib/login-providers.ts`        | 改名 |
| `features/login-page/totp-challenge.tsx` | `components/totp-challenge.tsx` | 移动 |

### 符号级

| 旧                                                                          | 新                                                                                                               | 位置                             | 依据                        |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------- | --------------------------- |
| `LoginMode`                                                                 | `LoginMethod`                                                                                                    | `login-page.tsx`                 | ADR-005                     |
| `VerificationCodeResult`                                                    | `SendCodeResult { secondsOfCountdown? }`                                                                         | `lib/credential-form.ts`（共享） | C4、已定决策 AD2            |
| `SendResetCodeResult`                                                       | `SendCodeResult`                                                                                                 | 同上                             | C4、已定决策 AD2            |
| `LoginResult { ok; invalidCredentials?; multiFactorRequired?; totpToken? }` | `LoginResult = { status: "signedIn" } \| { status: "multiFactorRequired"; totpToken } \| { status: "rejected" }` | `login-page/types.ts`            | 已定决策 AD2                |
| `ResetPasswordInput`                                                        | `ForgotPasswordInput`                                                                                            | `forgot-password/types.ts`       | C3                          |
| `ForgotPasswordPort.sendResetCode`                                          | `.sendVerificationCode`                                                                                          | 同上                             | C3，与 `LoginPort` 同名同义 |
| `TotpChallengeProps.isPending`                                              | `.pending`                                                                                                       | `components/totp-challenge.tsx`  | D2                          |
| `NIGHT_PALETTE`                                                             | `DEFAULT_PALETTE`                                                                                                | `components/login-shell.tsx`     | D4                          |
| `setPasswordValue`                                                          | `setPassword`                                                                                                    | `login-page.tsx`                 | D1                          |
| `pending`                                                                   | `signInPending`                                                                                                  | `login-page.tsx`                 | D2                          |
| `passwordErrors` / `codeErrors` / `error`                                   | `errors` / `error`                                                                                               | `login-page.tsx`                 | D3                          |
| `{ className?: string }` ×3                                                 | `ProviderMarkProps`                                                                                              | `provider-marks.tsx`             | D5                          |

### labels（若采纳「全量层前缀」）

| layer           | 旧                                                                                                                                                                                                                                                                                                                                                                                                                               | 新                                                                                                                                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| login-page      | `title`、`description`、`tabPassword`、`tabVerificationCode`、`email`、`password`、`forgotPassword`、`submit`、`verificationCode`、`getCode`、`orContinueWith`、`back`、`clearEmail`、`clearPassword`、`hidePassword`、`showPassword`、`clearCode`、`invalidEmail`、`emailRequired`、`passwordMin`、`passwordRequired`、`codeDigits`、`codeRequired`、`invalidCredentials`、`loginFailed`、`totpLabel`、`totpHint`、`totpSubmit` | 全部加 `login` 前缀：`loginTitle` … `loginTotpSubmit`                                                                                                                                                   |
| forgot-password | `emailLabel`、`codeLabel`、`newPasswordLabel`、`resetButton`、`requestFailed`、`resetFailed`、`passwordRequirements`、`passwordRule*`                                                                                                                                                                                                                                                                                            | 补 `forgot` 前缀：`forgotEmailLabel`、`forgotCodeLabel`、`forgotNewPasswordLabel`、`forgotResetButton`、`forgotRequestFailed`、`forgotResetFailed`、`forgotPasswordRequirements`、`forgotPasswordRule*` |
| oauth-callback  | `loginSuccess`                                                                                                                                                                                                                                                                                                                                                                                                                   | `oauthLoginSuccess`                                                                                                                                                                                     |

## 四、风险与迁移顺序

### 已定决策（2026-12-18 拍板）

| 编号 | 决策点          | 结论                                                                                                                                                                      |
| ---- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AD1  | labels 命名口径 | 全量层前缀：login-page 28 个、forgot-password 8 个、oauth-callback 1 个键按第三节表格改名                                                                                 |
| AD2  | 失败通道        | 判别联合 + 抛错：`signIn` 返回 `signedIn` / `multiFactorRequired` / `rejected` 三态互斥；传输失败与发码、重置失败一律抛错；后端错误码到 `rejected` 的映射留在宿主 adapter |
| AD3  | 结构迁移        | `totp-challenge` 移入 `components/` 并自带 label 接口；删除 `lib/auth.ts`；`login-shell` 留原位（页面外壳、零消费，位置调整等宿主接入时再定）                             |

### 跟随默认（不需要拍板，执行时按此办）

- `account` / `email` 字段名保持现状：两个端口面向不同的后端契约，强行统一会改 wire 形状，超出本次范围（如后续确认后端同义再议）。
- `placeholder="123456"` 直接删除，不进 labels（数字占位无语言差异且非必要）。
- ADR-004 与 AGENTS 准入标准的冲突，本次只在 AGENTS 侧补一行互引（「`loginProviders` 目录中的 `nightwatch` 按 ADR-004 第 3 条作为身份来源豁免」），不改 registry 内容。

### 迁移顺序

1. ADR-005 / ADR-006 定稿，本 spec 的三项决策拍板。
2. registry 单一批次：`methods` + `beforeMethods` + 结构迁移 + 命名 + 共享 lib + 门禁 + 测试，契约一次升到 3.2.0（避免 3.1.0 → 3.2.0 → 3.3.0 三次宿主同步）。
3. 宿主（nightwatch-frontend）：逐文件同步模块 → 写 adapter → 删除自持 fork → **显式删除宿主内已迁移/已删除的旧模块文件**（`apply` 只安装新文件，见 devbie ADR-086）。
4. 验证：`check:contract` / `check:types` / `vitest` / `format:check`；宿主侧 lint + build + 容器内浏览器走通密码、验证码、TOTP、第三方、已有会话继续五条路径。

### 需要补的测试（B-15：认证链路）

- `methods` 的四种形态渲染（ADR-005）。
- `beforeMethods` 插槽位置在 `notices` 之后、Tabs 之前（ADR-006）。
- `LoginResult` 三态：`signedIn` 触发 `onSignedIn`、`multiFactorRequired` 进入 TOTP、`rejected` 显示 `loginInvalidCredentials`；port 抛错显示 `loginFailed`。
- forgot 页 `onError` 通道与抛错路径。
- MFA 分支不渲染 TabsList（F4）。
- 错误段落 `role="alert"`（F3）。
- 共享常量的边界：`isEmail` 与验证码长度。
