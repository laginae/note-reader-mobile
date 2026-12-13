# Cozy Read Aloud Mobile 2.0.1

- Changing a custom speech API (BYOK) or remote CosyVoice endpoint no longer triggers extra saves when Obsidian reports programmatic changes to the consent switch or key selector. An incomplete BYOK configuration stays off with one notice.
- Events from replaced or closed settings panels can no longer grant permission or change a key selection. Switching providers still requires a fresh selection and permission. Updating the plugin does not reset existing preferences.
- Mobile continues to require HTTPS. The desktop-only local HTTP server option is not included.

Thanks to [@anishgoyal1108](https://github.com/anishgoyal1108) for reporting the related desktop toggle behavior in [PR #2](https://github.com/laginae/note-reader-cosyvoice/pull/2). Mobile uses a switch rather than the desktop confirmation dialog.

**Validation:** Automated tests with simulated control callbacks and synthetic data. No physical iPhone, iPad or Android device testing for this release. Background playback, auto-follow and mobile OCR remain experimental and off by default.

## 中文

- 修复修改自定义语音 API（BYOK）或远程 CosyVoice 地址时，更新授权开关和密钥选择器可能导致重复保存的问题。配置不完整时，尝试开启 BYOK 只提示一次，开关保持关闭。
- 设置页重绘或关闭后，旧控件的回调不能再授权或更改密钥选择。切换接口仍需重新选择密钥并授权。升级不会重置已有偏好。
- 移动版仍要求 HTTPS，未引入桌面专用的本机 HTTP 服务。

感谢 [@anishgoyal1108](https://github.com/anishgoyal1108) 在[桌面版 PR #2](https://github.com/laginae/note-reader-cosyvoice/pull/2) 中反馈相关开关问题。移动版使用授权开关，没有桌面版的二次确认弹窗。

**验证范围：** 使用模拟控件回调和虚构数据进行自动化测试，未在 iPhone、iPad 或 Android 真机上验证本版。后台播放、自动跟随和移动 OCR 仍为实验性功能，默认关闭。
