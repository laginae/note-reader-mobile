# Cozy Read Aloud Mobile 2.0.0

The mobile and desktop editions now share a version number. They remain separate plugins. Update the mobile plugin in place; the ID and minimum Obsidian version (1.11.4) are unchanged.

- **Find a passage while paused.** Drag the full timeline in the expanded player to preview the time, nearby text and available heading or page. The lighter track shows ready audio. System speech jumps to segment starts; seekable audio supports finer positioning.
- **Resume on your terms.** Jumping between segments keeps playback paused. Replay the current part, or enable natural pauses and a 1 or 2 second rewind after a 30 second pause on seekable audio. Both settings default to off.
- **Set pronunciation** for selected terms before the next session. Online voices receive the substituted text.
- **Optional prefetch** can shorten transition parts at 1.5x or faster. This may add requests and charges. The one-part lookahead limit stays in place. Cached resume can reconstruct the saved split when the original audio is still valid.

**Testing and limitations:** Automated tests and a narrow desktop Obsidian layout with simulated playback, not physical iPhone, iPad or Android testing. Background playback, auto-follow and mobile OCR remain experimental and off by default. The optional OCR pack is separate.

## 中文

移动版从 0.9.3 升至 2.0.0，与桌面版对齐版本号，仍为独立插件。直接更新原移动版即可，插件 ID 和最低 Obsidian 版本（1.11.4）不变。

- **暂停时找位置**：在展开的播放器中拖动全文进度，预览时间、附近文字及可识别的标题或页码。浅色轨道表示备好的音频。系统语音按段首跳转，可定位音频支持更细的段内跳转。
- **重听与续听**：暂停时切换段落仍保持暂停，可重听当前小段。自然停顿与暂停满 30 秒后回听 1 秒或 2 秒默认关闭，回听限可定位音频。
- **读音纠正**：为选中的短词设置读音，下次朗读生效。使用在线音色时，替换后的文字会发送给服务商。
- **可选预取**：1.5 倍速及以上可能缩短过渡音频，仍最多预取一份，可能增加请求和费用。缓存有效时，续听可还原先前保存的音频分段。

**验证范围**：已进行自动化测试和桌面 Obsidian 窄屏模拟播放，未经 iPhone、iPad 或 Android 真机验证。后台播放、自动跟随和移动 OCR 仍为实验性功能，默认关闭。OCR 资源包单独提供。
