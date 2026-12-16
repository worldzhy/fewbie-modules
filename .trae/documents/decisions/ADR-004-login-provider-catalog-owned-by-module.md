# ADR-004: 登录页第三方 provider 目录收归 account-access 模块

状态：已采纳
日期：2026-12-16
关系：细化 ADR-003 的 login-page 契约；推进本模块契约到 3.0.0

## 背景

`login-page` 目前把第三方登录按钮当作宿主数据：`LoginOAuthProvider` 由宿主提供 `label`、`icon` 和 `href`，模块只负责把宿主给的文案和 mark 摆进按钮。

这带来两个问题：

1. 同一个 provider 在不同宿主长得不一样。飞书按钮在 A 宿主写「飞书」、B 宿主写「使用飞书登录」，图标一份用官方 PNG、一份自己画，都是合法输入，模块没有任何约束力。
2. 品牌资产被复制。nightwatch-frontend 为了拿到 Lark / Google 的图形，从模块 import `LarkMark` / `GoogleMark`，同时在本仓维护 `NightWatchMark` 和 `signInGoogle` / `signInLark` / `signInNightWatch` 三条 i18n 键——同一枚按钮需要宿主维护文案 + 图形两处真相。

用户的判定标准：**登录按钮在任何宿主上都是一样的；宿主只能决定「支持/不支持某个 provider」，不能改变按钮本身。**

## 候选方案

| 方案 | 做法                                                                                   | 结论                                                                        |
| ---- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| A    | 维持现状：宿主传 `label` + `icon`                                                      | 拒绝。同一 provider 的文案与图形由每个宿主各自决定，天然漂移                |
| B    | 模块持有 provider 目录（id → mark + 品牌名），宿主只声明启用的 id、跳转 href 和 locale | 采纳。按钮形状、图形、品牌名只有一份，宿主差异收敛到「启用哪些」            |
| C    | 模块提供默认值，但允许宿主覆盖 label / icon                                            | 拒绝。覆盖口子等于把 A 的漂移路径保留下来，且当前没有任何宿主有真实覆盖需求 |
| D    | 每个宿主自带 provider 按钮组件                                                         | 拒绝。完全没有共享，回到问题本身                                            |

## 决策

### 1. provider 目录为封闭集合，由模块拥有

模块导出 `loginProviders`：`nightwatch`、`lark`、`google` 三个 id，每个携带品牌 mark 组件与双语品牌名，并据此派生 `LoginProviderId` 联合类型。

宿主传入的 `oauthProviders` 收窄为 `{ id, href }[]`：顺序即渲染顺序，`href` 是宿主后端入口的绝对地址。`label` 与 `icon` 从契约中删除，模块不接受覆盖。新增 provider 只能改 registry，不能靠宿主本地补丁。

### 2. 品牌专名是本模块唯一自持的文案

模块此前的规则是「不持有任何用户可见文案，全部走 `labels`」。本决策为**品牌专名**立一条窄例外：provider 名称是品牌资产而不是产品文案，按 Clerk / Auth0 的做法由组件库维护。

品牌名用 locale 表表达语言差异：zh `飞书` / `Lark` / `Google` / `NightWatch`，en `Lark` / `Google` / `NightWatch`。宿主只传 `locale`（模块支持 `en` | `zh`，缺省 `en`），不能改写文案。`labels` 其余条目（标题、表单、按钮动词、分隔线文案等）规则不变，仍归宿主。

### 3. NightWatch 与外部厂商同等对待

`nightwatch` 是一种身份来源，不是某个宿主的产品名：它在目录里和 lark、google 平级，用同样的 mark 规格、同样的品牌名表、同样的按钮结构。任何 fewbie 宿主启用它，渲染结果一致；不启用则不出现。

mark 规格保持光学一致：Google 的 G 占自身 24 单位画布的 22/24，Lark 画布内收到同一占比，NightWatch 盾牌字形用内收 viewBox 达到同一占比。模块内的 mark 使用固定品牌色，不依赖宿主主题变量。

### 4. 宿主剩余职责

宿主只保留四件事：启用哪些 id、每个 id 的 `href`、locale、以及页面外壳（标题、表单、TOTP、notices、跳转）。宿主不再维护 provider 文案、provider 图形或按钮布局。

## 跨宿主检验

| 维度      | 模块（registry）                                                     | 宿主                                             |
| --------- | -------------------------------------------------------------------- | ------------------------------------------------ |
| 按钮结构  | 唯一实现：outline Button + mark + 品牌名，首个按钮贴顶、其余间距一致 | 不参与                                           |
| 品牌 mark | 模块内联 SVG，固定品牌色                                             | 不参与；宿主自有 logo 仅用于页面外壳             |
| 品牌名    | 双语表 + `locale` 入参                                               | 只选语言，不能改写                               |
| 启用集合  | 只校验 id 合法                                                       | 决定包含哪些 id 及其顺序                         |
| 跳转地址  | 透传                                                                 | 提供后端 `href`（含 redirectUrl 之类的宿主参数） |
| 文案规则  | 品牌专名例外条款                                                     | 其余文案继续走 `labels`                          |

## 影响

- `account-access` 契约升到 `3.0.0`：`LoginOAuthProvider` 破坏性收窄，`LoginPageProps` 增加 `locale`；manifest 增加 `lib/login-providers.*`。
- `lib/provider-marks.tsx` 新增 `NightWatchMark`；新增 `lib/login-providers.tsx` 承载目录，`features/login-page/index.ts` 导出目录与相关类型。
- nightwatch-frontend 删除 `signInGoogle` / `signInLark` / `signInNightWatch` 三条 i18n 键与宿主 `NightWatchMark` 的按钮用途，登录页改为传 `{ id, href }` 加 `locale`。
- 其他启用 `oauthProviders` 的宿主按同一形状迁移：去掉 `label` / `icon`，补 `locale`。
