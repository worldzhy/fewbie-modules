# fewbie-modules backlog

本仓未完成的工程任务。会话结束时把遗留项追加到这里，会话开始时先检查；完成后删除对应条目。

跨仓评审的 findings 台账在 `devbie/.trae/documents/findings.md`，本仓只记录待办，不复制台账。

## 待办

- [ ] **round 114 的 P3 尾巴（ADR-007 未纳入范围）**：R114-06（`latest` 依赖宿主排序，只在 port 注释写明）、R114-07（无效时间戳守卫）、R114-10（定时器上收）、R114-11（`DeliveryReasonBlock` 静默 catch 并入 `onError`）。契约与两个宿主已在 3.0.0 落地，这三条是行为打磨，可随下一次契约窗口一起做。
- [ ] **宿主 `notifications` 命名空间的同名词条**：nightwatch-frontend / crewbie-web 的用户面命名空间仍留着 `badgeAlertRecovered`、`openAlertCenter`，模块契约已不再使用；属宿主仓内整理，确认无引用后删除。
