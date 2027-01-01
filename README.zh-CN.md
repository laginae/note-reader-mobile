<img src="docs/images/cozy-cat.png" alt="CozyCat Read Aloud Mobile：戴着耳机、抱着书本的小猫" width="76" align="right">

# CozyCat Read Aloud Mobile

[English](README.md) | [简体中文](README.zh-CN.md)

**在手机或平板上听 Obsidian 笔记、PDF 和本地 HTML。**

选一段文字听，或在迷你目录里选一节开始朗读。想换个地方接着听，先暂停，拖动进度条看看附近的文字，再点继续。

[安装与开始](#安装与开始) · [选择音色](#选择音色) · [使用指南](docs/guide.zh-CN.md) · [隐私边界](#隐私边界)

[3.2.0](docs/releases/3.2.0.md) · 改进 PDF 选区定位和播放时的原文标记。直接更新即可保留设置。[全部更新日志](CHANGELOG.md)

自动跟随和后台播放仍为实验性功能，默认关闭。[设备兼容性](#真机验证)

## 操作演示

### 只听选中的一段

打开朗读工具栏，选中一段文字，选择**朗读选中文字**，再点播放。

<img src="docs/images/cozycat-selection.gif" alt="在移动端工具栏里选取朗读范围，播放高亮段落，暂停并继续。" width="340">

### 从迷你目录朗读一节

固定目录，点选章节标题。打开「目录选项」，点章节名旁的箭头，选择**只朗读本节**。在目录中暂停后，还可以点右下角的小猫继续朗读。小猫是可选的悬浮按钮样式。

<img src="docs/images/cozycat-mini-outline.gif" alt="固定迷你目录，选中章节，展开章节操作并朗读本节。暂停、取消固定后，点小猫继续。" width="340">

[触屏模拟说明与早期操作演示](docs/media/README.md)

## 安装与开始

1. **安装插件。** 请先备份仓库。在 Obsidian 1.11.4 或更高版本中打开「设置 → 第三方插件 → 浏览」，搜索并启用 [CozyCat Read Aloud Mobile](https://community.obsidian.md/plugins/note-reader-mobile)。
2. **选一个音色。** 已有 OpenAI API 额度，可以试用 [OpenAI Realtime](#openai-realtime)。如果只想先听一段，保留默认的设备系统语音即可，不需要密钥。
3. **开始听。** 打开笔记或能选中文字的 PDF，在命令面板中执行「Show reading toolbar」（显示朗读工具栏）。选择「朗读当前文件」或「朗读选中文字」，再点播放。

如需浏览和朗读本地 HTML 文件，请另外安装并启用 **HTML Reader**。请避免在同一仓库同时启动桌面版和移动版朗读。

[手动安装](docs/guide.zh-CN.md#手动安装) · [移动版与桌面版对比](docs/guide.zh-CN.md#移动版与桌面版)

## 选择音色

默认使用**设备系统语音**，无需 API 密钥。要使用在线音色，请在「语音引擎」中选择服务并授权。更换自定义服务地址后需重新授权。

[小米 MiMo](docs/guide.zh-CN.md#小米-mimo) · [OpenRouter](docs/guide.zh-CN.md#openrouter) · [Azure、自定义接口和远程 CosyVoice](docs/guide.zh-CN.md#其他在线音色)

### OpenAI Realtime

这项实验性功能需要 OpenAI API 密钥、模型权限和可用额度。建议先试听一小段，再朗读长文。[配置步骤、费用与限制](docs/guide.zh-CN.md#openai-realtime)

## 常用操作

- **跟着原文听。** 点荧光笔标记正在朗读的段落。高亮和[自动跟随](docs/guide.zh-CN.md#播放与适用边界)可以分别设置。部分音色还支持[实验性逐词高亮](docs/guide.zh-CN.md#逐词高亮)，无法可靠定位时仍按句段标记。
- **听论文。** 先预览 PDF 当前页或选区。听正文用日常朗读，想听清公式结构和表格列名时切换到学术精读。[PDF 大纲与脚注](docs/guide.zh-CN.md#pdf-大纲与脚注)
- **读扫描件。** 可选的[本机 OCR 资源包](docs/local-ocr.md)一次识别一页或一张图片，校对后再听。此功能为实验性功能，默认关闭。
- **导出音频。** [导出 WAV](docs/guide.zh-CN.md#音频导出)会用在线引擎重新合成所选范围，可能产生费用。设备系统语音不支持导出。

## 跟读模式

在播放器面板打开「朗读、目录与导出 → 跟读模式」，或从命令面板进入。开始前试试「每句播放 3 遍」和「与朗读时长相同」。也可以循环本句，或选择「循环选区」后只读选中的文字。默认关闭，只对一次朗读生效。

在线音色重复播放时复用已合成的音频，设备系统语音则每遍重新朗读。[跟读选项与限制](docs/guide.zh-CN.md#跟读模式)

<details>
<summary>悬浮按钮与可选的小橘猫</summary>

**小橘猫悬浮播放按钮。** 在「朗读快捷入口」打开「悬浮播放控制」，展开「更多悬浮按钮选项」，把「悬浮播放按钮样式」设为「小橘猫 · 静态」或「小橘猫 · 动态」。播放时闭眼，暂停时睁眼。动态版的耳机会轻轻律动，系统开启减少动态效果时保持静止。默认仍是标准图标。

**全身小橘猫。** 展开“更多悬浮按钮选项”，选择“全身小橘猫”。可选 48、64 或 80 像素及关闭、轻柔或活泼动画。拖动默认关闭，只在当前视图内移动；暂停 30 秒后可趴下休息。静态、动态头像仍可用。

<img src="docs/images/full-cat-demo.gif" width="336" alt="浅色和深色背景下，小橘猫听书时轻摇尾巴，暂停后睁眼，再趴在书上休息">

左侧为浅色背景，右侧为深色背景并显示播放按钮。演示缩短了等待时间；开启休息动画后，实际暂停 30 秒才会趴下。


</details>

## 隐私边界

设备系统语音是否离线取决于系统和音色；需要离线处理时请选择本机音色。启用在线服务后，所选文字会发给服务商，预取可能提前发送尚未听到的文字并产生费用。插件不通过开发者服务器中转正文，不内置遥测。续听记录、设备音频缓存和导出文件的存储及同步方式不同。[完整隐私说明](docs/guide.zh-CN.md#隐私边界)

## 真机验证

后台播放为实验性功能，默认关闭，仅支持在线或自建服务音频，不支持系统语音。锁屏或切换应用时，iOS 可能中断播放。[设备测试与已知限制](docs/guide.zh-CN.md#真机验证) · [真机测试清单](docs/mobile-test-checklist.zh-CN.md) · [开发与测试](docs/guide.zh-CN.md#开发与测试)

## 问题反馈

请在 [GitHub Issues](https://github.com/laginae/note-reader-mobile/issues) 提供插件、Obsidian、iOS/Android 版本、语音引擎、操作步骤及朗读范围。PDF 问题请尽量附上朗读界面和 PDF 对应位置截图，便于核对分栏、脚注和章节边界。

提交前遮盖个人或未公开内容；仅在有权分享时附最小示例 PDF。不要提交 API 密钥、秘密或 `data.json`。已通过的 iPhone 基本功能不代表所有设备、主题和 PDF 排版均已验证。

## 相关仓库

- 共享核心：<https://github.com/laginae/note-reader-core>
- 桌面版：<https://github.com/laginae/note-reader-cosyvoice>

## 许可证

MIT
