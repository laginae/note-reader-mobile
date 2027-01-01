# CozyCat Read Aloud Mobile: user guide (3.2.0)

[Home](../README.md) · [简体中文](guide.zh-CN.md) · [Changelog](../CHANGELOG.md)

[Online setup](#online-setup) · [Mini outline](#mini-outline) · [Device validation](#device-validation) · [Privacy](#privacy) · [PDF](#pdf-sections-and-footnotes) · [Export](#audio-export) · [Playback limits](#playback-and-limits) · [Manual install](#manual-installation) · [Development](#development)

## Quick start for 3.2.0

1. **Start listening.** Open a note, tap the reader icon, select a range and press Play. Device speech is the mobile default. Use the settings header to switch between English and Chinese. Search for “voice” or “buffer” to find options inside collapsed groups.
2. **Change speed.** Choose **0.5× to 3×** on the toolbar or in the expanded player. Online and self-hosted services synthesize at normal speed. The player changes speed locally without requesting new audio just for a rate change. Device speech uses the system’s own rate control and may change on the next utterance.
3. **Set a timer.** Tap the moon on the reading toolbar or open **Reading, outline and export → Sleep timer** in the full player. Choose **15, 30 or 60 minutes** or **Stop after current chapter**. Both views show the same countdown or stopping point. Pauses count toward a timed stop. Reopen the menu to change or cancel it. A new reading starts without a timer.
4. **Use Bluetooth controls.** For online or self-hosted audio, enable **Playback → Advanced options → Background audio only (experimental)**. Start playback in the app first, then try the headset buttons. This option does not control system speech. [Background playback limits](#playback-and-limits)

**Why does the timer offer “Stop after segment”?** It looks for a usable Markdown heading or PDF outline boundary. For a PDF, try opening its outline before starting playback. If the chapter cannot be identified, the timer stops at the end of the current reading segment instead. The stopping point can be approximate. App suspension may delay timer checks.

**Will the audio fade out?** On supported devices, online or self-hosted audio fades over the last five seconds of a timed stop or briefly before a chapter or segment ends. It stops without a jump in volume. Cancel during the fade to keep listening at the current volume setting. Device speech stops without a player fade. [Volume controls and device limits](#playback-and-limits)

**Interrupted export? Keep the dialog open.** If it shows how many segments were kept, you have up to **10 minutes** to continue in that dialog. [Resume an export](#audio-export)

## Word highlighting

Under **Playback → Reading text highlight**, select **Current word** or **Sentence + current word**. These experimental options work in Markdown and selectable PDFs with system voices that report word positions and supported OpenRouter models. Unsupported devices, missing timing or unreliable positions keep passage marks. Mobile Azure continues to use HTTPS.

## Shadowing

Open **Reading, outline and export → Shadowing** in the player panel, or use the command palette. Try **Each sentence: 3 plays** with **Match playback length** before starting. You can also loop the current sentence or choose **Loop selection** and read just the selected text. The mode is off by default and lasts for one reading.

Online repeats reuse the audio, but splitting new text by sentence can increase initial requests. Buffered parts without sentence timing and sentences split by length limits repeat by audio part. If the complete selection is no longer buffered, the loop ends. The device's system voice speaks again for each pass without using a plugin API.

**Practice without opening settings.** While shadowing, step between sentences or audio parts, pause, skip a wait or exit. Recalling the repeat count and pause is optional; a new reading never enters practice automatically. With floating controls enabled, pick up to three actions in **More floating control options**. Replay, Locate, Previous/Next segment and practice actions are available. The extra buttons stay hidden until selected or if space is tight.

## Floating playback controls

**An optional orange cat.** Turn on **Floating playback controls**, then open **More floating control options → Floating playback button style**. Choose **Orange cat · Static** or **Orange cat · Animated**. The cat listens with eyes closed and opens them when paused. The headphones stay still when reduced motion is enabled. The standard icon remains the default.

**Full-body orange cat.** Under More floating control options select the full-body style. Choose 48, 64 or 80 px, adjust the motion, allow dragging or rest after a 30-second pause. Dragging is off by default.

<img src="images/full-cat-demo.gif" width="336" alt="The orange cat listens, opens its eyes on pause, then rests on the book in light and dark themes">

Light and dark backgrounds, with the playback indicator on the right. The demo shortens the wait. With rest enabled, the cat settles down after 30 seconds on pause.

## Reading previews

**Selections.** If the reader cannot verify the selected text or its starting point, return to the source and select it again. For a PDF, wait for the text layer to load and select a distinctive phrase in one column. The reader won’t start at the top of the page instead.

**Extracted text.** Text from PDFs, HTML and OCR is not parsed as Markdown. For example, `100%% finished` won’t cause the rest of a passage to be treated as a comment.

**Markdown footnotes.** With **Strip Markdown** on, the reader skips markers such as `[^1]` but keeps the note text in `[^1]: Source details` and inline notes such as `^[A short explanation]`. PDF footnotes use separate layout settings.

**Mixed Chinese and English.** A short formula follows the surrounding sentence. For example, `$x > 0$` can read as “x 大于 0” in Chinese or “x greater than 0” in English. An abbreviation like `SOC` in a Chinese sentence won’t by itself trigger an English reading. When the context is unclear, the reader uses **Math reading language**. Your selected voice stays the same.

**Parentheses in prose.** Keep the words with natural pauses, leave punctuation unchanged, or omit asides. Check the local preview before omitting important details.

**Check a PDF before listening.** In **Reading, outline and export**, preview the current page or selected text. Both commands work locally and can show examples of detected changes. For long PDFs, progress covers the loaded portion until more pages arrive. Export waits for the full range.

## Online Setup

**When you change endpoints:** Changing a custom speech or remote CosyVoice endpoint clears the selected key and permission, not the key stored in Obsidian. Check the destination, select the appropriate key if needed and allow processing again. Mobile still requires HTTPS.

### Xiaomi MiMo

Create a key in the [MiMo console](https://platform.xiaomimimo.com/), select its Obsidian secret, and enable processing. The default voice is **冰糖 (Bing Tang, Chinese female)**; **白桦 (Bai Hua)** remains available for Chinese and English, and existing voice choices are preserved. MiMo uses conservative 200-character chunks and rejects incomplete generation instead of silently advancing. This is a client-side limit, not an advertised provider maximum. Pricing/promotions may change; no permanent free-service guarantee is made. See the [official synthesis guide](https://mimo.mi.com/docs/en-US/quick-start/usage-guide/audio/speech-synthesis-v2.5).

### OpenRouter

**OpenRouter defaults.** Desktop and mobile both start with **Kokoro 82M** (`hexgrad/kokoro-82m`) and **Emma** (`bf_emma`, UK English). Updating the plugin keeps your saved model and voice. This preset does not turn on online speech.

**Strict endpoint filter.** Select OpenRouter, click **Refresh catalog** once, then enable **Strict endpoint filter**. The public catalog lasts only for this plugin run. Once it is an hour old, the next strict synthesis request triggers a recheck. There is no hourly background poll. Catalog checks send neither reading text nor API keys. Synthesis still sends the text you choose to read.

If the check fails or the model has no eligible endpoint explicitly listed without safety retention, synthesis stops without relaxing the filter. Refresh manually after a plugin reload or a failed refresh. If no route qualifies, choose another model.

Built-in choices include Qwen3 TTS (serena), Chatterbox, Voxtral 3.1, Inworld Flash and MAI-Voice 2.1. Also choose ZDR only for Google and other models in [account settings](https://openrouter.ai/settings/privacy), with content logging and sharing disabled. [ZDR requests depend on account policy](https://openrouter.ai/docs/guides/features/zdr); no training does not mean no retention.

Choose **OpenRouter** under **Speech service**, select your API secret, model and voice, then turn on **Allow online processing**.

#### ElevenLabs via OpenRouter

Choose Multilingual v2, Flash v2.5, Eleven v4 or v4 Turbo, with Sarah as the default and George, Daniel, Alice, Brian and Lily also available. Existing saved voice choices are preserved. Audio uses MP3 at normal synthesis speed; adjust playback speed in the player. ZDR and denial of data collection remain mandatory; an unavailable route fails without relaxing privacy. The [speech catalog](https://openrouter.ai/api/v1/models?output_modalities=speech) and [ZDR endpoint list](https://openrouter.ai/api/v1/endpoints/zdr) were checked on 2026-10-08. Prices and availability can change.

**Pricing:** Settings show dated unit prices, estimates by character count and official pricing links for selected ElevenLabs and MAI models. These are not live quotes. Repeat synthesis, fees and taxes can affect the final cost.

**Optional continuity:** these four models show an ElevenLabs advanced section with an experimental, default-off continuity toggle. It sends only neighboring sentences within the current reading range, up to 160 characters per side, through `provider.options.elevenlabs`; it never reads outside a selected range or uses request history. Other models hide the option and receive no context parameters, while the saved preference is retained. No cloud pronunciation dictionary or automatic performance tags are added. Source audio tags may affect delivery. Parameter support follows the [OpenRouter announcement](https://openrouter.ai/blog/announcements/elevenlabs-on-openrouter/); paid listening tests have not been performed, so improved sound is not guaranteed.

### OpenAI Realtime

**Already have OpenAI API credits?** Check which organization holds them in [API billing](https://platform.openai.com/settings/organization/billing/overview), then [create an API key](https://platform.openai.com/api-keys) for a project in that organization.

Eligible ChatGPT Pro and Business subscribers can [claim API credits](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions) and use them for Realtime. ChatGPT subscriptions and API usage are billed separately. You still need an API key, even if you're signed in to ChatGPT.

**Before switching:** Mobile keeps one custom speech API configuration. If you already use one, note its endpoint, model and voice first. Switching API types clears the key selection and permission, but doesn't delete the key from Obsidian.

1. In **Settings → CozyCat Read Aloud Mobile → Engine**, set **Reading method** to **Online speech** and **Speech service** to **Custom speech API (BYOK)**.
2. Set **API type** to **OpenAI Realtime (experimental)**. Keep the preset endpoint and `gpt-realtime-2.1-mini` model. Try the default `coral` voice first.
3. Under **API secret**, store and select your key in Obsidian's secret storage. Check that the destination is `api.openai.com`, review the costs and privacy notice, then turn on **Allow online processing**.
4. Tap **Test voice**. This sends only the sample on screen, not your note. The test may use API credits.

The voice is AI-generated. The plugin sends text to OpenAI in segments and checks each returned transcript before playback or WAV export. Differences in how numbers are spoken can stop playback. This experimental integration hasn't been tested with a live OpenAI account or on a physical mobile device. Your device's cross-origin restrictions may also block the connection. [Setup, costs and limitations](openai-realtime.md)

**Already using the Speech API?** OpenAI [plans to retire](https://developers.openai.com/api/docs/deprecations) `tts-1`, `tts-1-hd` and `gpt-4o-mini-tts` on January 6, 2027. The plugin does not migrate existing settings. Follow the steps above to switch API types. Changing the model name on `/v1/audio/speech` alone won't work. Third-party services set their own schedules.

### Other online voices

**Azure Speech:** Select your API secret and set the region and cloud for your Speech resource. Check the provider’s privacy and retention policies. Configuring a key does not guarantee that training or data retention is disabled.

**Other custom speech APIs:** Choose OpenAI-compatible speech, ElevenLabs or MiniMax. Check the endpoint, model, voice ID and selected key before you authorize the service. A chat-only endpoint won't work. Changing the model, voice or key requires fresh consent.

Custom BYOK and remote CosyVoice requests use HTTPS, reject redirects, omit cookies and have no unsafe fallback. The service must allow requests from the mobile WebView (CORS); some endpoints may be unavailable. Test your actual device and endpoint. An authorization checkbox is not a provider privacy guarantee, and revocation cannot recall already-sent text.

Voice/API references: [OpenAI speech](https://developers.openai.com/api/docs/guides/text-to-speech), [ElevenLabs](https://elevenlabs.io/docs/api-reference/text-to-speech/convert), [MiniMax](https://platform.minimax.io/docs/api-reference/speech-t2a-http).

### Voice and shortcut options

Stop any active reading or export before testing a voice. Use **Stop test** to cancel. Self-hosted speech uses your HTTPS endpoint, not a model running on the phone. Advanced chunk and prefetch controls are under Playback.

Under **Playback → Reading shortcuts**, the editor context menu and **Floating toolbar reading icon** have separate switches. The icon requires the optional Editing Toolbar plugin and a text selection. It reads the selection by default. Set **Floating icon action** to **Read from selection** to continue to the end instead.

CozyCat updates its own Editing Toolbar entry only when you explicitly toggle the icon or change its action. Startup, language changes and unrelated settings saves do not rewrite the toolbar. If the icon or tooltip is stale, switch the icon off and on, then select text again.

## Highlights

- **Listen by chapter.** Tap a heading in the mini outline to navigate. To start listening, choose a heading and use **Outline options** to read just that section or keep going. Search, pin the outline, pause and resume without opening the main player or double-tapping. [Watch the desktop walkthrough](https://github.com/laginae/note-reader-cosyvoice#change-chapters-from-the-mini-outline).
- **Everyday or academic reading.** Everyday is the default. It reads simple table headers once and adds column labels when needed. For more detail about formulas and tables, choose **Reading content → Academic detail**. This won't change your voice or online permissions.
- **Adjust the reading style and speed.** In concise mode, skip “of” in simple functions or hear just the endpoints of an interval. Optional floating controls change speed in 0.25x steps and show the new rate. Right-click volume adjustment is a separate option.
- **Optional OCR (experimental):** off by default, with a separately installed resource pack and single-page recognition. Read printed text in scanned PDFs and PNG/JPEG/WebP after editing the preview. No image upload, no model load at startup. Physical iPhone/iPad/Android validation is pending. [Setup and device checklist](local-ocr.md).
- **Read beside your document:** touch-sized controls with pause, Stop, speed and current-audio seeking.
- **Reading highlights:** mark the current passage in Markdown, text PDFs and accessible local HTML Reader views. Tap the highlighter to toggle marks. Auto-follow is separate. Unreliable matches stay unmarked and edits clear outdated marks. Highlighting does not modify files or send additional text.
- **Editor menu:** Markdown Live Preview/Source context menus offer Read aloud from here and Read selected text. Mobile availability depends on Obsidian exposing its editor menu; the system selection popup is not replaced. Existing toolbar actions remain available for PDF, HTML and reading views.
- **Academic PDF reading:** The reader separates side-by-side abstracts and keywords, groups numbered equations, skips verified chart labels while keeping captions, and reads tables by row when cell boundaries are clear. Header, footer and footnote controls remain available.
- **PDF formula handling:** when Strip Markdown is enabled, local font evidence can repair known math-font encoding errors. Smart mode skips complex equations while retaining readable short expressions. Full-file, section and selected-text reading use the same rules; ambiguous selections ask you to select again rather than read nearby text. This is not OCR or a guarantee for every PDF font.
- **Document outlines:** navigate Markdown headings, HTML h1-h6 headings and PDF bookmarks/inferred headings. Tapping a title locates the source without starting speech. The mini outline's top **Outline options** provides the separate section-reading actions.
- **Sentence-first chunks:** move a complete sentence to the next chunk when it cannot fit; split only oversized sentences at clause/word boundaries within the provider cap. Conservatively join PDF cross-page continuations.
- **Local HTML:** open files with HTML Reader, then read the whole file, a selection or from a selected position.
- **WAV export:** save an online-engine reading range to the vault after explicit confirmation.
- **Privacy choices:** device speech by default; optional online providers require permission. No developer relay server or built-in telemetry.

### Pronunciation and formulas

Select a term to correct its pronunciation, or add rules in settings, such as `AI = artificial intelligence`, one per line. Rules are case-sensitive literal matches (not regex), longest match first, without recursive replacement. Up to 100 rules are stored locally; each term is limited to 80 characters and each pronunciation to 120. Online engines receive the substituted speech text, not the rule list. Source documents and original reading positions are preserved; expanded requests are split to respect engine limits. These rules also apply to export. Rules take effect next session; edited rules do not change already-prepared audio.

**Formula style:** concise reads `r_t` as "r t", `r_{t+1}` as "r t plus 1", and `x_{i,j}` as "x i j". Verbose style retains "subscript"; compound indices keep structural cues. Markdown, local HTML and PDF share this conversion, with smart-mode omission unchanged. Changes apply to the next reading session, not audio already synthesized.

Concise short labels include `\widehat q` / `\hat q` as "q hat", `\widetilde{x}` as "x tilde", `\ddot{x}` as "x double dot", `x'` / `x^{\prime}` as "x prime", `q^{\ast}` as "q star", `A^{\top}` as "A transpose", and `\vec{x}` as "vector x". Chinese formula speech uses Chinese vector/transpose labels. Indices stay ordered: `\widehat{q}_t` becomes "q hat t"; `\bar{x}_{i,j}` becomes "x bar i j". No estimate, derivative or optimum is inferred, and ordinary `A^T` remains a power. Verbose style and complex-formula protection are unchanged. PDF prime glyphs and superscripts need reliable text/font/position evidence; arbitrary accent layouts are not reconstructed.

## Compatibility and Testing

### Mini Outline

The mini outline has a pause/resume button independent of the main playback toolbar. It follows the header's idle hiding by default on desktop; **Mini outline > More outline options > Playback button visibility** can keep it visible during reading instead. Touch screens always retain it. The optional **Floating playback controls** setting in **Reading shortcuts** adds one lower-right control in the current Markdown/PDF/local HTML pane. It is off by default, appears only for an active/paused session, and never starts new speech. Both controls share the existing player state. Physical-device validation remains pending. [Controls and limits](mini-outline.md).

Under **Floating playback controls > More floating control options**, **Show stop reading button** is on by default. The options start collapsed; collapsing them does not disable Stop. Stop appears above Pause on desktop hover/keyboard focus and stays visible on touch. Collapsed chapter lines use accent color alone for reading, with no dot or thickness change.

Optional **Show 5-second seek buttons** adds Back/Forward beside Pause. Off by default, visible on touch when enabled, and hidden if space is insufficient. Seeking uses the current loaded online audio and is disabled for device system speech. After unpinning/collapsing, the outline entry follows the active note and remains available when returning; touch Auto still uses an icon. Markdown/local HTML refresh only the active outline; PDFs use a cached outline or retain an icon until opened. Explicit hiding and Floating TOC coexistence are preserved. Mobile background playback remains experimental; current-release physical-device testing is pending.

[Floating playback demo with captions (desktop recording)](https://github.com/laginae/note-reader-cosyvoice#floating-playback-demo): hover to reveal Stop and Back/Forward, pause, seek five seconds, resume and stop. Touch screens keep the enabled extra controls visible. The clip uses desktop local speech and is not a mobile-device test; mobile device system speech does not support these seek buttons.

Open the document-edge directory button, the reading toolbar's outline icon, or **Toggle mini outline** without starting speech. Search headings, choose expanded levels and pin the directory. Titles use two lines by default, configurable from one to four, and navigate only; no menu buttons appear beside them. The top **Outline options** identifies the target section and offers full-heading expansion, reading from that section or reading only that section and its descendants. With a mouse or keyboard, the same actions are available by right-clicking a heading or pressing Shift+F10. Common Markdown formatting is cleaned only in directory labels; navigation and source text are unchanged. A shaded row marks browsing; accent text and a small play marker identify the reliably located reading section. Manual directory browsing pauses tracking until the **Return to reading** arrow is used. The list scrolls independently and reserves bottom space.

Adjust the width from 180 to 600 pixels, with automatic limits in narrow panes. Reading shortcuts appear above Mini outline in settings; secondary preferences are under **More outline options**. Touch header icons and Close stay visible, wrapping at smaller widths without shrinking their hit targets. Use **Go to document top/bottom** in Outline options to navigate without starting speech. On desktop, icons and scrollbar thumbs appear on hover or keyboard focus with an idle pin indicator; optional mouse double-click reading is off by default. Touch scrolling feedback is unchanged. Touch unpinning collapses immediately; with a mouse it waits until the pointer leaves.

**Collapsed outline:** **More outline options > Collapsed appearance** offers Auto / Chapter lines / Outline icon. Auto uses a 44-pixel icon target for touch and subtle chapter lines for a mouse. Tap to reopen on touch; mouse hovering over lines opens the outline without navigation or speech. Dense outlines are summarized, not shown as page percentages. Until headings are loaded, the entry remains an icon without extra PDF analysis. Explicit hiding and Floating TOC coexistence still take priority. Physical-device validation remains pending.

In **Playback → Mini outline**, the **Mini outline button** setting offers **Auto**, **Always show** or **Hide button**. Auto hides our document-edge button when Floating TOC or another recognized floating-outline plugin is enabled; toolbar and command access remain. Choose left/right placement and optional mouse hover; touch uses tap. The compact icon bar reveals search and expanded-level options on demand. Transparent background is optional on desktop; phones and tablets retain a solid background and larger controls. Reading shortcuts have their own settings group. No other plugin is modified. The directory does not scan the vault. Its state is memory-only; changed files invalidate old targets. This replaces basic floating chapter navigation, not every specialized TOC feature. [Behavior and limits](mini-outline.md).

**Open mini outline on startup** is off by default. Enable it to open and pin the active outline after workspace restoration, hiding its edge entry while expanded and without starting speech. Only the active supported document is loaded; background tabs are not parsed. With the option off, startup does not read text or parse PDFs. Dismissing the outline prevents further automatic opening during that session; its entry then follows the **Mini outline button** preference. Physical-device validation remains pending.

A pinned, open outline stays visible when you switch documents and updates to the active document's headings. Closing or unpinning it stops automatic following; playback and keyboard focus remain unchanged.

### Device Validation

Use the [step-by-step device checklist](mobile-test-checklist.zh-CN.md) and [public sample](mobile-public-sample.md). Current-device acceptance is pending; automated interruption and selection tests are not physical-device results.

Earlier iPhone testing confirmed full-file reading, starting from selected text, pause/resume, Stop, speed adjustment and an unobstructed toolbar in the user's setup. This is feedback on an earlier release, not a full device test of each subsequent update.

Compatibility can vary by device, theme and PDF layout. Outlines, footnotes, HTML reading and audio export still need broader device testing, including on iPad and Android. Complex PDFs may have layout-specific issues. See the [device checklist](mobile-validation.md) for the earlier reports and scenarios to verify.

**Background playback is experimental and off by default.** iOS may interrupt playback when the app is in the background or the screen is locked. iPhone/iPad background continuity has not yet passed physical-device testing; the option applies only to online/self-hosted audio, not system speech.

## Current capabilities

### Phone controls

The reader icon and `Show reading toolbar` command open a compact bar above the current note or PDF, below its title bar, without switching to a separate tab. The controls reserve their own space outside the document scroll area to avoid iOS floating bottom navigation. Select a reading scope and press Play. Pause/resume, previous/next chunk, current-audio seeking and playback speed are available beside the document. The current-audio slider seeks within loaded online audio only. The expanded player’s overall timeline can also jump to segment starts for system speech.

The square Stop button ends reading or cancels PDF extraction while keeping the bar open. Expand opens the full player. Its back arrow returns to the document without stopping playback; Close stops and hides the reader. Select text and choose Continue from selection to start there. The source selection is retained in memory before opening the panel, not written to settings; select it again after editing the document. Stopping cannot undo a speech request already sent to a provider or its charges.

On phones, opening the reading bar temporarily keeps the current pane's native title controls in normal layout below the status-bar safe area; closing the bar restores the original layout. On iPad, the bar uses a single row in wide panes and stacked rows in narrow Split View or Stage Manager windows. It does not apply phone-specific status padding to tablet panes. iOS/Android device verification is still needed, particularly for rotation, keyboards, native selection menus and PDF views.

- Read selected note or PDF text
- Continue reading from a selected position
- Read an entire active note or text-based PDF
- Resume from a saved position. Resuming within a part requires the original audio and a reliable match for both the source position and speech configuration.
- Coordinate-aware single-column, two-column, and mixed-layout PDF ordering
- Optional local PDF header/footer filtering, enabled by default
- PDF bookmarks or an inferred outline, section reading and a one-document in-memory outline cache
- Body-only, original-order or footnotes-only PDF reading
- Local HTML reading and confirmed WAV export for online speech engines
- Device system speech with no text sent by the plugin to an online TTS service
- Optional OpenAI Realtime (experimental), Xiaomi MiMo, Microsoft Azure Speech, OpenRouter TTS, remote CosyVoice over HTTPS and other custom speech APIs
- Touch-sized controls, vertical layouts, pause/resume, and chunk navigation
- Online synthesis is on demand by default; optional one-part lookahead reduces gaps
- Local online-audio playback speed, volume and seeking within the currently loaded audio
- Drag the expanded player's overall timeline to preview time, excerpts and available heading/page information. Lighter shading shows contiguous prepared audio. Unknown durations are estimated. Jumping and scrubbing preserve pause. System speech seeks to segment starts; online audio uses proportional positioning in the target part.
- Replay the current part or set a pronunciation under **Reading, outline and export**. Rules are stored in plugin settings for future readings. Online services receive substituted text. Never save private text or credentials in the dictionary.
- Optional natural pauses and 1- or 2-second rewind after pauses of at least 30 seconds are off by default. Rewind requires the same seekable audio and no manual seek. With prefetch enabled, at 1.5x or faster slow preparation may shorten transitions and increase requests and costs. Only one future part is prefetched.
- Categorized settings, academic text handling and progressive opening audio within logical chunks

## Privacy

The default engine is device system speech. The plugin itself makes no TTS network request in that mode; the OS and voice implementation determine whether their speech processing is offline. Prefer voices identified as local when privacy matters. Installed voices may not be exposed to the mobile WebView.

All online engines are opt-in. After consent, the plugin sends text within the chosen reading range for synthesis. Enabling lookahead or continuity may also send upcoming text or neighboring sentences within that range before you hear them. API keys are read from Obsidian SecretStorage; only secret names are saved in `data.json`. OpenRouter requests require `provider.zdr: true` and `provider.data_collection: "deny"`; unavailable routes fail rather than silently weakening those flags.

The plugin has no developer relay server or built-in telemetry. By default, playback audio is kept in session memory. If you enable **Reuse audio on this device**, eligible audio is also stored on the device outside the vault, with size limits and expiry cleanup. This separate cache is not encrypted by the plugin; audio can contain private content, and OS backups may include it. You can clear it in Privacy settings. See [Playback and Limits](#playback-and-limits) for retention and cleanup details.

Settings, optional resume records and explicitly exported audio stay in the vault and may be synchronized by your chosen sync service. OS, Obsidian and provider policies are separate. Stopping/timing out cannot undo processing or billing already begun. Failed requests are not automatically retried, and raw provider error bodies are not displayed.

If you switch models, check the new model’s default voice before listening. A Microsoft compatibility voice ID can work on one route but fail on another. Availability and prices depend on the provider.

PDF parsing and reading-order calculation happen locally. Image-only PDFs require OCR before they can be read.

## PDF Sections and Footnotes

On Markdown, local HTML or PDF files, tap the outline icon or choose Document outline in the expanded player. Tap a title to locate the source and close the outline without changing playback. The adjacent range icon selects a section for Read section or Read from section. Section reading includes its subsections and stops before the next same-level or higher-level heading. HTML uses h1-h6 headings and needs HTML Reader for navigation. PDF bookmarks take priority over inference; unsupported exact navigation falls back to the page with a notice. Unresolved HTML navigation keeps the panel open rather than guessing a location.

Ordinary reading can start while later PDF pages are still being processed. Resuming, reading footnotes separately or choosing certain ranges can require more pages up front. For two columns, alternating headers or dense footnotes, compare the page and selection previews with the source. Cropping, rotation or missing coordinates may leave some margin text in the reading. Reselect the starting point if a highlight does not match.

Reopening the same unchanged PDF uses a single-document memory cache. Refresh explicitly rescans it; file changes or header-filter changes invalidate it. The cache is not written to settings and is cleared on plugin unload. Nothing is written back to the PDF.

Reading content > PDF footnote reading defaults to Body only. Smaller bottom-page text with a marker and a separating gap may be identified as a note; uncertain text stays in the body. Choose Original order to retain notes, or Footnotes only to read them separately. The toolbar scope menu also offers Read PDF footnotes only without changing the setting. Selection-only reading preserves the selected text. Notes are separated by page layout, not linked semantically to individual citations.

## Local HTML

Install and enable the **HTML Reader** community plugin to open `.html` or `.htm` files in the vault. Full-file reading parses the saved HTML locally, without executing scripts or loading page resources. For an accessible HTML Reader frame, selected-text and selected-position reading use the actual rendered selection. A reloaded frame or changed file may require selecting again. Script-generated content that is absent from the saved file is not included in full-file reading; accessible HTML Reader views support passage highlighting when the text can be located reliably. External web pages are not supported.

## Audio Export

1. Start reading with an online or self-hosted voice. Expand **Reading, outline and export** and tap **Export reading audio**, or use **Export current reading range to WAV**. If PDF pages are still being processed, wait for the full range before confirming.
2. Check the segment and character counts and tap **Confirm and export**. Playback pauses. The first export synthesizes the **entire range** from the reading queue, not just the unplayed portion. It does not stitch together the playback cache and may incur additional charges.
3. If synthesis is interrupted and the dialog reports kept segments, **leave the dialog open**. Check the reused and remaining counts and remaining characters. Tap **Confirm and resume export** within **10 minutes** of the interruption. Only unfinished segments are requested after confirmation. Failed and already-sent requests may still be billed.

Only successfully decoded mono PCM audio is retained for resumption, in memory in this dialog. Closing it or reaching the deadline clears that audio. Reopening cannot resume it. The plugin checks the same reading session, queue, processed text, online configuration and consent. It does not reopen the original file. If you edited the source, restart reading before exporting. A failed save does not trigger automatic resynthesis. Check the destination before starting over.

The result is a normal-speed, mono, 16-bit WAV under `Note Reader Audio/` in the vault. Player speed and volume are not baked into it. No desktop executable is required, no files are overwritten, and exported content may be synchronized by your vault sync service. Close the export window to cancel future requests; already-sent requests and an already-started file write cannot be recalled. System speech cannot be exported. Mobile limits are 30,000 characters and 32 MiB output; choose a shorter selection or section if needed. Oversized/failed synthesis produces no completed export, but requests already sent may still be billed.

## Remote CosyVoice contract

The configured endpoint must use HTTPS and accept a JSON request:

```json
{
  "input": "Text to synthesize",
  "voice": "optional voice name",
  "speed": 1,
  "response_format": "mp3"
}
```

It must return MP3 or WAV bytes. If a remote secret is selected, it is sent as an `Authorization: Bearer` header.

## Playback and Limits

**Volume leveling** is off by default. For online or self-hosted audio, it reduces louder parts locally from the next segment without boosting quiet ones or changing exports. If the system controls volume, the player slider, leveling and sleep timer fade-out may be unavailable. Use the device volume buttons. The timer can still stop reading, and your saved preferences stay intact.

**Session audio and continuity:** already prepared audio is reused within the same reading session (up to 64 parts / 16 MiB of cached audio bytes, excluding active responses and playback). Under **Playback → Advanced options**, **Prepare the next audio part** is off by default. Enabling it permits one upcoming part to be synthesized alongside the current one, with at most two synthesis operations in flight. Future text may be sent and billed even if you never listen to it. Rapid jumps prioritize the latest queued target; sent requests cannot necessarily be cancelled and may still delay it. Pause prevents new queued work. Stop, changing documents or changing the voice/provider clears reusable session audio; exports and saved positions are untouched. To stop playback and release session audio, use **Privacy → Clear caches and history → Clear session audio**. This keeps exports, credentials and saved positions.

**Optional device audio reuse:** Privacy > **Reuse audio on this device** is off by default. Online/self-hosted audio can be reused across sessions for up to 24 hours / 64 MiB / 128 parts, with an 8 MiB limit per part. IndexedDB storage stays outside the vault; records contain audio, numeric metadata and hashed keys, not note text or credentials. Audio can still contain private content and is not encrypted by the plugin; OS backups may include it. Expired entries are removed on use, enabled startup and every ten minutes while enabled. Disable the option or use **Clear reusable device audio** to remove this separate cache. Storage failure falls back to normal synthesis and may incur charges. System speech and exports do not use it.

**Disable reuse, clear a copy or revoke permission?** Turning off **Reuse audio on this device** disables reuse and attempts to clear the cache. **Clear reusable device audio** invalidates old reads and writes but leaves the switch on, so new eligible audio can be saved. Retry if clearing fails. Clearing the cache does not revoke permission. Revoking the active service’s permission stops the affected reading; cached audio cannot bypass consent. Requests already sent cannot be recalled.

**Experimental background audio:** **Playback → Advanced options → Background audio only (experimental)** is off by default. The app normally pauses when hidden. With the option enabled, online and self-hosted audio can try to keep playing. Supported lock-screen and Bluetooth controls can play, pause, stop, use previous/next track to move between reading segments, or seek within the current audio part. Media metadata contains the plugin name, not the document title or text.

If another player owns the media controls, use the in-app toolbar. System speech still pauses in the background. iOS may suspend the app. Continuous lock-screen playback, individual headset buttons and precise timer delivery are not guaranteed. Physical-device validation is still needed.

**Waiting-time diagnostics:** run **Copy playback waiting-time summary** to copy bounded numeric statistics from this plugin session. Nothing is uploaded or written to disk automatically; the report contains no text, paths, voices or keys. It measures preparation, queueing, foreground waiting and the browser's playback-start event, not physical speaker output. `sessionToPlaying` starts when the reading queue is ready, not at the original click; extraction, when measured, is separate. Paused time is excluded from jump/gap intent measurements. First-time synthesis and slow providers still require waiting. Developers can run `npm run benchmark:playback` for a network-free synthetic comparison, not a real-provider speed claim.

In concise mode, simple formulas such as `$z_{\mathrm d}$` are read as "z d"; verbose mode retains "subscript". Font and spacing commands do not make a short formula complex; explicit skip settings and complex-formula safeguards still apply.

Standalone `\max` and `\min` are read as "max" and "min"; common operators such as `\lim` and `\sum` and simple calls such as `\sin x` and `\ln(x)` are also supported. Unsupported or nested expressions and the explicit skip-all setting retain their existing behavior. Changes apply to a new reading session.

Concise style reads `(x-y)/\bar z` as "the difference of x and y, divided by z bar" and `x/(y+z)` as "x divided by the sum of y and z", including equivalent `\frac` forms. Verbose style, complex-formula safeguards and original highlight coordinates remain unchanged. [Local processing measurements](math-speech-performance.md); phone hardware verification is still pending.

Conventional bounds such as `[\ell,u]` and matching `E_{\min}` / `E_{\max}` endpoints use concise "to" phrasing; verbose mode retains "closed interval". Simply subscripted adjacent factors are separated by "times".

Concise style recognizes short intervals when nearby prose explicitly identifies them or the formula uses membership such as `x\in[a,b]`. Open/closed endpoints stay distinct; unary signs use "minus"/"plus". In concise style, otherwise ambiguous short `(a,b)` or `[a,b]` pairs use neutral pauses ("a, b"), not an assumed interval; verbose style keeps brackets. Existing standalone numeric closed intervals and conventional bounds remain supported, but explicit coordinate/vector context prevents range wording. Simple two-argument calls state their arguments. Whole expressions such as `(a+b)c` use "the sum of a and b, times c"; isolated or unsupported arithmetic groups keep structural cues rather than silently losing precedence. Short sets support up to three simple members, or two to six numeric alternatives in an explicit membership statement. A label such as `v^{(j)}` is read as “v superscript j”; ordinary squares remain squares. PDF braces and superscripts depend on font or position evidence. Complex smart-mode omissions and explicit skip settings remain in force. Original text and highlight coordinates are unchanged; start a new reading session for the new pronunciation.

**PDF headers and footers:** Settings > Reading content > Skip PDF headers and footers is on by default. It locally removes short repeated edge lines (such as authors and journal names) and recognizable page numbers, without modifying the PDF. It applies to full-PDF reading, continuing from a selection and resuming; selection-only reading keeps the selected text. Changes take effect on the next reading session.

Filtering is conservative: uncertain edge text, larger titles and numbered headings are retained. When starting partway through a PDF, up to three preceding pages provide local recognition evidence but are not read aloud. Unique headers, unusual margins, rotated pages or missing text coordinates may remain unfiltered; disable the setting if body text is omitted.

- The five-second buttons and current-audio slider only seek within the loaded online audio, not future chunks or system speech.
- Scans without a usable text layer need OCR first. Word marks are not drawn on the scanned image.
- Mobile does not write PDF bookmarks or integrate with external Web viewer pages or Copilot.
- Reading-order and resume anchors are heuristic. Complex PDFs and changed files may need a new selected starting point.
- Background/lock-screen playback is not guaranteed. Hidden playback pauses by default; the experimental opt-in applies only to online/self-hosted audio.
- If the device blocks autoplay, tap Resume to play the retained audio; this does not request another synthesis.

## Mobile and Desktop Editions

This is a separate plugin and does not modify or replace the [desktop edition](https://github.com/laginae/note-reader-cosyvoice). The table describes supported features, not completed device testing; see [Compatibility and Testing](#compatibility-and-testing) for validation limits.

| Capability | Mobile | Desktop |
| --- | --- | --- |
| Markdown and text PDFs | Supported | Supported |
| MiMo and custom speech APIs | Supported; endpoint compatibility varies | Supported |
| Local executable / Python engines | Not included; use an HTTPS self-hosted service instead | Supported |
| Academic text cleanup | Configurable Markdown and formula handling | Supported |
| PDF header/footer filtering | Default-on local heuristic; can be disabled | Supported |
| PDF outlines and footnote separation | Supported | Supported |
| Local HTML and audio export | HTML Reader integration; WAV export from online engines | Supported |
| Resume interrupted export synthesis | In memory in the same dialog, up to 10 minutes | Temporary audio in the same plugin run, up to 30 minutes |
| Passage highlighting | Supported when the text can be located | Supported |
| PDF bookmark writing, Web viewer, Copilot | Not included | Supported |

## Manual Installation

Use this alternative when the community directory is unavailable or you need a specific version.

1. Download `main.js`, `manifest.json` and `styles.css` from the same version in [GitHub Releases](https://github.com/laginae/note-reader-mobile/releases).
2. Put the three files in `<vault>/.obsidian/plugins/note-reader-mobile/` using your device file manager or vault sync.
3. Enable the plugin in Community plugins. If updating an enabled plugin manually, disable and re-enable it to load the new files.

Do not copy another vault's `data.json` or credentials. Community approval does not replace testing on your device or with your documents.

## Development

```bash
npm ci
npm test
```

This repository consumes [`@laginae/note-reader-core`](https://github.com/laginae/note-reader-core). It contains no Node.js, Electron, filesystem, child-process, or local executable calls.

See the [device checklist](mobile-validation.md) for confirmed and pending coverage. Mocked tests do not send notes or charge speech accounts. The source entry point is included so the release bundle can be rebuilt from this repository.
