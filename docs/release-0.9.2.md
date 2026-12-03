# Cozy Read Aloud Mobile 0.9.2

- Use Note Reader Core 0.4.2 for PDF display-block grouping and bounded resume metadata. Smart mode now omits two aligned display equations and their intervening right-hand number together, without consuming adjacent prose. Explicit formula mode is unchanged.
- Add **Auto-follow reading (experimental)** under Playback. Off by default. It locates the beginning of each newly highlighted segment in Markdown, local HTML and text PDFs; manual touch/wheel browsing pauses follow for that session. Return to reading in the mini outline to resume. A new reading session starts with independent follow state.
- With both saved positions and device audio reuse enabled, online audio can resume within the original cached part after the prepared text, audio identity, synthesis settings and permission checks succeed. Missing, changed, legacy or unseekable audio falls back to the saved segment start. Ambiguous/absent text anchors ask for a new selection rather than guessing.
- Unchanged Markdown text is not invalidated by an autosave timestamp alone. Source edits still invalidate the highlight.

**Limitations:** This release has automated WebView/DOM and audio-event tests, not iPhone, iPad or Android physical-device validation. Auto-follow and background playback remain experimental. System speech resumes from a segment, not a saved second. Following is segment-level, not word/sentence timing or a promise to show an oversized paragraph at once. WebView storage eviction can remove reusable audio at any time.

## 中文

- 同步桌面 1.8.5 适用的 PDF 公式编号归组规则，通过核心库 0.4.2 复用，保留完整读法及正文保护。
- “播放”设置新增默认关闭的“自动跟随朗读（实验性）”：随新分段定位，手动滑动暂停本次跟随；在迷你目录中返回朗读位置后恢复。新会话不继承旧暂停状态。
- 同时开启保存朗读位置和本机音频复用后，仅在原文摘要、同一份音频、配置及授权都能核对时从段内续听；否则从保存段首开始。原文无法唯一定位时提示重新选择。旧记录继续可用。
- 笔记自动保存仅更新时间、未改变原文时，不再误判高亮失效。
- **未做移动端真机验收。** 自动跟随及后台播放仍为实验性功能；系统语音不支持保存秒数恢复，跟随不是逐词或逐句滚动。
