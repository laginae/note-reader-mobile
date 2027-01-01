<img src="docs/images/cozy-cat.png" alt="CozyCat Read Aloud Mobile: a cat listening with headphones and an open book" width="76" align="right">

# CozyCat Read Aloud Mobile

[English](README.md) | [简体中文](README.zh-CN.md)

**Listen to your Obsidian notes, PDFs and local HTML files on a phone or tablet.**

Select a passage or start a chapter from the mini outline. To find another spot, pause and drag the timeline to preview the text before you resume.

[Install and start](#install-and-start) · [Voice options](#voice-options) · [User guide](docs/guide.md) · [Privacy](#privacy)

[3.2.0](docs/releases/3.2.0.md) · Improved PDF selection and passage tracking. Update in place to keep your settings. [Changelog](CHANGELOG.md)

Auto-follow and background playback are experimental and off by default. [Device compatibility](#device-validation)

## Quick demos

### Listen to a selection

With the reading toolbar open, select a passage, choose **Read selection**, then tap **Play**.

<img src="docs/images/cozycat-selection.gif" alt="Choose Read selection in the mobile toolbar, play the highlighted paragraph, pause and resume." width="340">

### Read a chapter from the mini outline

Pin the outline and tap a heading. Open **Outline options**, tap the arrow beside the section name and choose **Read this section only**. You can pause in the outline and resume from the optional floating cat.

<img src="docs/images/cozycat-mini-outline.gif" alt="Pin the mini outline, select a chapter, open section actions and start reading. Pause, unpin and tap the cat to resume." width="340">

[About these touch simulations and earlier demos](docs/media/README.md)

## Install and Start

1. **Install the plugin.** Back up your vault first. In Obsidian 1.11.4 or later, open **Settings → Community plugins → Browse**, then install and enable [CozyCat Read Aloud Mobile](https://community.obsidian.md/plugins/note-reader-mobile).
2. **Choose a voice.** Have OpenAI API credits? Try [OpenAI Realtime](#openai-realtime). To listen without a key, keep the default device voice.
3. **Listen.** Open a note or a PDF with selectable text. Run **Show reading toolbar** from the command palette. Choose **Read file** or **Read selection**, then tap **Play**.

To browse and read local HTML files, install and enable **HTML Reader** as well. Avoid starting the desktop and mobile reader plugins at the same time in one vault.

[Manual installation](docs/guide.md#manual-installation) · [Compare mobile and desktop](docs/guide.md#mobile-and-desktop-editions)

## Voice options

Start with **device system speech**. It needs no API key. For an online voice, choose a service and authorize it in **Engine**. Changing a custom endpoint requires fresh permission.

[Xiaomi MiMo](docs/guide.md#xiaomi-mimo) · [OpenRouter](docs/guide.md#openrouter) · [Azure, custom APIs and remote CosyVoice](docs/guide.md#other-online-voices)

### OpenAI Realtime

This experimental option requires an API key, model access and API credit. Test a short sample before reading a long document. [Setup, billing and limitations](docs/guide.md#openai-realtime).

## Reading controls

- **Follow a passage.** Tap the highlighter to mark the current passage in the original document. [Auto-follow](docs/guide.md#playback-and-limits) is a separate, experimental option. Some voices also support [experimental word highlighting](docs/guide.md#word-highlighting), with sentence or passage marks as a fallback.
- **Listen to a paper.** Preview the PDF page or selection first. Use Everyday for fewer interruptions or Academic detail for more explicit formulas and table labels. [PDF sections and footnotes](docs/guide.md#pdf-sections-and-footnotes)
- **Read a scan.** The optional [local OCR pack](docs/local-ocr.md#english-summary) handles one page or image at a time. Review the text before playback. OCR is experimental and off by default.
- **Export audio.** [WAV export](docs/guide.md#audio-export) synthesizes the chosen range again with an online engine and may incur charges. Device speech cannot be exported.

## Shadowing

Open **Reading, outline and export → Shadowing** in the player panel, or use the command palette. Try **Each sentence: 3 plays** with **Match playback length** before starting. You can also loop the current sentence or choose **Loop selection** and read just the selected text. The mode is off by default and lasts for one reading.

Online voices reuse prepared audio for repeats. Device speech speaks again on each pass. [Practice options and limits](docs/guide.md#shadowing)

<details>
<summary>Floating controls and the optional cat</summary>

**An optional orange cat.** Turn on **Floating playback controls**, then open **More floating control options → Floating playback button style**. Choose **Orange cat · Static** or **Orange cat · Animated**. The cat listens with eyes closed and opens them when paused. The headphones stay still when reduced motion is enabled. The standard icon remains the default.

**Full-body orange cat.** Under More floating control options select the full-body style. Choose 48, 64 or 80 px, adjust the motion, allow dragging or rest after a 30-second pause. Dragging is off by default.

<img src="docs/images/full-cat-demo.gif" width="336" alt="The orange cat listens, opens its eyes on pause, then rests on the book in light and dark themes">

Light and dark backgrounds, with the playback indicator on the right. The demo shortens the wait. With rest enabled, the cat settles down after 30 seconds on pause.


</details>

## Privacy

System speech depends on the device and voice; choose a local voice for offline use. Online services receive text after you opt in. Prefetching can send and bill text you have not heard yet. The plugin has no developer relay or built-in telemetry. Resume history, device audio caching and exported files have different storage and sync rules. [Full privacy details](docs/guide.md#privacy)

## Device validation

Background playback is experimental and off by default. It requires online or self-hosted audio, not system speech. iOS can interrupt playback on lock or app switch. [Device testing and known limits](docs/guide.md#device-validation) · [Test checklist (中文)](docs/mobile-test-checklist.zh-CN.md) · [Development](docs/guide.md#development)

## Feedback

Report problems in [GitHub Issues](https://github.com/laginae/note-reader-mobile/issues), including plugin/Obsidian/iOS or Android versions, speech engine, steps to reproduce and the relevant reading scope. For PDF issues, screenshots of the reader and the corresponding PDF region are particularly helpful. Redact personal content; attach a minimal PDF only if you have permission to share it. Never include API keys, secrets or `data.json`. Basic iPhone success is not a guarantee for every device or PDF.

## Related repositories

- Shared core: <https://github.com/laginae/note-reader-core>
- Desktop edition: <https://github.com/laginae/note-reader-cosyvoice>

## License

MIT
