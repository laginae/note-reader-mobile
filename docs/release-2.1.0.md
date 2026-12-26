# Cozy Read Aloud Mobile 2.1.0

**Shadowing for listening and speaking practice.** Open **Reading, outline and export → Shadowing** or use the command palette. Choose the mode before starting for the best sentence boundaries. It is off by default and lasts for one reading.

- Loop the current sentence, play each sentence 2, 3 or 5 times including the first pass, or loop a selection-only reading.
- Leave no gap, wait 1, 2 or 3 seconds, or match the playback length between passes. Choose **Off** to continue normally.
- Repeats reuse synthesized audio. Sentence splitting can increase initial requests. Buffered audio without reliable sentence timings and long sentences split at a length limit repeat by audio part. An incomplete selection cache ends the loop instead of requesting the missing audio. The system voice speaks each pass through the device rather than a plugin API.

Includes [Note Reader Core 0.5.0](https://github.com/laginae/note-reader-core/releases/tag/0.5.0). Verified with automated tests, not on physical devices. Background playback, auto-follow and OCR remain experimental and off by default.

## 中文

**新增跟读模式。** 从「朗读、目录与导出 → 跟读模式」或命令面板进入。建议在开始前开启，方便按句准备音频。默认关闭，仅用于一次朗读。

- 可循环本句、每句播放 2、3 或 5 遍（含第一遍），也可以只读选中文字并循环整个选区。
- 两遍之间可不留间隔、留 1、2、3 秒，或与朗读时长相同。选「关闭」继续普通朗读。
- 重复播放复用已合成的音频。逐句合成可能增加首次请求次数。已缓冲且无可靠句子时间戳的内容、因长度上限拆开的长句按音频小段重复。选区缓存不完整时结束循环，不自动重新合成。系统语音每遍由设备重新朗读，不调用插件的在线接口。

已内置朗读核心库 0.5.0。已通过自动化测试，尚未在真机验证。后台播放、自动跟随和 OCR 仍为默认关闭的实验性功能。
