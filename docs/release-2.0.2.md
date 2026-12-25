# Cozy Read Aloud Mobile 2.0.2

- **PDF reading:** Separate side-by-side abstracts and keywords. Skip verified vector figure labels, retain captions and reconstruct rows of clearly ruled tables. Selection-only reading stays within the selected text.
- **Equations:** Group multi-line numbered and conditional displays more reliably in Smart mode. Concise speech keeps in-text references, reads numeric alternatives and distinguishes parenthesized superscript labels from ordinary powers.
- **Highlighting:** Use the same formula pauses and row positions for speech and highlights, including repeated short labels.
- **MiMo:** Ask for a single pass and avoid reusing audio generated with the previous instruction. This is a mitigation, not a guarantee against repeated words.

Includes [Note Reader Core 0.4.4](https://github.com/laginae/note-reader-core/releases/tag/0.4.4). Tested with automated checks, not on physical phones or tablets. Background playback, auto-follow and OCR remain experimental and off by default.

## 中文

- **PDF 版面：** 分开朗读并排的摘要与关键词。跳过可靠识别的矢量图内标签，保留图题。单元格边界明确时按行读表，仅朗读选区时不扩展到整张表。
- **公式：** 智能模式更准确地归组多行编号公式和条件表达式。简洁模式保留正文式号引用，区分数字备选值与区间、带括号的单值上标与普通幂次。
- **高亮：** 复用朗读时的公式停顿和表格行位置，改善短标签重复出现时的定位。
- **MiMo：** 明确要求按顺序朗读一遍，不再复用旧指令生成的语音缓存。不能保证语音服务完全不重复。

已内置核心库 0.4.4。本版完成自动化测试，尚未进行手机或平板真机验证。后台播放、自动跟随和移动 OCR 仍为实验性功能，默认关闭。
