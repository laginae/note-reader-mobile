# Cozy Read Aloud Mobile 2.4.0

Long PDFs can start before every page has been processed.

- Shadowing now has previous/next, pause, skip-wait and exit controls. Recalling a practice preset is optional and never turns on shadowing automatically. Repeats reuse prepared audio. Preparing new text by sentence may increase the initial request count. With no reliable timing, controls use the available audio part.
- Choose up to three additional actions under **More floating control options**. All three slots start empty. Try Replay, Locate and Shadowing.
- Preview the current PDF page or just the selection on your device. Review detected changes where available. This does not start speech or contact a voice provider.
- Improved sentence boundaries, pronunciation expansion, Unicode handling and selection replay. No new permissions.
- While more pages are being prepared, the timeline covers the loaded portion. Export waits for the rest. System speech uses the device for every pass. Background audio, automatic following and single-page OCR remain experimental and off by default. Device checks are still pending.

[PDF test cases](https://github.com/laginae/note-reader-mobile/blob/2.4.0/docs/pdf-review-2.4.md)

## 中文

长 PDF 分批准备，正文就绪后可以先听。

- 跟读时可切换上一个和下一个练习单位、暂停、跳过间隔或退出。可选择记住次数和间隔，不自动开启跟读，不保存选区。没有可靠时间戳时按音频小段操作。重复播放复用已准备的音频；逐句准备新文字可能增加首次请求次数。
- 在“更多悬浮按钮选项”中可选配三个附加按钮，默认都不显示。推荐重听、定位、跟读模式。
- 支持在本机预览 PDF 本页或选区，查看能可靠识别的处理示例。预览不启动合成，也不会把文字发给语音服务。
- 修正英文变量、称谓和编号附近的分句，改善特殊字符、术语分段和退出循环后的状态。无新增权限。
- 长 PDF 解析期间进度以已准备的部分为准，导出前等待完整范围。系统语音由设备每遍朗读。后台播放、自动跟随、单页 OCR 仍为实验性功能，默认关闭，尚待真机验证。
