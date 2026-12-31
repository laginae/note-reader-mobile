'use strict';

const { ReaderMediaSession, seekStep } = require('./media-session');
const { SleepTimer } = require('./sleep-timer');

function mayPlayHidden(settings) { return settings.backgroundAudio === true && settings.speechEngine !== 'system'; }

function reading(p) {
  return !p.previewOwner && p.queue?.items?.length && !['complete', 'error', 'idle'].includes(p.queue.status);
}

class BackgroundAudioControls extends ReaderMediaSession {
  constructor(p, media, Metadata) {
    super(() => reading(p) && mayPlayHidden(p.settings) ? p.sessionId ?? 0 : null, {
      play: () => p.resumeReading(), pause: () => p.pauseReading(), stop: () => p.stopReading(),
      previoustrack: () => p.moveChunk(-1), nexttrack: () => p.moveChunk(1),
      seekbackward: data => p.seekAudioBy(-seekStep(data)),
      seekforward: data => p.seekAudioBy(seekStep(data)),
      seekto: data => { if (Number.isFinite(data?.seekTime)) return p.seekAudioTo(data.seekTime); },
    }, media, Metadata);
    this.plugin = p;
  }

  update() {
    const p = this.plugin;
    super.update(p.activeAudio, p.pauseRequested);
  }
}

function mobileSleepTimer(p) {
  return new SleepTimer(() => {
    if (!reading(p)) return null;
    return { id: p.sessionId, timeline: p.sessionTimeline(), index: p.queue.currentIndex, streaming: !!p.pdfFeed,
      part: p.playingPartIndex || 0, audio: p.activeAudio, volume: p.settings.volume ?? 1 };
  }, () => p.stopReading({ quiet: true }), () => p.renderViews());
}

module.exports = { BackgroundAudioControls, mayPlayHidden, mobileSleepTimer };
