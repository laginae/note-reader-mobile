# Cozy Read Aloud Mobile 2.6.2

- Updated HTML parsing to htmlparser2 12.0.0 with domutils 4.1.2. Excessively deep or large HTML trees are rejected during parsing, including hidden sections. The outline uses the same limits as reading.
- Improved mini outline focus, hover and touch behavior. The floating player now keeps the same hit area as the full-body cat on touch screens.
- No settings migration or new desktop permissions. Background playback, auto-follow and OCR remain experimental. Checks used automated tests and a simulated touch browser, not a physical phone.

## 中文

- HTML 解析依赖升级至 htmlparser2 12.0.0 和 domutils 4.1.2。解析时即限制节点总数和嵌套深度，隐藏内容也计入限制。生成目录和朗读使用相同的限制。
- 改进迷你目录的键盘焦点、悬停和触屏操作。触屏上全身小橘猫的定位框与显示尺寸保持一致。
- 不迁移现有设置，不引入桌面权限。后台播放、自动跟随和 OCR 仍为实验性功能。已进行自动化测试和浏览器触屏模拟，未做手机真机验证。
