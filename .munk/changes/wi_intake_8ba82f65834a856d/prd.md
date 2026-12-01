# REQ-0366：@dawnchat/assistant-chat-ui 新增独立 Compaction 消息类型与折叠分割线组件（0.1.19）

## 目标

背景痛点：OpenCode v2.4.2 将 compaction 提升为独立顶层消息（running/completed/failed，含摘要 Markdown、token 用量与错误详情），但 @dawnchat/assistant-chat-ui@0.1.18 将其压平为单行 step 文本，丢弃摘要且把进行中/失败态误报为已压缩。
预期变化：在 assistant-sdk/assistant-chat-ui 中新增一等 compaction 渲染项类型、parseCompactionPart 适配器与 ChatPartCompaction 横向分割线组件（三态分化、紧凑用量、默认折叠可展开 Markdown 摘要、支持多语言文案 prop），并同步升版至 0.1.19（含 package-lock.json）以便合入 main 后经既有 workflow 自动发布。
价值分类：user（人类拍板直通，Step 1）。

必读技术参考文档（已核验三仓源码，严禁偏离或重复调研）：
- /Users/zhutao/.munk-maintain/worker-home/company/notes/2026-12-01-compaction-message-ui-design.md（第二节全部规格）
- /Users/zhutao/.munk-maintain/worker-home/company/backlog/REQ-0366.md

边界约束：零 forbiddenGlobs，不动 .github/workflows/** 与 agents/**；向后兼容所有既有消息类型与调用方。

## 验收

- ac-1: 公开支持 compaction 消息渲染项类型及结构化解析（涵盖 running/completed/failed 状态、触发原因、摘要正文、错误与错误类型、token 用量）；输入缺失 status 时安全回落为 completed，既有非 compaction 消息行为零回归
- ac-2: 三态视觉清晰分化且零误报——running 展示压缩进行中提示；completed 展示横向时间线分割线、标签、触发原因与紧凑用量（有值时）；failed 展示告警分割线并区分取消/中断/失败及错误详情（失败态不展示摘要）
- ac-3: 摘要正文默认折叠不污染对话流，点击展开按钮后以安全清洗的 Markdown 视图展示完整摘要并可再次收起；无摘要时不渲染无效展开按钮
- ac-4: 聊天消息列表与分片渲染器支持可选的 compaction 文案配置（缺省提供自然英文默认文案），新增组件、解析能力与类型均从包入口完整导出
- ac-5: 包版本与 lockfile 同步升级至 0.1.19；新增单测覆盖三态渲染、摘要折叠展开交互与向后兼容解析，全量 typecheck、test、build 门禁零错误通过
