# Penumbra 页面提示（Toast 迁移）与工程性文案排查清单

> [!NOTE]
> 本文档为全项目只读排查整理（未修改任何代码），覆盖 Chat/Media、Settings、Activity、Location、Schedule、Diary、Quick Note、Memory、Habits、Menstrual、Calendar、Desktop 与小组件。开发验收页（`src/components/dev/*`）未计入；系统日志弹窗（`SystemLogDialog`）作为显式诊断工具单独标注。

---

## 总览：共性问题速览

### 1. 页面内联提示 vs. Toast 的四类典型问题
1. **成功走 Toast、失败却留在页面**：Activity、Location、Schedule、Menstrual、Memory（待继续标记）、Connections（复制 Key）普遍只把成功结果接了 Toast，同一操作的瞬时失败却渲染成无关闭按钮的内联红字/卡片，既割裂又长期滞留。
2. **尚未接入 Toast 的页面与操作**：Diary 的提取/投喂/对话操作/模型选择、`QuickNoteConfig`、Settings 的 Connections / Features / MCP / Appearance、`HabitAISettingsView`、以及桌面/贴纸小组件（手搓底部报错条或挤在 1×1 贴纸里）。
3. **基础设施小缺口**：桌面层（`Desktop.tsx`、`EditorialDesktop.tsx`）未挂 `ToastProvider`，导致桌面和小组件无法使用 Toast；相反，Settings 的 Web / Speech / Music / Embedding 子页各自重复挂了嵌套 `ToastProvider`（外层 `DesktopAppView` 已有）。另外 `ToastHost` 在弹窗打开时会隐藏 Toast（`hidden={modal}`），因此**打开中的弹窗内错误仍应保留内联**。
4. **把正常过程态/连接握手塞进内联警告条**：如 Schedule 每次正常点击完成/取消都会闪出 `ScheduleIssue` 警告框；Location / Schedule 首次进入页面时会在顶部闪出「正在连接…」，造成布局跳动。

### 2. 工程性文案的四层来源
- **P0 · 直接裸露内部代码、协议、后端名或研发 TODO**：例如 Embedding 设置页直接把研发排期备注写给用户看；Activity 排查面板直接打印 JS 属性名 `phone` / `wifi` / `dates`；多处直接展示 `HTTP 502`、原始 `errorCode` / `diagnostic` / `reason`、`openai_chat_completions`、`AionHome`、`Registry v2`。
- **P1 · 把内部「写入—读回—核对—不自动重发」契约直接翻译成页面文案**：全站高频出现的「保存并读回」「读回内容不一致」「操作已返回，正在重新读取并核对」「持久化身份」「历史游标」「接口可返回的历史」「调用层状态不代表业务操作已完成」「不据此推断执行状态或调用身份」。
- **P2 · LLM / 后端 / 领域黑话**：如「自动投喂」「Step 1 / Step 2 重跑辅助模型」「业务日界 / 业务日期」「上下文注入 / 按需调用能力 / 注入 AI / 续写」「待总结队列 / 入队 / 增量消息 / 记忆向量」「采样 / 上报 / POI / GCJ-02 / UTF-8 字节 / 控制字符」「草稿 / 范围草稿 / 公开记录」「非 JSON / HEART / DRIFT / KiB / MiB」。
- **P3 · 机械 I/O 动词与中英混杂**：随处可见的「读取 / 重新读取 / 重新刷新」，以及 `Temperature`、`low/medium/high/xhigh/max`、`Provider`、`Connection`、`Session`、`Transport`、`Base URL`、`Diary Chat`、`User 消息`。

---

## 第一部分：适合 Toast 却直接放在页面的提示

> [!TIP]
> **保留内联的合理边界（以下不在迁移清单中）**：首屏加载失败（带「重试」按钮）、表单字段实时校验、打开中的弹窗/抽屉内提交错误（因 `ToastHost` 在 `modal` 时隐藏 Toast）、服务端冲突对比（如 Quick Note 冲突 diff）、未确认写入的阻断式核对门禁、长耗时任务进行中状态（如记忆批量总结、生成流）。

### 1. Chat & Media

| 页面/组件 | 文件与行号 | 当前页面文案 | 触发与位置 | 建议改为 Toast 的原因 |
| --- | --- | --- | --- | --- |
| 模型选择弹窗 | [ModelSelectionPanel.tsx](../../src/components/chat/ModelSelectionPanel.tsx#L83) / [useMainModelSelectionDraft.ts](../../src/components/chat/useMainModelSelectionDraft.ts#L65-L99) | `已切换并确认模型状态。` / `已刷新状态，请核对当前生效模型。` / `暂时无法刷新状态，请稍后再试。` | 聊天与日记的模型选择 Popover 内联 `<p role="status">` | 瞬时操作反馈；且在主聊天模式（`explicitSave=false`）下成功后会清 `dirty`，导致成功提示甚至刷新失败提示被 `sr-only` 藏掉，而 `explicitSave` 模式又一直占着紧凑弹窗空间。 |
| 执行反馈刷新失败 | [ChatExecutionFeedback.tsx](../../src/components/chat/ChatExecutionFeedback.tsx#L38) | `暂时无法刷新，请稍后重试。` | 输入框上方执行报错 Popover 内联 `<p role="alert">` | 单次点击「刷新状态」的失败反馈，会一直滞留在 Popover 里，关闭 Popover 也看不到。 |
| 音乐卡片音量保存 | [MusicCard.tsx](../../src/components/media/MusicCard.tsx#L62) / [music-volume.ts](../../src/application/chat-media/music-volume.ts#L33) | `音量已调整，但未能保存到此设备。` | 每张 `MusicCard` 音量滑块下方内联 `<p role="alert">` | 音量本身已生效，仅本地持久化失败；且因状态挂在共享 `ChatAudio` context 上，会导致**时间线里每一张音乐卡片同时常驻红字**。 |
| 发送/题卡预检拒绝 | [ChatView.tsx](../../src/components/chat/ChatView.tsx#L798) / [chat-send-errors.ts](../../src/application/chat-send/chat-send-errors.ts#L44-L50) | `这道题已处理，正在核对题卡状态。` / `这道题已无法作答，请重新核对题卡状态。` / `选项无法提交，请检查选择。` 等 | 输入框上方 `<p role="alert">`（无关闭按钮、无操作按钮） | 尤其点击上方历史中的 `QuestionCard` 被拒时，却在最底部输入框上方永久留一行红字；草稿已保留在输入框，改 Toast 更自然。 |
| 会话列表手动刷新失败 | [ChatView.tsx](../../src/components/chat/ChatView.tsx#L480) / [ChatView.tsx](../../src/components/chat/ChatView.tsx#L584-L587) | `会话列表更新失败，请稍后重试。` | 聊天页顶部整栏提示条 | 单次点击「刷新列表」失败后，一直占据顶部一整栏。 |

**Chat 边界项（需结合交互确认）**：
- 搜索跳转/返回失败（[ChatView.tsx](../../src/components/chat/ChatView.tsx#L429-L457)、[L579](../../src/components/chat/ChatView.tsx#L579)）：无关闭按钮的悬浮报错条；其中「回到最新」自身失败时还附带一个「回到最新」链接，较别扭。
- 搜索选中消息不再匹配提示（[ChatView.tsx](../../src/components/chat/ChatView.tsx#L578)）：`当前消息已更新或不再匹配关键词，仍保留原消息身份。` 悬在搜索面板卡片外下方。
- 顺带发现一个**反馈冲突**：会话重命名/删除写成功但列表刷新失败时，[ChatView.tsx](../../src/components/chat/ChatView.tsx#L253-L259) 会弹出成功 Toast（`会话已重命名` / `会话已删除`），同时顶部又挂出列表更新失败的红条。

---

### 2. Settings（设置）

| 子页 | 文件与行号 | 当前页面文案 | 触发与位置 | 建议改为 Toast 的原因 |
| --- | --- | --- | --- | --- |
| 连接列表 | [ConnectionsList.tsx](../../src/components/settings/connections/ConnectionsList.tsx#L36) / [L53](../../src/components/settings/connections/ConnectionsList.tsx#L53) / [L79](../../src/components/settings/connections/ConnectionsList.tsx#L79) | `连接已保存并读回。` / `连接已删除，正在重新读取列表。` | 页头内联 `<p role="status">` | 典型保存/删除成功确认，却长期钉在页头。 |
| 连接列表（复制/核对） | [ConnectionsList.tsx](../../src/components/settings/connections/ConnectionsList.tsx#L107-L133) | `已核对，可再次明确点击复制。` 以及复制/查看失败的 `<ConnectionError>` | 单条连接卡片内联提示 | 复制成功已经走 Toast（`Key 已复制`），但复制失败和核对确认却留在卡片内联。 |
| 连接编辑弹窗 | [ConnectionDetail.tsx](../../src/components/settings/connections/ConnectionDetail.tsx#L118-L142) | `连接已创建并读回，可选择候选后保存模型建议。` / `操作已保存并读回。已有绑定和模型选择未修改。` / `已确认当前状态；可继续编辑并再次明确提交。` | 弹窗内联 `<p role="status">` | 一次性动作成功确认，操作后常驻在表单区域。（注意弹窗打开时 `ToastHost` 隐藏，若弹窗保持打开需先考虑弹窗内提示策略，或在关闭弹窗后 Toast。） |
| 功能分配 | [FeatureBindingsPage.tsx](../../src/components/settings/features/FeatureBindingsPage.tsx#L47) / [L98](../../src/components/settings/features/FeatureBindingsPage.tsx#L98) | `当前分配已清除并读回。` / `功能分配已保存并读回。` | 页头内联 `<p role="status">` | 典型保存/清除成功确认，常驻页头直到下次编辑。 |
| 功能分配弹窗 | [FeatureBindingDialog.tsx](../../src/components/settings/features/FeatureBindingDialog.tsx#L67-L78) / [L134](../../src/components/settings/features/FeatureBindingDialog.tsx#L134) | `已开启跟随主聊天。` / `已关闭跟随主聊天。` / `已读取当前状态。草稿仍保留，请核对后继续编辑。` | 弹窗内联 `<p role="status">` | 瞬时开关切换/刷新确认。 |
| MCP 页面 | [MCPPage.tsx](../../src/components/settings/mcp/MCPPage.tsx#L36-L43) / [L58](../../src/components/settings/mcp/MCPPage.tsx#L58) | `配置已保存；后台初始化结果请手动刷新核对。` / `操作已保存并安全读回；验证结果可手动刷新。` / `服务器已不在当前列表中，请刷新核对。` | 页头内联 `<p role="status">` | 开关切换、保存、删除的瞬时操作结果，一直挂在页头。 |
| MCP 高级设置 | [MCPAdvanced.tsx](../../src/components/settings/mcp/MCPAdvanced.tsx#L17-L24) | `已保存并重新读取核对。` | 折叠 `<details>` 内联 `<p role="status">` | 典型保存成功确认。 |
| 外观设置 | [SettingsAppearance.tsx](../../src/components/settings/SettingsAppearance.tsx#L47-L49) / [L71](../../src/components/settings/SettingsAppearance.tsx#L71) | `保存外观失败，请稍后重试` / `保存图片失败，请稍后重试` / `移除图片失败，请稍后重试` / `请选择 JPEG、PNG、GIF 或 WebP 图片` / `图片请不要超过 20 MB` | 渲染在**整页最顶部** `<p role="alert">` | 外观页很长，用户在下方改壁纸、主题色、AI 文字色出错时，顶部报错完全在视口外看不到；且 `ThemeColorDialog.tsx:154` 在弹窗内报错的同时，背后页面顶部也会同时挂出同一条错误。 |
| 高级设置 | [SettingsAdvanced.tsx](../../src/components/settings/SettingsAdvanced.tsx#L65-L67) / [SettingsReadbackStatus.tsx](../../src/components/settings/SettingsReadbackStatus.tsx#L11-L14) | 纯写入失败（`reading === false` 且旧值完好）时的 `保存失败 · {cause}` | 卡片底部带「重新读取」按钮的内联错误块 | 瞬时开关/数字保存失败且原值未丢失，没必要挂一个持久的「重新读取」面板。 |
| 各服务凭据查看失败 | [useWebSettings.ts](../../src/components/settings/web/useWebSettings.ts#L89-L90)、[useSpeechSettings.ts](../../src/components/settings/speech/useSpeechSettings.ts#L90)、[useMusicSettings.ts](../../src/components/settings/music/useMusicSettings.ts#L103)、[useEmbeddingSettings.ts](../../src/components/settings/embedding/useEmbeddingSettings.ts#L88)、[MCPPage.tsx](../../src/components/settings/mcp/MCPPage.tsx#L125) | `无法查看凭据，请重试。` / `登录后重新查看凭据。` 等非过期查看失败 | 凭据操作区下方内联红字 | 点击「查看」的一次性失败反馈，一直滞留直到下次操作。 |

---

### 3. Activity / Location / Schedule

| 模块 | 文件与行号 | 当前页面文案 | 触发与位置 | 建议改为 Toast 的原因 |
| --- | --- | --- | --- | --- |
| **Activity** | [ActivityView.tsx](../../src/components/activity/ActivityView.tsx#L35) / [activity-controller.ts](../../src/application/activity/activity-controller.ts#L99) | `{失败原因} 操作结果需核对，请先重新读取；不会自动重复提交。` | 手机状态与日期筛选之间的独立毛玻璃告警卡片（AI 权限开关 / 清空全部日志失败时） | 对应成功提示已经走 Toast；告警卡片无关闭按钮、无重试按钮，且离触发点（右上角菜单或开关）都很远。 |
| **Activity** | [WifiSceneSettings.tsx](../../src/components/activity/WifiSceneSettings.tsx#L19) | 同上（`source === "wifi"`，点击改为公司/家里/移除失败） | 折叠区 `Wi-Fi 场景配置` 内联告警 | 同上，成功已走 Toast，失败无关闭按钮且常驻。 |
| **Location** | [LocationView.tsx](../../src/components/location/LocationView.tsx#L62) / [location-controller.ts](../../src/application/location/location-controller.ts#L107) | `显示已更新，未保存的修改已保留。` | 有未保存改动时点击右上角刷新，在页面中部渲染一张独立卡片 | 同一个刷新按钮，无修改时走 Toast，有修改时变成中部卡片，不一致；它只是刷新动作的结果提示，并非真正的常驻未保存角标。 |
| **Location** | [LocationView.tsx](../../src/components/location/LocationView.tsx#L62) / [location-controller.ts](../../src/application/location/location-controller.ts#L121-L159) | `setHome` / `clearKey` / `reveal-key` / `copy-key` 接口失败错误 | 渲染在静默时段与高级设置之间的游离卡片 | 对应成功全部走 Toast；且 `clearKey`/`useKey` 未传 `section: "key"`，报错跑到了凭据区外边。 |
| **Location** | [LocationCredentials.tsx](../../src/components/location/LocationCredentials.tsx#L35) / [location-controller.ts](../../src/application/location/location-controller.ts#L154) | `Key 复制失败，请重试。` | 凭据区内联红字 | 复制成功已走 Toast（`Key 已复制`），失败留在内联不对称。 |
| **Location** | [LocationView.tsx](../../src/components/location/LocationView.tsx#L52-L55) | `正在连接位置更新…`（初始握手阶段） | 滚动区顶部内联状态条 | 每次进页面都会闪一下并把整页内容往下顶；只有持久异常（如 `blocked`）值得内联。 |
| **Schedule** | [ScheduleView.tsx](../../src/components/schedule/ScheduleView.tsx#L81) / [schedule-controller.ts](../../src/application/schedule/schedule-controller.ts#L115) | `记录已变化，请刷新后再操作。` 等列表操作失败 | 列表顶部内联 `<p role="alert">` | 完成/恢复/取消的成功已走 Toast，明确失败却挂在列表顶部且无关闭按钮、远离被点击行。 |
| **Schedule** | [ScheduleFeedback.tsx](../../src/components/schedule/ScheduleFeedback.tsx#L4-L13) / [schedule-controller.ts](../../src/application/schedule/schedule-controller.ts#L121) | `操作已返回，正在重新读取并核对记录状态。` | **每次正常点击完成/恢复/取消**，都会在列表顶部或弹窗里闪出一个带两个按钮的警告框 | 这甚至是正常流程的中间态（不是错误），根本不该弹警告条（按钮本身已有 loading 态）。 |
| **Schedule** | [ScheduleView.tsx](../../src/components/schedule/ScheduleView.tsx#L76-L79) | `正在连接实时更新…`（甚至同时带「恢复连接」按钮） | 列表卡片顶部内联条 | 每次进页面都会闪一下造成跳动，且首次连接中显示「恢复连接」按钮很突兀。 |

---

### 4. Diary / Quick Note / Memory

| 模块 | 文件与行号 | 当前页面文案 | 触发与位置 | 建议改为 Toast 的原因 |
| --- | --- | --- | --- | --- |
| **Diary** | [DiaryQuickExtract.tsx](../../src/components/diary/DiaryQuickExtract.tsx#L15) / [diary-extraction-controller.ts](../../src/application/diary-chat/diary-extraction-controller.ts#L41-L59) | `暂未找到可提取正文的 AI 消息。` / `暂时无法读取对话，请稍后再试。` / `无法提取：未找到有效的【正文】结构。` | 日历日期操作区下方内联 `<p role="status">` | 单次点击按钮的瞬时失败提示，无恢复按钮，一直钉在日历操作栏直到切换日期。 |
| **Diary** | [DiaryChatView.tsx](../../src/components/diary/DiaryChatView.tsx#L85-L86) | 提取失败 `无法提取：未找到有效的【正文】结构。` 及 `actionError`（如关闭确认弹窗后的重新生成失败） | 聊天顶部 `notices` 区域内联提示 | 整条对话顶部被持久横幅下推，无关闭按钮。 |
| **Diary** | [DiaryFeedAction.tsx](../../src/components/diary/DiaryFeedAction.tsx#L46) / [diary-feed-controller.ts](../../src/application/diary-chat/diary-feed-controller.ts#L33-L38) | `已开始投喂，可进入对话查看。` / `未启动投喂：当天可能已归档或没有可投喂的记忆。` / `启动结果待核对，请刷新日历，勿重复投喂。` | 日历操作按钮下方内联 `<p>`，按日期常驻整个会话 | 无任何内联操作按钮的瞬时结果（`kind === "draft"` 带按钮可继续内联）。 |
| **Diary** | [DiaryModelSelection.tsx](../../src/components/diary/DiaryModelSelection.tsx#L22-L24) / [diary-model-controller.ts](../../src/application/diary-chat/diary-model-controller.ts#L30-L52) | `已保存当前日记的模型。` / `已刷新当前配置，修改尚未保存。` | 模型选择 Popover 内联 `<p role="status">` | 典型瞬时保存/刷新确认。 |
| **Diary** | [DiaryEditor.tsx](../../src/components/diary/DiaryEditor.tsx#L29) / [diary-actions-controller.ts](../../src/application/diary-reader/diary-actions-controller.ts#L29-L30) | `已确认上次保存，新增修改尚未保存。` | 保存成功同时弹了 Toast，又把这条信息塞进**红色错误槽** `editor.error` | 既是重复反馈，又被错误样式（destructive red）误标为报错。 |
| **Diary** | [DiaryAutoFeed.tsx](../../src/components/diary/DiaryAutoFeed.tsx#L20-L22) / [diary-actions-controller.ts](../../src/application/diary-reader/diary-actions-controller.ts#L125) | `切换失败，保留上次确认的设置。`（明确拒绝、`uncertain === false` 时） | 自动投喂开关下方内联提示条 | 开关成功已走 Toast，明确失败且开关已保持原值时，直接 Toast 更轻巧。 |
| **Quick Note** | [QuickNoteConfig.tsx](../../src/components/quick-note/QuickNoteConfig.tsx#L72) | `配置已保存，并已重新读取服务端结果。` | 折叠时段配置表单底部内联绿字 `<p role="status">` | Quick Note 其他操作都已走 Toast，唯独时段配置保存成功仍内联。 |
| **Quick Note** | [QuickNoteFeedback.tsx](../../src/components/quick-note/QuickNoteFeedback.tsx#L8) / [quick-note-controller.ts](../../src/application/quick-note/quick-note-controller.ts#L120-L196) | 明确操作失败 / `日期无效`（`!notice.toast && !notice.reconcile`） | 概览/正文卡片内联 `<p role="alert">` | 无关闭/重试按钮的瞬时失败反馈，滞留在卡片中直到切日期。 |
| **Memory** | [MemoryListStates.tsx](../../src/components/memory/MemoryListStates.tsx#L78-L109) / [memory-list-service.ts](../../src/application/memory-list/memory-list-service.ts#L109-L145) | 待继续标记失败（`code !== "sync"` 的 5 条文案） | 记忆列表顶部红色横幅（无重试、无关闭按钮） | 同一标记操作成功已走 Toast（[useMemoryList.ts](../../src/components/memory/useMemoryList.ts#L97)），失败却变成永久滞留红条。 |
| **Memory** | [MemoryManagementFeedback.tsx](../../src/components/memory/MemoryManagementFeedback.tsx#L9-L16) | 批量总结完成结果、总结报错、以及已完成的来源任务 `来源总结已完成 · N 条来源消息` | 列表顶部常驻卡片（**无关闭按钮**） | 总结完成后、报错后、或队列任务完成后没有任何关闭入口，一直顶在列表最上方直到离开页面或再次总结。（进行中的 `pending` 任务带「查询状态」应保留内联。） |

---

### 5. Habits / Menstrual / Desktop & Widgets

| 模块 | 文件与行号 | 当前页面文案 | 触发与位置 | 建议改为 Toast 的原因 |
| --- | --- | --- | --- | --- |
| **Habits** | [HabitAISettingsView.tsx](../../src/components/habits/HabitAISettingsView.tsx#L45) / [useHabitAISettings.ts](../../src/components/habits/useHabitAISettings.ts#L50-L61) | 各开关保存失败 / `未收到保存确认，已重新读取设置。` | 单个开关下方内联红字 `<p role="alert">` | 即时生效的开关没有表单需要修改，失败红字常驻行下很吵。 |
| **Habits** | [HabitsView.tsx](../../src/components/habits/HabitsView.tsx#L299-L315) / [HabitDetailView.tsx](../../src/components/habits/HabitDetailView.tsx#L262-L269) | `{已保存}，但统计刷新失败：...` / `未收到保存结果，请刷新核对后再试。` / `记录已保存，但月历或历史刷新失败，请点击重新刷新。` | 页面顶部内联横幅（把整页往下推，无关闭按钮） | 快捷打卡明确报错走 Toast，但保存后刷新失败或未确认又切到顶部大横幅；且详情页会**同时弹「已保存打卡记录」Toast 又挂出内联失败横幅**。 |
| **Menstrual** | [MenstrualView.tsx](../../src/components/menstrual/MenstrualView.tsx#L276) / [menstrual-client.ts](../../src/domain/menstrual/menstrual-client.ts#L159-L171) | 经期记录写入失败（如 `这个开始日期已有经期记录。`、`经期记录操作失败，请重试。`） | 日历卡片底部裸 `<p role="alert">` | 强烈不对称：「月经来了 / 结束了 / 保存范围」成功走 Toast，失败全堆在日历卡片最底部且无关闭按钮。 |
| **Menstrual** | [MenstrualView.tsx](../../src/components/menstrual/MenstrualView.tsx#L249-L280) | `正在提交经期记录` 以及每次写入后同时闪现 3 条内联 `正在读取预测 / 经期记录 / 每日明细` 与堆叠的 `<ReadError>` | 日历卡片上/下方多处内联条 | 提交状态适合放在按钮 loading 上；写入后的后台刷新失败适合轻提示，而不是多行内联条同时抖动。 |
| **Menstrual** | [MenstrualSettingsView.tsx](../../src/components/menstrual/MenstrualSettingsView.tsx#L78) | 设置保存失败（如 `未收到保存结果，请重试。`） | 保存按钮上方内联红字 | 设置保存成功已走 Toast（`已保存经期设置`），接口保存失败可保持对称（字段校验留内联）。 |
| **Desktop** | [Desktop.tsx](../../src/widgets/Desktop.tsx#L769-L776) | `移除/添加/重置贴纸失败，请稍后重试` / `保存桌面文字颜色失败，请稍后重试` | 手搓底部悬浮 `div[role="alert"]`（需手动点 X，不自动消失） | 本质就是手写的低配 Toast，给桌面挂载 `ToastProvider` 后可直接替换。 |
| **Widgets** | [StickerWidget.tsx](../../src/widgets/StickerWidget.tsx#L58) | `保存贴纸失败，请稍后重试` / `请选择 JPEG、PNG、GIF 或 WebP 图片` / `图片请不要超过 20 MB` | 叠在 1×1 贴纸小格子里的 `10px` 红字（无关闭按钮、永久遮挡贴纸） | 1×1 卡片根本放不下整句报错，应走桌面级 Toast。 |

---

## 第二部分：不太适合放在页面的工程性文案

### 最刺眼的 P0 清单（裸露内部代码 / 研发备注 / 后端名 / 原始枚举）

| 位置 | 文件与行号 | 当前裸露原文 | 问题说明 |
| --- | --- | --- | --- |
| 设置 · Embedding | [EmbeddingSettingsPage.tsx](../../src/components/settings/embedding/EmbeddingSettingsPage.tsx#L56-L57) | `开放修改前，需要先设计模型版本、向量重建和回滚机制。` / `记忆和日记已保存历史向量，更换模型可能导致新旧向量空间不兼容。当前默认维度约定为 1024。` | 直接把内部架构排期 TODO 和向量维度约定展示给最终用户。 |
| 设置 · 连接 & 功能分配 | [ConnectionShared.tsx](../../src/components/settings/connections/ConnectionShared.tsx#L12-L14) | `Registry v{n} · 已持久化 v2 / 只读投影 v2` / `需要迁移：明确保存...时，后端可能同时持久化 Registry v2。` / `{n} 项迁移诊断 · {m} 项延后绑定` | 纯后端存储 schema 迁移说明。 |
| 设置 · 连接测试 | [ConnectionProbe.tsx](../../src/components/settings/connections/ConnectionProbe.tsx#L33-L50) | 下拉直接显示 `openai_chat_completions` / `anthropic_messages` / `minimax_chatcompletion_v2`；报错直接显示 `HTTP 502 · provider_http_error：...` | 原始蛇形协议枚举 + 原始 HTTP 状态码与内部错误码。 |
| 设置 · 功能分配 | [FeatureBindingsPage.tsx](../../src/components/settings/features/FeatureBindingsPage.tsx#L89-L90) / [FeatureBindingDialog.tsx](../../src/components/settings/features/FeatureBindingDialog.tsx#L103) | `连接 ID：...` / `{usage} · {item.diagnostic}` / `后端生命周期：${feature.lifecycle}` | 直接渲染原始后端 `usage`、`diagnostic`、`lifecycle` 字段值。 |
| Activity 排查详情 | [ActivityFeedback.tsx](../../src/components/activity/ActivityFeedback.tsx#L16-L27) | `{key}：{code} {status} {message}` | 直接把 JS 内部属性名 `phone` / `wifi` / `dates` / `logs` + `NETWORK_ERROR` + 状态码打印在页面上。 |
| Activity 3 小时摘要 | [ActivityDialogs.tsx](../../src/components/activity/ActivityDialogs.tsx#L35) | `窗口时间按服务端原文展示；接口未提供每个窗口的完整日期，页面不据此推断跨日日期。` | 极典型的接口契约免责声明，像代码注释被粘贴到了界面。 |
| Chat 发送器状态 | [chat-sender-policy.ts](../../src/components/chat-workspace/chat-sender-policy.ts#L119) / [ModelSelectionPanel.tsx](../../src/components/chat/ModelSelectionPanel.tsx#L114-L116) | `{提示}（${reason}）` / `状态详情：{diagnostic}` / `连接标识` / `接口标识` | 直接把后端错误码 `reason`、`diagnostic`、原始 `connectionId` 和 `protocol` 拼给用户。 |
| Chat 设置参数 | [ChatRequestParametersMenu.tsx](../../src/components/chat/ChatRequestParametersMenu.tsx#L54) / [L134](../../src/components/chat/ChatRequestParametersMenu.tsx#L134) | `Temperature`、`low` / `medium` / `high` / `xhigh` / `max`、tooltip `控制初始历史消息行选择，非最终总量上限。` | 未翻译英文参数与原始枚举值 + SQL 行选择口吻。 |
| Chat 报错与删除 | [chat-send-errors.ts](../../src/application/chat-send/chat-send-errors.ts#L30-L60) / [MessageDeleteDialog.tsx](../../src/components/chat/MessageDeleteDialog.tsx#L20) | `请求失败（HTTP ${error.status}）`（含 401/403）/ 直接拼接 `error.message` | 裸露 HTTP 状态码及可能为英文的原生异常消息。 |
| Chat / Media 提及后端名 | [capability-mappers.ts](../../src/domain/message/capability-mappers.ts#L112) / [media-client.ts](../../src/domain/media/media-client.ts#L46-L50) | `旧后端未返回可用的系统文本或执行结果；更新 AionHome 后可重新读取。` / `音频范围响应不可用` / `AionHome 会话验证失败` | 暴露后端工程名 `AionHome` 及 HTTP Range 协议细节。 |
| Chat 打卡回执 | [HabitReceiptCard.tsx](../../src/components/chat/capabilities/HabitReceiptCard.tsx#L186-L209) / [habit-capability.ts](../../src/domain/message/habit-capability.ts#L148) | `当前回复不具备写入资格` / `代码：{receipt.errorCode}` / `尚未确认服务端写入结果` | 暴露内部提交门禁和原始蛇形错误码。 |
| Diary 对话页头 | [DiaryChatView.tsx](../../src/components/diary/DiaryChatView.tsx#L77-L78) | 标题 `Diary Chat` + 副标题直接输出 `{state.entry.status}`（如 `writing` / `done`） | 未翻译英文标题 + 未映射的后端状态枚举。 |
| Quick Note 报错 | [quick-note-state.ts](../../src/application/quick-note/quick-note-state.ts#L49-L50) / [quick-note-mappers.ts](../../src/domain/quick-note/quick-note-mappers.ts#L13) | `主模型生成未完成（502）` / `请求未通过后端校验` / `时段配置或日期契约不可用` | 裸露 HTTP 502 状态码与「后端校验」「日期契约」。 |
| Memory 编辑报错 | [memory-management-service.ts](../../src/application/memory-management/memory-management-service.ts#L20-L23) | `保存结果无法确认（HTTP ${status} / 响应格式异常）${rawDetail}` | 直接拼接 HTTP 状态码和未本地化的后端 `detail`。 |
| Schedule 不可识别提示 | [ScheduleView.tsx](../../src/components/schedule/ScheduleView.tsx#L98) | `有 N 条记录的类型、状态或字段无法识别，已保留服务端数据，未提供操作。` | 纯数据契约与服务端持久化口吻。 |
| 小组件占位说明 | [DesktopAppView.tsx](../../src/components/apps/DesktopAppView.tsx#L177) / [TodoWidget.tsx](../../src/widgets/TodoWidget.tsx#L61) / [CalendarWidget.tsx](../../src/widgets/CalendarWidget.tsx#L98-L99) / [registry.ts](../../src/widgets/registry.ts#L101) | `页面还在搭建中，小组件目前作为这个应用的桌面快捷预览。` / `示例清单 · 未同步` / `日期展示 · 未同步记挂` / `示例清单，未同步后端` | 暴露开发半成品状态和「未同步后端」。 |

---

### 按模块完整明细

#### 1. Chat & Media

##### 1.1 普通聊天界面（对工程文案容忍度最低）
- **工作区与历史加载**：
  - [ChatWorkspaceStates.tsx](../../src/components/chat/ChatWorkspaceStates.tsx#L38) / [L111](../../src/components/chat/ChatWorkspaceStates.tsx#L111) / [L115](../../src/components/chat/ChatWorkspaceStates.tsx#L115)：`正在加载会话工作区`、`从会话列表中选择一项以查看持久化历史。`、`这个会话的当前历史为空，或只包含隐藏的运行时消息。`
  - [BubbleList.tsx](../../src/components/chat/BubbleList.tsx#L286-L287) / [chat-workspace-controller.ts](../../src/components/chat-workspace/chat-workspace-controller.ts#L940)：`历史游标无法继续，请稍后重读。`、`已加载接口可返回的历史`、`历史游标已失效。再次点击可重新读取当前位置；也可回到最新。`
  - [Bubble.tsx](../../src/components/chat/Bubble.tsx#L42-L45) / [L275](../../src/components/chat/Bubble.tsx#L275)：未知角色直接渲染 `<code>{message.rawRole}</code>`；`远程调用中 · 结果待确认` / `远程调用结果待确认`。
- **执行状态机与恢复文案**：
  - [ChatView.tsx](../../src/components/chat/ChatView.tsx#L787-L802)：`正在完成收尾，请等待。`、`执行状态待确认，请重新核对。`、`上次回复结果待确认，临时回复已保留`、按钮 `重新核对`。
  - [chat-send-controller.ts](../../src/application/chat-send/chat-send-controller.ts#L381-L946)：高频出现 `执行已终结`、`原执行`、`控制原执行`、`尚未确认终结`、`临时回复`、`停止请求结果尚未确认`。
  - [ChatExecutionFeedback.tsx](../../src/components/chat/ChatExecutionFeedback.tsx#L31) / [SubmissionRecovery.tsx](../../src/components/chat/SubmissionRecovery.tsx#L11-L19) / [Sender.tsx](../../src/components/chat/Sender.tsx#L320-L321)：`核对只读取状态，不会再次发送或重新生成`、`未完成或未确认的提交已暂存`、`当前执行结束或完成历史核对后可恢复`、`丢弃本地暂存`、`已接受的消息不要再次发送`。
  - [chat-send-errors.ts](../../src/application/chat-send/chat-send-errors.ts#L30-L214) / [assistant-failure.ts](../../src/domain/message/assistant-failure.ts#L27-L53)：`HTTP ${status}`、`连接读取已取消`、`发送响应暂时无法安全处理`、`请只重新读取状态`、`模型服务请求失败（provider，HTTP xxx）`、`错误类型 / 错误代码 / 请求 ID`。
- **消息编辑 / 删除 / 策略提示**：
  - [message-edit.ts](../../src/domain/message/message-edit.ts#L10-L33) / [message-delete.ts](../../src/domain/message/message-delete.ts#L9-L21)：`这条消息没有可编辑/可删除的持久化身份。`、`消息身份已变化`、`读回的正文与编辑内容不一致`、`删除接口未确认成功`、`删除后仍能读到这条消息`。
  - [chat-message-edit-policy.ts](../../src/components/chat-workspace/chat-message-edit-policy.ts#L11-L20) / [chat-message-delete-policy.ts](../../src/components/chat-workspace/chat-message-delete-policy.ts#L10)：`当前请求的 User 消息须等执行终结后编辑/删除。`、`这条旧消息含内嵌控制内容，暂不能安全地只编辑正文。`
  - [chat-sender-policy.ts](../../src/components/chat-workspace/chat-sender-policy.ts#L31-L131) / [chat-regenerate-policy.ts](../../src/components/chat-workspace/chat-regenerate-policy.ts#L23-L38)：`上一条执行尚未终结`、`正在通过历史记录确认保存状态`、`当前无法确认重新生成服务状态`、`当前无法确认模型可执行`、`当前连接缺少凭据`、`协议`。
- **搜索与附件**：
  - [GlobalChatSearch.tsx](../../src/components/chat/GlobalChatSearch.tsx#L28-L107) / [GlobalSearchSummary.tsx](../../src/components/chat/GlobalSearchSummary.tsx#L24) / [ChatSearchPanel.tsx](../../src/components/chat/ChatSearchPanel.tsx#L106)：`更早的公开记录`、`本批未找到匹配消息`、`每次继续只查一批`、`若续查已失效`、`扫描中…`；[ChatView.tsx](../../src/components/chat/ChatView.tsx#L457) / [L578](../../src/components/chat/ChatView.tsx#L578)：`身份失效`、`仍保留原消息身份`。
  - [attachment-drafts.ts](../../src/application/chat-media/attachment-drafts.ts#L59)：`上传未确认，文件已保留。请检查网络和文件后显式重试。`（`显式重试` 极度开发口吻）。
  - [AttachmentDrafts.tsx](../../src/components/chat/AttachmentDrafts.tsx#L18-L60) / [media-types.ts](../../src/domain/media/media-types.ts#L12)：使用二进制单位 `KiB` / `MiB` 而非 `KB` / `MB`。

##### 1.2 聊天设置与模型弹窗
- [ChatRequestParametersMenu.tsx](../../src/components/chat/ChatRequestParametersMenu.tsx#L54-L134)：`Temperature`、`当前接口暂不提供温度设置`、`当前接口不支持扩展思考`、`由上游决定`、`控制初始历史消息行选择`、`low`/`medium`/`high`/`xhigh`/`max`。
- [ChatAdvancedSettings.tsx](../../src/components/chat/ChatAdvancedSettings.tsx#L11-L47)：`HEART` / `DRIFT`、`Chat 与 Diary 共用`、`提供生成指令`、`向 AI 回显历史`。
- [ModelSelectionPanel.tsx](../../src/components/chat/ModelSelectionPanel.tsx#L39-L116) / [useMainModelSelectionDraft.ts](../../src/components/chat/useMainModelSelectionDraft.ts#L65-L119)：`尚未配置凭据`、`新会话默认（只读）`、`正在切换并确认…`、`服务未接受这组模型选择`、`接口格式`、`连接标识`、`接口标识`、`状态详情：{diagnostic}`。

##### 1.3 能力回执、只读原文弹窗与媒体卡片
- [capability-notice-presentation.ts](../../src/components/chat/capabilities/capability-notice-presentation.ts#L5-L8) / [capability-mappers.ts](../../src/domain/message/capability-mappers.ts#L28-L112)：`结果未注入 AI（上下文预算上限），已停止续写`、`续写响应`、`本次 AI 有界结果`、`按上下文预算截断`、`状态表示调用层结果，业务是否完成以实际返回回执为准`、`旧后端…更新 AionHome`。
- [legacy-system-projection.ts](../../src/domain/message/legacy-system-projection.ts#L32-L36)：`原始持久化内容未修改`、`不据此推断执行状态或调用身份`。
- [web-receipt-mappers.ts](../../src/domain/message/web-receipt-mappers.ts#L6-L10)：`证据未能交付模型`、`模型续写失败`、`候选来源未通过读取条件`。
- [habit-capability.ts](../../src/domain/message/habit-capability.ts#L148-L417) / [HabitReceiptCard.tsx](../../src/components/chat/capabilities/HabitReceiptCard.tsx#L186-L209)：`写入资格`、`业务日期`、`服务端写入结果`、`服务端代码`、`代码：{errorCode}`。
- [ReadonlyConversation.tsx](../../src/components/chat/ReadonlyConversation.tsx#L51) / [ReadonlyEvent.tsx](../../src/components/chat/ReadonlyEvent.tsx#L51-L55) / [readonly-event-presentation.ts](../../src/components/chat/readonly-event-presentation.ts#L10-L75)：`此消息没有可显示的公开文字`、`公开字段`、`公开记录`、`调用层完成`、`调用层状态不代表业务操作已完成`、`记录带有截断标记`。
- [MusicCard.tsx](../../src/components/media/MusicCard.tsx#L64-L66) / [media-client.ts](../../src/domain/media/media-client.ts#L46-L50) / [MarkdownRenderer.tsx](../../src/components/chat/MarkdownRenderer.tsx#L159)：`可靠的歌曲 ID`、`按需获取歌曲信息`、`音频范围响应不可用`、`AionHome 会话验证失败`、`[图片引用不可用]`。

##### 1.4 系统日志诊断弹窗（开发者面板，容忍度较高，仅列偏内部黑话处）
- [SystemLogDialog.tsx](../../src/components/chat/SystemLogDialog.tsx#L51-L79)：`页面内存预算`、`页面预算`。
- [SystemLogRequest.tsx](../../src/components/chat/system-log/SystemLogRequest.tsx#L25-L83)：`安全请求投影`、`捕获阶段`、`Provider 请求`。
- [SystemLogDiagnostics.tsx](../../src/components/chat/system-log/SystemLogDiagnostics.tsx#L60-L101)：原始字段 `score` / `vec_sim` / `kw_score` / `importance`、内部代号 `哨兵判断`、`Provider 返回 metadata`、`安全上游错误`。

---

#### 2. Settings（设置）

- **导航与公共组件**：
  - [SettingsView.tsx](../../src/components/settings/SettingsView.tsx#L43-L65)：`凭据`、`单次测试`、`服务端保活`、`Music 服务`、`Embedding 服务`、`只读模型`；[SettingsShell.tsx](../../src/components/settings/SettingsShell.tsx#L128) `已保存的数据可继续读取；草稿与未保存内容不跨版本保留`。
  - [SettingsReadbackStatus.tsx](../../src/components/settings/SettingsReadbackStatus.tsx#L10-L13) / [useSettingsReadback.ts](../../src/components/settings/useSettingsReadback.ts#L31-L32)：`正在保存并读取配置…`、`保存后的读取失败`、`重新读取`（且可能拼出后端原始 `detail.code` 或英文 Pydantic 校验报错）。
  - [SettingsCredentialActions.tsx](../../src/components/settings/SettingsCredentialActions.tsx#L22-L96)：`凭据`、`掩码`、`明文`、`凭据状态`。
  - [SettingsServiceAddress.tsx](../../src/components/settings/SettingsServiceAddress.tsx#L15-L77)：`目标地址`、`回显`、`请输入无内嵌凭据、查询参数或片段的 HTTPS 基础地址。`（RFC 术语）。
- **外观**：[SettingsAppearance.tsx](../../src/components/settings/SettingsAppearance.tsx#L65-L69) `无法读取服务端外观配置`、`正在读取外观配置…`；[ThemeColorDialog.tsx](../../src/components/settings/ThemeColorDialog.tsx#L136) `6 位 HEX 或三个 0–255 的 RGB 整数`。
- **API 与连接（工程感最重的子页）**：
  - [ConnectionShared.tsx](../../src/components/settings/connections/ConnectionShared.tsx#L11-L15)：`Registry v2 · 已持久化 v2 / 只读投影 v2`、`迁移诊断`、`延后绑定`。
  - [ConnectionsList.tsx](../../src/components/settings/connections/ConnectionsList.tsx#L36-L142) / [ConnectionDetail.tsx](../../src/components/settings/connections/ConnectionDetail.tsx#L66-L191)：`保存并读回`、`凭据快照已过期`、`写入已返回，读回尚未确认`、`不会自动重放写入`（并泄露裸 `snapshot.transport` 如 `direct`/`cloudflare_rest`）、`Base URL`、`Transport`、`Direct`、`非空白可见字符`、`明文 Key`、`掩码字符`、`显式查看/清除 Key`、`引用影响`。
  - [ConnectionProbe.tsx](../../src/components/settings/connections/ConnectionProbe.tsx#L33-L52)：裸协议枚举 `openai_chat_completions` 等、`非流式文本请求`、`上游`、`HTTP {status} · {code}`、`Input Tokens / Output Tokens`。
  - [ConnectionDeleteDialog.tsx](../../src/components/settings/connections/ConnectionDeleteDialog.tsx#L36-L43) / [ModelDiscovery.tsx](../../src/components/settings/connections/ModelDiscovery.tsx#L60-L81)：`不级联删除`、`不会自动重发删除`、`远端返回空模型列表`、`不支持分页`、`下一页游标`。
  - [registry-types.ts](../../src/domain/registry/registry-types.ts#L61-L95)：`上游`、`HTTP 错误`、`凭据快照`、`凭据引用`、`显式清除`、`Registry 安全契约`、`Session`、`连接字段无效`。
- **功能分配（Features）**：
  - [FeatureBindingsPage.tsx](../../src/components/settings/features/FeatureBindingsPage.tsx#L44-L98) / [FeatureBindingDialog.tsx](../../src/components/settings/features/FeatureBindingDialog.tsx#L54-L148)：`连接 ID`、`空值`、裸 `{usage} · {diagnostic}`、`并发修改`、`读回状态`、`Connection、Protocol 和 Model`、`不可打印字符`、`目录外模型`、`后端可能同时持久化 Registry v2`、`历史兼容绑定`。
  - [feature-bindings.ts](../../src/domain/registry/feature-bindings.ts#L9-L46)：`Main Conversation`、`Game Session`、`Diary 投喂`、`Quick Note Step1 请求`、`Feature Binding`、`显式覆盖`、`后端生命周期：${lifecycle}`、`Registry 诊断异常`。
- **MCP**：
  - [MCPShared.tsx](../../src/components/settings/mcp/MCPShared.tsx#L6)（每条报错末尾拼 `（HTTP ${status}）`）、[MCPPage.tsx](../../src/components/settings/mcp/MCPPage.tsx#L36-L128)、[MCPServerEditor.tsx](../../src/components/settings/mcp/MCPServerEditor.tsx#L45-L64)、[MCPConfirmDialog.tsx](../../src/components/settings/mcp/MCPConfirmDialog.tsx#L24-L31)、[MCPTools.tsx](../../src/components/settings/mcp/MCPTools.tsx#L40-L53)、[MCPAdvanced.tsx](../../src/components/settings/mcp/MCPAdvanced.tsx#L17-L21)、[mcp-client.ts](../../src/domain/mcp/mcp-client.ts#L17-L85)：`安全读回`、`后台初始化`、`回收连接`、`公开 URL / 私有地址`、`Endpoint`、`路径段`、`路径末段`、`安全拆分`、`回填`、`地址存在歧义`、`工具拓扑已变化`、`MCP 契约`、`最大链式追加深度`、`Session`。
- **Web / Speech / Music / Embedding / Advanced**：
  - 四个服务 Hook 共享同一套读回报错词库（[useWebSettings.ts](../../src/components/settings/web/useWebSettings.ts#L86-L133)、[useSpeechSettings.ts](../../src/components/settings/speech/useSpeechSettings.ts#L88-L134)、[useMusicSettings.ts](../../src/components/settings/music/useMusicSettings.ts#L102-L136)、[useEmbeddingSettings.ts](../../src/components/settings/embedding/useEmbeddingSettings.ts#L86-L124)）：`凭据引用已失效`、`保存回执`、`读回失败`、`读回状态与本次操作不一致`、`API 地址配置状态已确认`。
  - [WebSettingsPage.tsx](../../src/components/settings/web/WebSettingsPage.tsx#L37-L56)：`联网证据`、`联网许可`（与标题「联网访问」不统一）。
  - [SpeechSettingsPage.tsx](../../src/components/settings/speech/SpeechSettingsPage.tsx#L85-L161)：`语音合成 Provider`、裸 `mp3_44100_128`、`音频响应`、`分段合成`、RFC 地址校验。
  - [EmbeddingSettingsPage.tsx](../../src/components/settings/embedding/EmbeddingSettingsPage.tsx#L54-L57)：`只读`、`历史向量`、`向量空间不兼容`、`默认维度约定为 1024`、`开放修改前，需要先设计模型版本、向量重建和回滚机制。`
  - [SettingsAdvanced.tsx](../../src/components/settings/SettingsAdvanced.tsx#L54-L82) / [advanced-settings-client.ts](../../src/domain/advanced-settings/advanced-settings-client.ts#L19-L76)：`服务端缓存保活`、`Activity 后台检查时生效，与浏览器语音播放保活无关`、`回复间隔阈值`、`后端返回的配置格式无效`。

---

#### 3. Activity / Location / Schedule

- **Activity**：
  - 遥测与存储词：[activity-presentation.ts](../../src/application/activity/activity-presentation.ts#L16-L41) / [PhoneStatusPanel.tsx](../../src/components/activity/PhoneStatusPanel.tsx#L31-L61)（`采样已过期`、`尚未收到采样`、`采样时间异常`、`有效采样 / 最近采样`、`正在读取电量…`）；[ActivityTimeline.tsx](../../src/components/activity/ActivityTimeline.tsx#L29-L102)（`连续 N 条上报`、`已呈现 N / M 条事件`、`分组内原始事件`）；[ActivityDialogs.tsx](../../src/components/activity/ActivityDialogs.tsx#L10-L35)（`JSONL 日志文件`、`手机状态快照`、`十分钟窗口的规则整理`、`时长为后端估算`、`已观测事件`、`窗口时间按服务端原文展示；接口未提供每个窗口的完整日期，页面不据此推断跨日日期。`）。
  - 编码/协议报错：[activity-state.ts](../../src/application/activity/activity-state.ts#L31-L35) / [WifiNetworkDialog.tsx](../../src/components/activity/WifiNetworkDialog.tsx#L16-L61)（`1–32 个 UTF-8 字节、无控制字符`、`未通过校验`、`当前会话`、`SSID`）；[activity-types.ts](../../src/domain/activity/activity-types.ts#L20) / [device-context-types.ts](../../src/domain/device-context/device-context-types.ts#L33)（`接口返回的数据不符合契约`）；[ActivityFeedback.tsx](../../src/components/activity/ActivityFeedback.tsx#L11-L28)（`重新读取...`、排查信息裸露 JS key 与 error code、`实时连接受限/中断`）。
  - 其他：[ActivityLinkageDetails.tsx](../../src/components/activity/ActivityLinkageDetails.tsx#L14-L18)（`原有的活动联动设置`、`规则摘要`）；[activity-controller.ts](../../src/application/activity/activity-controller.ts#L115-L134)（`已关闭 AI 手机状态读取`、`活动日志文件`）。
- **Location**：
  - [LocationView.tsx](../../src/components/location/LocationView.tsx#L48-L71) / [location-controller.ts](../../src/application/location/location-controller.ts#L79-L107)：`刷新显示`、`实时连接`、`操作已提交，但配置尚未重新读取成功…当前草稿已保留`、`已重新读取最近上报的数据`、`执行时使用服务端最新记录，会替换家庭坐标及对应草稿…状态与距离在后续上报时重新计算`。
  - [LocationAdvanced.tsx](../../src/components/location/LocationAdvanced.tsx#L14-L41) / [LocationPois.tsx](../../src/components/location/LocationPois.tsx#L23-L51) / [LocationCredentials.tsx](../../src/components/location/LocationCredentials.tsx#L17-L21)：`POI 搜索半径`、`附近 POI`（同页又叫「附近地点」）、`家庭坐标 · GCJ-02`、`保存位置参数`、`高德 Web 服务 Key`、`关键词不能包含「|」`、`使用「xxx」继续查询`。
  - [location-draft.ts](../../src/application/location/location-draft.ts#L36) / [LocationOverview.tsx](../../src/components/location/LocationOverview.tsx#L14-L32)：`请输入有效的 HH:mm 时间`、`等待设备上报`、`尚无上报记录`。
- **Schedule**：
  - [schedule-controller.ts](../../src/application/schedule/schedule-controller.ts#L19-L139) / [ScheduleFeedback.tsx](../../src/components/schedule/ScheduleFeedback.tsx#L9-L10)：`内容或时间未通过后端校验`、`操作已返回，正在重新读取并核对记录状态`、`操作结果尚未核实…不会自动重发`、`查岗已标记取消`、`重新读取核对`、`已核对列表，允许继续新建`。
  - [ScheduleCancelDialog.tsx](../../src/components/schedule/ScheduleCancelDialog.tsx#L14)：`记录会标记为已取消，保留在后端。若已进入触发流程，即使随后标记取消，也不保证撤回正在进行的截图或回复。`
  - [ScheduleCreateDialog.tsx](../../src/components/schedule/ScheduleCreateDialog.tsx#L35-L80)：`正在确认服务器时区…`、`服务器时间 · ${state.zone}`、`不确定的事项可在正文保留 [?] 标记`、`未知的创建结果仍需在列表中核对`。
  - [ScheduleCameraStatus.tsx](../../src/components/schedule/ScheduleCameraStatus.tsx#L25-L31) / [ScheduleView.tsx](../../src/components/schedule/ScheduleView.tsx#L67-L98)：`摄像头当前正在运行 / 未运行 / 状态暂时未知`、`摄像头设置（旧版）`、`有 N 条记录的类型、状态或字段无法识别，已保留服务端数据，未提供操作。`、`等待触发 / 已触发`。

---

#### 4. Diary / Quick Note / Memory

- **Diary**：
  - 概念黑话：[DiaryAutoFeed.tsx](../../src/components/diary/DiaryAutoFeed.tsx#L9-L21) / [DiaryFeedAction.tsx](../../src/components/diary/DiaryFeedAction.tsx#L26-L55) / [DiaryQuickExtract.tsx](../../src/components/diary/DiaryQuickExtract.tsx#L13) / [DiaryExtractionPreview.tsx](../../src/components/diary/DiaryExtractionPreview.tsx#L19-L48)（`自动投喂记忆`、`手动启动日记投喂`、`替换草稿并重新投喂`、`提取日记`、`日记草稿预览`、`未找到有效的【正文】结构`、`重要度（0–1）`）。
  - 协议/读回文案：[DiaryChatView.tsx](../../src/components/diary/DiaryChatView.tsx#L53-L107)（`Diary Chat`、裸 `{state.entry.status}`、`命令可能再次执行`）；[diary-chat-send.ts](../../src/application/diary-chat/diary-chat-send.ts#L19-L108)（`连接结束但未收到完整身份及保存回执`、`已执行的命令不会回滚`、`已保存的替换`、`API 地址`）；[diary-actions-controller.ts](../../src/application/diary-reader/diary-actions-controller.ts#L29-L125) / [diary-chat-controller.ts](../../src/application/diary-chat/diary-chat-controller.ts#L67-L95)（`读回内容不一致`、`历史读回与操作结果不一致`、`不会自动重复提交`、`核对结果`）；[DiaryFeedback.tsx](../../src/components/diary/DiaryFeedback.tsx#L14)（`上次读取的索引`）；[DiaryModelSelection.tsx](../../src/components/diary/DiaryModelSelection.tsx#L33)（`兼容配置（尚未独立保存）`）；[DiaryEditor.tsx](../../src/components/diary/DiaryEditor.tsx#L52)（`保留服务端原值`）；[diary-types.ts](../../src/domain/diary/diary-types.ts#L32)（`不符合约定`）。
- **Quick Note**：
  - 流水线与格式词：[QuickNoteSection.tsx](../../src/components/quick-note/QuickNoteSection.tsx#L8-L9) / [QuickNoteDialogs.tsx](../../src/components/quick-note/QuickNoteDialogs.tsx#L20-L86) / [QuickNoteFeedback.tsx](../../src/components/quick-note/QuickNoteFeedback.tsx#L9) / [quick-note-controller.ts](../../src/application/quick-note/quick-note-controller.ts#L111-L172)（`Step 1 重跑辅助模型`、`Step 2 重跑主模型`、`显式覆盖`、`补写请求`）；[quick-note-content-presentation.ts](../../src/components/quick-note/quick-note-content-presentation.ts#L63)（`原始摘要（非 JSON）`）；[QuickNoteProse.tsx](../../src/components/quick-note/QuickNoteProse.tsx#L28-L29)（正文标签直接展示英文 `HEART` / `DRIFT`）。
  - 业务日界与运维日志：[QuickNoteConfig.tsx](../../src/components/quick-note/QuickNoteConfig.tsx#L23-L77) / [QuickNoteControls.tsx](../../src/components/quick-note/QuickNoteControls.tsx#L62) / [quick-note-mappers.ts](../../src/domain/quick-note/quick-note-mappers.ts#L13-L24) / [quick-note-config.ts](../../src/domain/quick-note/quick-note-config.ts#L13-L21)（`业务时区`、`业务日界`、`截止小时`、`日期契约不可用`、`0–23 的整数`、`不会自动排序`、`正在读回…`）；[QuickNoteLogs.tsx](../../src/components/quick-note/QuickNoteLogs.tsx#L5-L41)（页面直接提供 `运行日志`、`详细原始日志` 与 `[INFO]`/`[ERROR]` 级日志流）。
  - 服务端与状态码：[QuickNoteEditor.tsx](../../src/components/quick-note/QuickNoteEditor.tsx#L32-L53) / [quick-note-state.ts](../../src/application/quick-note/quick-note-state.ts#L46-L50) / [quick-note-config-controller.ts](../../src/application/quick-note/quick-note-config-controller.ts#L20-L84) / [quick-note-types.ts](../../src/domain/quick-note/quick-note-types.ts#L68)（`服务端最新正文`、`主模型生成未完成（502）`、`请求未通过后端校验`、`速记接口返回格式异常`、`分页响应不匹配`）。
- **Memory**：
  - 队列与来源机制：[MemoryView.tsx](../../src/components/memory/MemoryView.tsx#L68) / [MemoryManagementFeedback.tsx](../../src/components/memory/MemoryManagementFeedback.tsx#L8-L20) / [MemoryConfirmDialog.tsx](../../src/components/memory/MemoryConfirmDialog.tsx#L14-L31) / [MemoryActions.tsx](../../src/components/memory/MemoryActions.tsx#L33-L37) / [useMemoryList.ts](../../src/components/memory/useMemoryList.ts#L123)（`已入队的历史来源`、`增量消息`、`待总结队列`、`确认删除并入队`、`保留记忆 ID`、`精确来源`、`批量总结`、`来源请求已确认，请查看任务状态`、`此操作没有内置恢复`）。
  - 写入/向量/报错：[MemoryListStates.tsx](../../src/components/memory/MemoryListStates.tsx#L72)（`当记忆被写入后，它们会安静地出现在这里。`）；[memory-management-service.ts](../../src/application/memory-management/memory-management-service.ts#L5-L37)（`记忆向量生成失败`、`辅助模型未能完成总结`、`HTTP ${status}`、`响应格式异常`、`当前会话`）；[MemoryEditDialog.tsx](../../src/components/memory/MemoryEditDialog.tsx#L29-L61)（`0 到 1 之间的数字`、`保留原值`，且创建弹窗叫「重要性」、编辑与筛选叫「重要度」不统一）；[MemorySourceDialog.tsx](../../src/components/memory/MemorySourceDialog.tsx#L33) / [ReadonlyConversationDialog.tsx](../../src/components/chat/ReadonlyConversationDialog.tsx#L22-L23)（`可追溯的来源`、`时间范围内的聊天记录`）。

---

#### 5. Habits / Menstrual / Desktop & Widgets

- **Habits**：
  - 业务日期与跨模块泄露：[HabitsView.tsx](../../src/components/habits/HabitsView.tsx#L102)（`正在同步业务日期…`）；[HabitDayEditor.tsx](../../src/components/habits/HabitDayEditor.tsx#L233)（`业务日期已更新为…`）；[HabitFormModal.tsx](../../src/components/habits/HabitFormModal.tsx#L130-L538)（`合法的 HEX 颜色值`、`下一业务日起生效`）；[habits-client.ts](../../src/domain/habits/habits-client.ts#L172-L212)（`日界已变更，先前的归档或恢复将在原业务日期生效`、`速记业务日时区配置不可用`——直接暴露了打卡依赖速记的内部配置！）。
  - AI 能力设置黑话：[HabitAISettingsView.tsx](../../src/components/habits/HabitAISettingsView.tsx#L13-L77)（`AI 能力接入`、`上下文注入`、`在对话上下文中提供今日打卡近况`、`按需调用能力`、`查询打卡数据`、`正在读取打卡设置`）。
  - 读回/刷新词：[useHabitAISettings.ts](../../src/components/habits/useHabitAISettings.ts#L55-L58)、[useHabitsHome.ts](../../src/components/habits/useHabitsHome.ts#L126)、[useHabitDetail.ts](../../src/components/habits/useHabitDetail.ts#L208-L230)、[HabitDetailView.tsx](../../src/components/habits/HabitDetailView.tsx#L380)（`未收到保存确认，已重新读取设置`、`统计刷新失败`、`月历或历史刷新失败`、`重新刷新`、`已更新习惯配置`）。
- **Menstrual**：
  - [MenstrualCalendar.tsx](../../src/components/menstrual/MenstrualCalendar.tsx#L139-L150)：可见图例 `范围草稿`、`草稿开始日/结束日`。
  - [MenstrualDateDetail.tsx](../../src/components/menstrual/MenstrualDateDetail.tsx#L142-L181) / [menstrual-calendar.ts](../../src/components/menstrual/menstrual-calendar.ts#L134-L135)：`已存结束估算`、`此前在预计开始参考范围内`、`预计日期超出可显示范围`、`预测数据不足`。
  - [MenstrualStatistics.tsx](../../src/components/menstrual/MenstrualStatistics.tsx#L104-L114)：`完整周期样本`、`实际结束样本`、`预计结束样本`。
  - [MenstrualView.tsx](../../src/components/menstrual/MenstrualView.tsx#L244-L280) / [MenstrualPeriodActions.tsx](../../src/components/menstrual/MenstrualPeriodActions.tsx#L122-L123) / [menstrual-client.ts](../../src/domain/menstrual/menstrual-client.ts#L164-L197)：全页高频 `读取 / 重新读取`、`正在提交经期记录`、`每日明细`、`已记录实际结束日`、`保留当前值`、`点击日期摘要可单独重选`、`调整后的范围会排除已有每日记录`。
- **Desktop / Apps / Widgets**：
  - [DesktopAppView.tsx](../../src/components/apps/DesktopAppView.tsx#L85) / [L177](../../src/components/apps/DesktopAppView.tsx#L177)：`最近上报的位置`、`页面还在搭建中，小组件目前作为这个应用的桌面快捷预览。`
  - [CalendarWidget.tsx](../../src/widgets/CalendarWidget.tsx#L98-L99) / [TodoWidget.tsx](../../src/widgets/TodoWidget.tsx#L23-L61) / [EditorialPanels.tsx](../../src/components/desktop-v2/EditorialPanels.tsx#L26) / [registry.ts](../../src/widgets/registry.ts#L46-L101)：`日期展示 · 未同步记挂`、`待办示例`、`示例清单 · 未同步`、`示例清单，未同步后端`。
  - [Desktop.tsx](../../src/widgets/Desktop.tsx#L307-L737)：`外观配置暂不可编辑`、`实验桌面`、`当前占用 X/3 行`、`2×2 · 可添加`。
- **Calendar（`src/components/calendar/**`）**：未发现以上两类问题。
