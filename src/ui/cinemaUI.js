/**
 * Cinema UI Controller: manages Curtain, Top HUD, Secret Whisper Toast, Subtitles,
 * Checkpoints, Proposal Card, Acceptance Letter, Memory Modal, and Interactive Surprise Pills.
 */
export function createCinemaUI(config, theme, callbacks) {
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--bg', theme.bgHex);
  rootStyle.setProperty('--accent', theme.accentCss);
  rootStyle.setProperty('--accent-glow', theme.accentGlowCss);
  rootStyle.setProperty('--rose', theme.roseCss);

  const el = {
    curtain: document.getElementById('curtain-overlay'),
    curtainEyebrow: document.getElementById('curtain-eyebrow'),
    curtainTitle: document.getElementById('curtain-title'),
    curtainRecipient: document.getElementById('curtain-recipient'),
    curtainSubtitle: document.getElementById('curtain-subtitle'),
    btnStartSound: document.getElementById('btn-start-sound'),
    btnStartMuted: document.getElementById('btn-start-muted'),

    topHud: document.getElementById('top-hud'),
    chapterDots: Array.from(document.querySelectorAll('.chapter-dot')),
    btnMute: document.getElementById('btn-mute'),
    btnPause: document.getElementById('btn-pause'),
    btnReplay: document.getElementById('btn-replay'),

    whisperToast: document.getElementById('whisper-toast'),
    whisperText: document.getElementById('whisper-text'),

    subtitleBar: document.getElementById('subtitle-bar'),
    subtitleText: document.getElementById('subtitle-text'),

    checkpointWrap: document.getElementById('checkpoint-wrap'),
    btnCheckpoint: document.getElementById('btn-checkpoint'),
    checkpointLabel: document.getElementById('checkpoint-label'),

    proposalPanel: document.getElementById('proposal-panel'),
    proposalEyebrow: document.getElementById('proposal-eyebrow'),
    proposalQuestion: document.getElementById('proposal-question'),
    btnAccept: document.getElementById('btn-accept'),
    btnShy: document.getElementById('btn-shy'),

    letterModal: document.getElementById('letter-modal'),
    letterTitle: document.getElementById('letter-title'),
    letterBody: document.getElementById('letter-body'),
    letterSign: document.getElementById('letter-sign'),
    btnLetterClose: document.getElementById('btn-letter-close'),
    btnLetterReplay: document.getElementById('btn-letter-replay'),

    memoryModal: document.getElementById('memory-modal'),
    btnMemoryClose: document.getElementById('btn-memory-close'),
    memoryDate: document.getElementById('memory-date'),
    memoryTitle: document.getElementById('memory-title'),
    memoryPhotoWrap: document.getElementById('memory-photo-wrap'),
    memoryPhoto: document.getElementById('memory-photo'),
    memoryCaption: document.getElementById('memory-caption'),

    freeHint: document.getElementById('free-hint'),
    btnSalute: document.getElementById('btn-salute'),
    btnMood: document.getElementById('btn-mood'),
    btnOpenLetter: document.getElementById('btn-open-letter'),
  };

  el.curtainEyebrow.textContent = config.dateLabel || 'WINTER · 2026';
  el.curtainTitle.textContent = config.openingTitle || 'Starlight Cloche';
  el.curtainRecipient.textContent = `For ${config.recipientName || 'Kay'}`;
  el.curtainSubtitle.textContent = config.openingSubtitle || '';

  el.proposalEyebrow.textContent = config.proposal.eyebrow || 'FOR KAY · AN INVITATION';
  el.proposalQuestion.textContent = config.proposal.question || '';
  el.btnAccept.textContent = config.proposal.acceptText || 'Yes, Forever ✨';

  const shyTexts =
    Array.isArray(config.proposal.shyTexts) && config.proposal.shyTexts.length > 0
      ? config.proposal.shyTexts
      : ['Let me think…', 'Alright—you have my heart 💕'];
  let shyStep = 0;
  el.btnShy.textContent = shyTexts[0];

  el.letterTitle.textContent = config.proposal.acceptTitle || 'Always & Forever, Kay';
  el.letterBody.textContent = config.proposal.acceptLetter || '';
  el.letterSign.textContent = `— ${config.senderName || 'Yours, Always'} · ${config.dateLabel || ''}`;

  el.btnStartSound.addEventListener('click', () => callbacks.onStart?.(false));
  el.btnStartMuted.addEventListener('click', () => callbacks.onStart?.(true));
  el.btnMute.addEventListener('click', () => callbacks.onToggleMute?.());
  el.btnPause.addEventListener('click', () => callbacks.onTogglePause?.());
  el.btnReplay.addEventListener('click', () => callbacks.onReplay?.());
  el.btnCheckpoint.addEventListener('click', () => callbacks.onCheckpointClick?.());

  el.btnAccept.addEventListener('click', () => callbacks.onAccept?.());

  el.btnShy.addEventListener('click', () => {
    if (shyStep >= shyTexts.length - 1) {
      callbacks.onAccept?.();
      return;
    }
    shyStep = Math.min(shyStep + 1, shyTexts.length - 1);
    el.btnShy.textContent = shyTexts[shyStep];
    el.btnShy.classList.remove('wiggle');
    void el.btnShy.offsetWidth;
    el.btnShy.classList.add('wiggle');
    if (shyStep >= shyTexts.length - 1) {
      el.btnShy.classList.add('turned-yes');
    }
    callbacks.onShyClick?.(shyStep);
  });

  el.btnLetterClose.addEventListener('click', () => {
    el.letterModal.classList.add('hidden');
  });
  el.btnLetterReplay.addEventListener('click', () => {
    el.letterModal.classList.add('hidden');
    callbacks.onReplay?.();
  });
  el.btnOpenLetter.addEventListener('click', () => {
    el.letterModal.classList.remove('hidden');
  });
  el.btnSalute.addEventListener('click', () => callbacks.onLaunchSalute?.());
  el.btnMood.addEventListener('click', () => callbacks.onCycleMood?.());

  el.btnMemoryClose.addEventListener('click', () => {
    el.memoryModal.classList.add('hidden');
  });
  el.memoryModal.addEventListener('click', (e) => {
    if (e.target === el.memoryModal) el.memoryModal.classList.add('hidden');
  });
  el.letterModal.addEventListener('click', (e) => {
    if (e.target === el.letterModal) el.letterModal.classList.add('hidden');
  });

  let subFadeTimer = null;
  let whisperTimer = null;

  return {
    hideCurtain() {
      el.curtain.classList.add('hidden');
    },
    showTopHud(visible) {
      el.topHud.classList.toggle('hidden', !visible);
    },
    setActiveChapter(idx) {
      el.chapterDots.forEach((dot, i) => {
        dot.classList.toggle('active', i === idx);
        dot.classList.toggle('done', i < idx);
      });
    },
    setMuteState(muted) {
      el.btnMute.textContent = muted ? '🔇' : '🔊';
    },
    setPausedState(paused) {
      el.btnPause.textContent = paused ? '▶' : '⏸';
    },
    showWhisper(text) {
      if (whisperTimer) window.clearTimeout(whisperTimer);
      el.whisperText.textContent = text || '';
      el.whisperToast.classList.remove('hidden');
      whisperTimer = window.setTimeout(() => {
        el.whisperToast.classList.add('hidden');
      }, 4200);
    },
    setMoodLabel(label) {
      el.btnMood.textContent = `✨ ${label}`;
    },
    showSubtitle(text) {
      if (subFadeTimer) window.clearTimeout(subFadeTimer);
      el.subtitleBar.classList.remove('hidden');
      el.subtitleText.classList.add('fading');
      subFadeTimer = window.setTimeout(() => {
        el.subtitleText.textContent = text || '';
        el.subtitleText.classList.remove('fading');
      }, 180);
    },
    hideSubtitle() {
      if (subFadeTimer) window.clearTimeout(subFadeTimer);
      el.subtitleBar.classList.add('hidden');
    },
    showCheckpoint(label) {
      el.checkpointLabel.textContent = label;
      el.checkpointWrap.classList.remove('hidden');
    },
    hideCheckpoint() {
      el.checkpointWrap.classList.add('hidden');
    },
    showProposal() {
      shyStep = 0;
      el.btnShy.textContent = shyTexts[0];
      el.btnShy.classList.remove('turned-yes', 'wiggle');
      el.proposalPanel.classList.remove('hidden');
    },
    hideProposal() {
      el.proposalPanel.classList.add('hidden');
    },
    showLetterModal() {
      el.letterModal.classList.remove('hidden');
    },
    hideLetterModal() {
      el.letterModal.classList.add('hidden');
    },
    showMemoryModal(mem) {
      if (!mem) return;
      el.memoryDate.textContent = mem.date || 'MEMORY';
      el.memoryTitle.textContent = mem.title || 'Starlight Memory';
      el.memoryCaption.textContent = mem.caption || '';
      if (mem.imageUrl) {
        el.memoryPhoto.src = mem.imageUrl;
        el.memoryPhotoWrap.classList.remove('hidden');
      } else {
        el.memoryPhotoWrap.classList.add('hidden');
      }
      el.memoryModal.classList.remove('hidden');
    },
    hideMemoryModal() {
      el.memoryModal.classList.add('hidden');
    },
    showFreeHint(visible) {
      el.freeHint.classList.toggle('hidden', !visible);
    },
  };
}
