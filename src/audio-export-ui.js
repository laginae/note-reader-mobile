'use strict';
const { Modal } = require('obsidian');
const { normalizeSettings } = require('./config');
const { fitSpeechParts, adjacentContext } = require('./speech-options');
const { synthesizeOnlineChunk, onlineConfiguration } = require('./speech-services');
const { MAX_EXPORT_CHARS, EXPORT_FOLDER, synthesizeWav, saveExport } = require('./audio-export');

class AudioExportModal extends Modal {
  constructor(plugin) {
    super(plugin.app); this.plugin = plugin; this.closed = false; this.busy = false;
    this.settings = normalizeSettings(plugin.settings);
    this.sessionId = plugin.sessionId;
    this.resume = {};
    const parts = this.currentParts(this.settings);
    this.texts = parts.map(part => part.text);
    this.sourceTexts = parts.map(part => part.source);
  }
  currentParts(settings) {
    return this.plugin.queue.items.flatMap(item => fitSpeechParts(item.text, settings, settings.speechEngine === 'mimo' ? 200 : 800));
  }
  current() {
    if (this.closed || this.sessionId !== this.plugin.sessionId || onlineConfiguration(this.plugin.settings) !== onlineConfiguration(this.settings)) return false;
    const parts = this.currentParts(normalizeSettings(this.plugin.settings));
    return parts.length === this.texts.length && parts.every((part, i) =>
      part.text === this.texts[i] && part.source === this.sourceTexts[i]);
  }
  discard() {
    clearTimeout(this.expiryTimer);
    this.resume = {};
    this.texts = []; this.sourceTexts = [];
    if (this.startButton) this.startButton.disabled = true;
  }
  t(zh, en) { return this.plugin.settings.settingsLanguage === 'chinese' ? zh : en; }
  onOpen() {
    this.contentEl.addClass('note-reader-mobile-export');
    this.contentEl.createEl('h2', { text: this.t('导出朗读音频', 'Export reading audio') });
    const count = this.texts.reduce((total, text) => total + text.length, 0);
    this.contentEl.createEl('p', { text: this.t(`当前朗读范围：${this.texts.length} 段，${count} 字符。`, `Current reading range: ${this.texts.length} chunks, ${count} characters.`) });
    this.contentEl.createEl('p', { text: this.t('首次导出会重新在线合成全部分段，可能产生费用；中断后在本窗口确认继续时仅请求未完成的分段。导出为原速、单声道 WAV，不叠加播放器倍速或音量。上限 30,000 字符及 32 MiB 音频，超限时不生成文件；已发送的请求仍可能计费。', 'Initial export synthesizes all chunks online and may incur charges. Confirming a resume here requests only unfinished chunks. Output is normal-speed mono WAV, independent of player speed/volume. Limits: 30,000 characters and 32 MiB audio. Oversized exports produce no file; sent requests may still be billed.') });
    this.contentEl.createEl('p', { text: this.t(`文件保存在仓库的 ${EXPORT_FOLDER}/，包含朗读内容，也可能被仓库同步服务同步。关闭窗口会取消后续合成，不能撤回已发送请求。`, `Files are saved in ${EXPORT_FOLDER}/ in your vault and contain the spoken content; vault sync may copy them. Closing cancels further synthesis, not already-sent requests.`) });
    const label = this.contentEl.createEl('label', { text: this.t('文件名', 'File name') });
    this.nameInput = label.createEl('input', { type: 'text' });
    this.nameInput.value = new Date().toISOString().replace(/[T:]/g, '-').slice(0, 19);
    this.nameInput.setAttr('aria-label', this.t('文件名', 'File name'));
    this.status = this.contentEl.createEl('p'); this.status.setAttr('role', 'status');
    const actions = this.contentEl.createDiv({ cls: 'note-reader-mobile-command-grid' });
    this.startButton = actions.createEl('button', { text: this.t('确认合成并导出', 'Confirm and export'), cls: 'note-reader-mobile-command-button' });
    this.startButton.type = 'button'; this.startButton.disabled = !count || count > MAX_EXPORT_CHARS;
    this.startButton.addEventListener('click', () => { void this.start(); });
    const cancel = actions.createEl('button', { text: this.t('关闭 / 取消', 'Close / Cancel'), cls: 'note-reader-mobile-command-button' });
    cancel.type = 'button'; cancel.addEventListener('click', () => this.close());
    if (count > MAX_EXPORT_CHARS) this.status.textContent = this.t('范围过长，请先选择较短章节或文字。', 'Range too long. Select a shorter section or text.');
  }
  async start() {
    if (this.busy || this.closed || this.startButton.disabled) return;
    this.busy = true; this.startButton.disabled = true; this.nameInput.disabled = true;
    clearTimeout(this.expiryTimer);
    const cancelled = () => this.closed || this.sessionId !== this.plugin.sessionId;
    const changed = this.t('朗读内容、引擎或授权已更改，请重新打开导出。', 'Reading content, engine or consent changed. Reopen export.');
    try {
      if (this.resume.parts && Date.now() >= this.resume.expiresAt) {
        this.status.textContent = this.t('临时片段已过期，请重新打开导出。', 'Kept audio expired. Reopen export.');
        return;
      }
      if (!this.current()) throw new Error(changed);
      const Decoder = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Decoder) throw new Error(this.t('此设备不支持音频解码导出。', 'Audio decoding is unavailable on this device.'));
      this.plugin.pauseReading();
      const bytes = await synthesizeWav(this.texts, { decoder: new Decoder(), cancelled, resume: this.resume,
        synthesize: (text, index) => synthesizeOnlineChunk(text, this.settings, this.plugin.app, undefined, () => {
          if (cancelled()) throw new Error('Export cancelled.');
          return this.plugin.settings;
        }, adjacentContext(this.sourceTexts, index)),
        progress: (done, total) => { if (!this.closed) this.status.textContent = `${this.t('正在导出', 'Exporting')} ${done} / ${total}`; },
      });
      if (!this.current()) throw new Error(changed);
      const path = await saveExport(this.plugin.app.vault, this.nameInput.value, bytes, () => !this.current());
      if (cancelled()) return;
      this.status.textContent = `${this.t('已保存：', 'Saved: ')}${path}`;
      const open = this.contentEl.createEl('button', { text: this.t('打开音频', 'Open audio'), cls: 'note-reader-mobile-command-button' });
      open.type = 'button'; open.addEventListener('click', () => { void this.app.workspace.openLinkText(path, '', true); });
    } catch (error) {
      if (this.closed) return;
      if (!this.current()) this.status.textContent = changed;
      else if (this.resume.parts?.length) {
        const kept = this.resume.parts.length, remaining = this.texts.length - kept;
        const chars = this.texts.slice(kept).reduce((n, text) => n + text.length, 0);
        this.status.textContent = this.t(
          `已在内存保留 ${kept} 段，关闭或 10 分钟后清除。仅重新请求余下 ${remaining} 段（${chars} 字符），可能另行计费，失败请求也可能已计费。`,
          `Kept ${kept} segments in memory until close or 10 minutes. Only ${remaining} remaining segments (${chars} characters) will be requested. New and failed requests may be billed.`);
        this.startButton.textContent = this.t('确认继续合成并导出', 'Confirm and resume export');
        this.startButton.disabled = false;
        this.resume.expiresAt = Date.now() + 600000;
        this.expiryTimer = setTimeout(() => {
          this.discard();
          this.status.textContent = this.t('临时片段已过期，请重新打开导出。', 'Kept audio expired. Reopen export.');
        }, 600000);
      } else this.status.textContent = `${this.t('导出未完成：', 'Export incomplete: ')}${error instanceof Error ? error.message : this.t('请检查服务配置。', 'Check service settings.')}`;
    } finally {
      this.busy = false;
      if (this.startButton.disabled) this.discard();
    }
  }
  onClose() { this.closed = true; this.discard(); this.contentEl.empty(); if (this.plugin.exportModal === this) this.plugin.exportModal = null; }
}
module.exports = { AudioExportModal };
