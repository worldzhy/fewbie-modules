# ADR-003: account-access 统一 OAuth 回调与宿主 Session adoption 契约

状态：已采纳
日期：2026-12-07
关系：落实 newbie-modules ADR-076 与 nightwatch-backend ADR-086；配套 jdy-frontend ADR-020

## 背景

`account-access` 已提供 login page、TOTP challenge 与宿主注入 ports，但 OAuth 回调仍由宿主自行实现。crewbie 的回调同时处理 hash、proof、session adoption、TOTP、账户验证、安全跳转和错误通知；jdy 若再复制一份，会继续产生不同的登录行为与失败语义。

该回调不是 starter 的通用 api-client 职责：starter 只提供宿主 session/refresh 基础设施，而第三方登录后的 proof、TOTP 和 session adoption 属于账户访问契约。因此需要在 registry 的 `account-access` 内补齐 feature，而不是把某个宿主组件移到模板。

## 候选方案

| 方案 | 做法                                                                         | 结论                                                   |
| ---- | ---------------------------------------------------------------------------- | ------------------------------------------------------ |
| A    | 每个宿主继续实现自己的 OAuth callback                                        | 拒绝。proof、安全跳转和 TOTP 顺序容易出现实现漂移      |
| B    | 把完整 callback 放进 fewbie-starter api-client                               | 拒绝。通用传输层会被迫理解账户登录与 TOTP 业务状态     |
| C    | 在 `account-access` 新增 `oauth-callback` feature，宿主通过 props/ports 适配 | 采纳。账户状态机只有一份，宿主传输、路由和文案仍可组合 |
| D    | 不抽象，仅让 jdy 复制 crewbie 当前组件                                       | 拒绝。能运行但形成第二份需同步维护的安全逻辑           |

## 决策

### 1. registry 提供完整回调状态机，不携带宿主运行时依赖

新增 `features/oauth-callback` 与内部纯逻辑 lib，复用 `login-page/totp-challenge.tsx`。模块只依赖 fewbie 框架表面和 React，不 import `next/navigation`、宿主 API、toast、i18n 或 query client。

组件通过 ports 注入：

- `adoptSession`：采用回调携带的宿主 access token / refresh cookie 上下文；
- `validateSession`：读取并验证当前宿主账户；
- `completeTotp`：使用 TOTP challenge 完成宿主登录；
- `discardSession`：验证失败或流程失效时清除宿主 Session。

通过 props 注入 labels、安全默认跳转、navigation、notice 与 shell。宿主名称、业务默认路径和生成 API 函数都只存在于宿主 adapter。

### 2. hash 是宿主账户契约，不是 OIDC wire

回调 hash 继续为 `token`、`expiresIn`、`totpToken`、`proof`、`redirectUrl`，不改 snake_case。Nightwatch OIDC 的 code、state、PKCE 和 token exchange 已在 newbie account 后端结束，浏览器不接触上游 token。

处理顺序固定为：解析并清理敏感 hash → 校验 proof → 按 token 或 totpToken 进入对应分支 → adopt/validate 或 TOTP complete → 使用安全 redirect。proof mismatch、缺失参数、session 验证失败和账户 inactive 都有明确失败态；验证失败必须 discard Session，不能留下半登录状态。redirectUrl 只允许宿主认可的安全站内目标，其他值回退到 props 提供的默认路径。

### 3. 宿主 adapter 只做组合

宿主 adapter 负责把 `setSession/clearSession`、生成 API 的账户查询/TOTP 调用、queryClient 失效、router、toast 和默认路径接到 ports/props。Google、Lark、Nightwatch 与 TOTP callback route 复用同一组件，不保留宿主重复 parser/proof 实现。

crewbie 首先消费并验证；jdy 直接消费同一最终契约。nightwatch-frontend 本期不纳入重构范围。

## 跨宿主 / 演进检验

- registry 不出现 crewbie、jdy、Nightwatch 业务路由或 `/tasks`、`/jdy` 硬编码；provider 名称只作为可配置显示信息。
- 任一 fewbie 宿主可用自己的 session store、生成 API、导航和文案接入，无需手写回调逻辑，只需提供 adapter。
- proof、TOTP、安全 redirect、hash 清理和失败清 Session 的行为由 registry 测试固定，宿主只验证自己的 port 接线。

## 影响

- `account-access` manifest 增加 callback 文件、labelled layer、ports、states、labels 和 UI 契约；同步更新契约版本。
- registry 增加 proof、session、TOTP、安全 redirect、hash 清理、验证失败清 Session 与 port 调用顺序测试，并通过 contract/type/test/format 检查。
- crewbie-console-frontend 将现有 callback 缩为薄 adapter，四条现有 callback route 不变；执行 lint/test/build 和真实浏览器登录回归。
- jdy-frontend 不再实现上游 token BFF callback，按 jdy-frontend ADR-020 复用本 feature。
