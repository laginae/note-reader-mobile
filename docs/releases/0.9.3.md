# Cozy Read Aloud Mobile 0.9.3

- Return to unchanged Markdown notes and local HTML after switching files or rebuilding a view. Highlights are restored only when the source can be verified.
- A paused PDF can redraw its highlights when the viewer or page becomes available, without waiting for the next audio segment.
- Auto-follow rechecks the destination after layout settles. Pinching to zoom and gestures in an old pane no longer pause following in the current pane. Manual browsing still pauses it; return to the reading position in the mini outline to resume.
- Clean up pending mini-outline layout work when a view closes.

**Validation:** Automated tests and a narrow Obsidian desktop layout with simulated playback, not physical iPhone, iPad or Android testing. Auto-follow and background playback remain experimental and off by default.

## 中文

- 切换文件或重建视图后，重新核对未改动的 Markdown 笔记及本地 HTML，匹配后恢复高亮。
- 暂停时重新打开 PDF，阅读器或页面加载完成后即可恢复高亮，不必等下一段音频。
- 布局稳定后重新检查跟随位置。双指缩放和旧窗格的手势不再误暂停当前窗格的跟随。手动浏览仍会暂停跟随，在迷你目录中返回朗读位置即可恢复。
- 视图关闭时清理迷你目录待执行的布局任务。

**验证范围：** 已完成自动化测试，以及桌面 Obsidian 窄屏布局和模拟播放验证。尚未在 iPhone、iPad 或 Android 真机上验收。自动跟随和后台播放仍为实验性功能，默认关闭。
