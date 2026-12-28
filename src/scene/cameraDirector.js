import * as THREE from 'three';
import gsap from 'gsap';

/**
 * Conflict-Free Dual-Layer Touch Camera + 5-Act Interactive Storyboard Director.
 * - `base`: driven by GSAP cinematic chapter choreography
 * - `user`: driven by unified Pointer Events (1-finger 360° orbit, 2-finger pinch zoom, mouse wheel)
 * - Portrait mobile framing scales distance & offsets lookY proportionally so the rose sits cleanly
 *   above bottom subtitles and the confession card on short mobile screens (e.g. 390x700).
 */
export class CameraDirector {
  constructor({
    camera,
    domElement,
    config,
    musicBox,
    effects,
    music,
    ui,
    onCanvasTap,
  }) {
    this.camera = camera;
    this.domElement = domElement;
    this.config = config;
    this.musicBox = musicBox;
    this.effects = effects;
    this.music = music;
    this.ui = ui;
    this.onCanvasTap = onCanvasTap;

    this.stage = 'CURTAIN';
    this.paused = false;

    // Base GSAP-driven camera rig + scene props
    this.base = {
      yaw: -0.35,
      pitch: 0.24,
      dist: 6.0,
      lookY: 0.06,
      bloom: 0.18,
      domeLift: 0.0,
      gearSpeed: 0.2,
    };

    // User touch/mouse orbit offsets (zero conflict with GSAP!)
    this.user = {
      yawOffset: 0,
      pitchOffset: 0,
      distScale: 1.0,
      targetYawOffset: 0,
      targetPitchOffset: 0,
      targetDistScale: 1.0,
    };

    this.viewportW = window.innerWidth;
    this.viewportH = window.innerHeight;
    this.lastInteractTime = -10;
    this.isDragging = false;
    this.activeTweens = [];

    // Pauseable timeline clock for current act subtitles & transitions
    this.actSchedule = [];
    this.actClock = 0;

    // Unified Pointer Events state
    this.pointers = new Map();
    this.pointerDownPos = null;
    this.pointerDownTime = 0;
    this.movedBeyondTap = false;
    this.prevPinchDist = null;

    this._bindInputs();
    this._syncSceneProps();
    this._updateCameraTransform(0.016);
  }

  setViewport(w, h) {
    this.viewportW = Math.max(1, w);
    this.viewportH = Math.max(1, h);
    this.camera.aspect = this.viewportW / this.viewportH;
    this.camera.updateProjectionMatrix();
  }

  _bindInputs() {
    const el = this.domElement;

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      el.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        this.pointerDownPos = { x: e.clientX, y: e.clientY };
        this.pointerDownTime = performance.now();
        this.movedBeyondTap = false;
        this.isDragging = true;
        this.prevPinchDist = null;
      } else if (this.pointers.size === 2) {
        this.movedBeyondTap = true;
        this.prevPinchDist = this._getPinchDist();
      }
      this.lastInteractTime = performance.now() * 0.001;
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const prev = this.pointers.get(e.pointerId);
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.lastInteractTime = performance.now() * 0.001;

      if (this.pointers.size === 1) {
        if (this.pointerDownPos) {
          const totalDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
          if (totalDist > 10) this.movedBeyondTap = true;
        }
        const sens = this.viewportW < 640 ? 0.0075 : 0.0052;
        this.user.targetYawOffset -= dx * sens;
        this.user.targetPitchOffset = THREE.MathUtils.clamp(
          this.user.targetPitchOffset + dy * sens * 0.78,
          -0.45,
          0.95,
        );
      } else if (this.pointers.size === 2) {
        const dist = this._getPinchDist();
        if (this.prevPinchDist && dist > 10) {
          const ratio = this.prevPinchDist / dist;
          this.user.targetDistScale = THREE.MathUtils.clamp(this.user.targetDistScale * ratio, 0.64, 1.55);
        }
        this.prevPinchDist = dist;
      }
    });

    const endPointer = (e) => {
      const wasSingleTap =
        this.pointers.size === 1 &&
        !this.movedBeyondTap &&
        performance.now() - this.pointerDownTime < 380;

      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.prevPinchDist = null;
      if (this.pointers.size === 0) {
        this.isDragging = false;
        this.lastInteractTime = performance.now() * 0.001;
      }

      if (wasSingleTap && this.stage !== 'CURTAIN' && this.onCanvasTap) {
        this.onCanvasTap(e.clientX, e.clientY);
      }
    };

    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);

    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.lastInteractTime = performance.now() * 0.001;
        const factor = e.deltaY > 0 ? 1.08 : 0.925;
        this.user.targetDistScale = THREE.MathUtils.clamp(this.user.targetDistScale * factor, 0.64, 1.55);
      },
      { passive: false },
    );
  }

  _getPinchDist() {
    const pts = Array.from(this.pointers.values());
    if (pts.length < 2) return null;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  _clearTweensAndSchedule() {
    this.activeTweens.forEach((tw) => tw.kill());
    this.activeTweens = [];
    this.actSchedule = [];
    this.actClock = 0;
  }

  _addTween(target, vars) {
    const tw = gsap.to(target, {
      ...vars,
      onUpdate: () => {
        this._syncSceneProps();
        if (vars.onUpdate) vars.onUpdate();
      },
    });
    if (this.paused) tw.pause();
    this.activeTweens.push(tw);
    return tw;
  }

  _syncSceneProps() {
    this.musicBox.setBloom(this.base.bloom);
    this.musicBox.setDomeLift(this.base.domeLift);
    this.musicBox.setGearSpeed(this.base.gearSpeed);
  }

  _scheduleEvent(atSeconds, fn) {
    this.actSchedule.push({ time: atSeconds, fn, fired: false });
  }

  // ---- Storyboard Stage Transitions ----

  startExperience(muted = false) {
    this.music.unlockAndStart(muted);
    this.music.setMode('prelude');
    this.ui.hideCurtain();
    this.ui.showTopHud(true);
    this.ui.setMuteState(muted);
    this.paused = false;
    this.ui.setPausedState(false);
    this._enterAct1();
  }

  _enterAct1() {
    this._clearTweensAndSchedule();
    this.stage = 'ACT1';
    this.ui.setActiveChapter(0);
    this.ui.hideCheckpoint();
    this.ui.hideProposal();
    this.ui.showFreeHint(false);
    this.musicBox.setKeyBeacon(false);
    this.musicBox.setDomeBeacon(false);
    this.musicBox.setMemoryGlow(0.15);
    this.musicBox.setMemoriesVisible(0.85);

    this.base.yaw = -0.62;
    this.base.pitch = 0.16;
    this.base.dist = 6.7;
    this.base.lookY = 0.04;
    this.base.bloom = 0.18;
    this.base.domeLift = 0.0;
    this.base.gearSpeed = 0.25;
    this._syncSceneProps();

    const lines = this.config.chapters.act1 || [];
    let t = 0.35;
    lines.forEach((line) => {
      const dur = line.duration || 3.1;
      const startAt = t;
      this._scheduleEvent(startAt, () => this.ui.showSubtitle(line.text));
      t += dur;
    });
    const totalDur = Math.max(8.5, t + 0.3);

    this._addTween(this.base, {
      yaw: 0.24,
      pitch: 0.27,
      dist: 5.15,
      lookY: 0.02,
      gearSpeed: 0.42,
      duration: totalDur,
      ease: 'sine.inOut',
    });

    this._scheduleEvent(totalDur, () => this._enterWaitWind());
  }

  _enterWaitWind() {
    this._clearTweensAndSchedule();
    this.stage = 'WAIT_WIND';
    this.ui.setActiveChapter(0);
    this.ui.hideSubtitle();
    this.musicBox.setKeyBeacon(true);
    this.musicBox.setDomeBeacon(false);
    this.musicBox.setMemoriesVisible(0.0);

    // Frame the glowing front-right brass winding key clearly while keeping the rose in view
    this._addTween(this.base, {
      yaw: 0.84,
      pitch: 0.14,
      dist: 4.55,
      lookY: -0.78,
      duration: 1.65,
      ease: 'power2.inOut',
    });

    this.ui.showCheckpoint(this.config.chapters.windPrompt || '轻触黄铜发条，唤醒八音盒');
  }

  triggerWindKey() {
    if (this.stage !== 'WAIT_WIND') return false;
    this._clearTweensAndSchedule();
    this.musicBox.setKeyBeacon(false);
    this.musicBox.triggerWindKeySpin();
    this.music.playWindKey();
    this.music.setMode('full');
    this.ui.hideCheckpoint();

    const keyPos = this.musicBox.getKeyWorldPosition();
    this.effects.spawnTouchSparkle(keyPos, 34);

    // Brief tactile beat watching the key spin & gears accelerate before Act II sweep
    this._addTween(this.base, {
      gearSpeed: 1.35,
      bloom: 0.28,
      duration: 0.95,
      ease: 'power2.out',
    });
    this._scheduleEvent(0.95, () => this._enterAct2());
    return true;
  }

  _enterAct2() {
    this._clearTweensAndSchedule();
    this.stage = 'ACT2';
    this.ui.setActiveChapter(1);
    this.musicBox.setMemoryGlow(0.85);
    this.musicBox.setMemoriesVisible(1.0);
    this.effects.setPetalActivity(0.32);

    const lines = this.config.chapters.act2 || [];
    let t = 0.25;
    lines.forEach((line) => {
      const dur = line.duration || 3.7;
      const startAt = t;
      this._scheduleEvent(startAt, () => this.ui.showSubtitle(line.text));
      t += dur;
    });
    const totalDur = Math.max(10.5, t + 0.35);

    this._addTween(this.base, {
      yaw: this.base.yaw + 2.35,
      pitch: 0.30,
      dist: 5.55,
      lookY: 0.08,
      bloom: 0.56,
      gearSpeed: 1.15,
      duration: totalDur,
      ease: 'sine.inOut',
    });

    this._scheduleEvent(totalDur, () => this._enterWaitDome());
  }

  _enterWaitDome() {
    this._clearTweensAndSchedule();
    this.stage = 'WAIT_DOME';
    this.ui.setActiveChapter(1);
    this.ui.hideSubtitle();
    this.musicBox.setDomeBeacon(true);
    this.musicBox.setKeyBeacon(false);

    // Symmetrical heroic framing on the luminous glass cloche
    this._addTween(this.base, {
      yaw: Math.round(this.base.yaw / (Math.PI * 2)) * Math.PI * 2 + 0.14,
      pitch: 0.22,
      dist: 4.85,
      lookY: 0.14,
      duration: 1.65,
      ease: 'power2.inOut',
    });

    this.ui.showCheckpoint(this.config.chapters.domePrompt || '轻触琉璃罩，唤醒永生玫瑰');
  }

  triggerDomeLift() {
    if (this.stage !== 'WAIT_DOME') return false;
    this._clearTweensAndSchedule();
    this.musicBox.setDomeBeacon(false);
    this.ui.hideCheckpoint();
    this.music.playDomeBloom();
    this.effects.triggerBloomBurst();

    // Lift crystal dome into stardust while all 34 petals dramatically bloom open!
    this._addTween(this.base, {
      domeLift: 1.0,
      bloom: 1.0,
      dist: 4.35,
      pitch: 0.30,
      lookY: 0.18,
      gearSpeed: 1.05,
      duration: 2.35,
      ease: 'power2.inOut',
    });

    this._scheduleEvent(2.1, () => this._enterAct3());
    return true;
  }

  _enterAct3() {
    this._clearTweensAndSchedule();
    this.stage = 'ACT3';
    this.ui.setActiveChapter(2);
    this.effects.setPetalActivity(0.95);
    this.musicBox.setMemoryGlow(0.65);

    const lines = this.config.chapters.act3 || [];
    let t = 0.25;
    lines.forEach((line) => {
      const dur = line.duration || 3.1;
      const startAt = t;
      this._scheduleEvent(startAt, () => this.ui.showSubtitle(line.text));
      t += dur;
    });
    const totalDur = Math.max(8.8, t + 0.4);

    this._addTween(this.base, {
      yaw: this.base.yaw + 0.85,
      pitch: 0.33,
      dist: 5.35,
      lookY: 0.10,
      duration: totalDur,
      ease: 'sine.inOut',
    });

    this._scheduleEvent(totalDur, () => this._enterProposal());
  }

  _enterProposal() {
    this._clearTweensAndSchedule();
    this.stage = 'PROPOSAL';
    this.ui.setActiveChapter(3);
    this.ui.hideSubtitle();
    this.ui.hideCheckpoint();

    // Heroic rose framing positioned gracefully above the bottom confession card
    this._addTween(this.base, {
      yaw: Math.round(this.base.yaw / (Math.PI * 2)) * Math.PI * 2 + 0.12,
      pitch: 0.28,
      dist: 5.15,
      lookY: -0.18,
      bloom: 1.0,
      domeLift: 1.0,
      duration: 1.6,
      ease: 'power2.out',
    });

    this.ui.showProposal();
  }

  triggerAccept() {
    this._clearTweensAndSchedule();
    this.stage = 'FREE_CELEBRATION';
    this.ui.setActiveChapter(3);
    this.ui.hideProposal();
    this.ui.hideSubtitle();
    this.ui.hideCheckpoint();
    this.music.setMode('full');
    this.music.playCelebrationChord();
    this.effects.setPetalActivity(1.0);
    this.effects.setCelebrationActive(true);
    this.musicBox.setMemoryGlow(0.9);

    this._addTween(this.base, {
      dist: 5.75,
      pitch: 0.24,
      lookY: 0.08,
      bloom: 1.0,
      domeLift: 1.0,
      gearSpeed: 0.95,
      duration: 1.8,
      ease: 'power2.out',
    });

    this.ui.showLetterModal();
    this.ui.showFreeHint(true);
  }

  togglePause() {
    if (this.stage === 'CURTAIN') return false;
    this.paused = !this.paused;
    this.activeTweens.forEach((tw) => (this.paused ? tw.pause() : tw.resume()));
    this.ui.setPausedState(this.paused);
    return this.paused;
  }

  replay() {
    this._clearTweensAndSchedule();
    this.paused = false;
    this.ui.setPausedState(false);
    this.ui.hideLetterModal();
    this.ui.hideMemoryModal();
    this.ui.hideProposal();
    this.ui.hideCheckpoint();
    this.ui.hideSubtitle();
    this.ui.showFreeHint(false);
    this.effects.resetAll();
    this.user.targetYawOffset = 0;
    this.user.targetPitchOffset = 0;
    this.user.targetDistScale = 1.0;
    this.music.setMode('prelude');
    this._enterAct1();
  }

  // Deterministic QA helpers
  jumpToStage(stageName) {
    this._clearTweensAndSchedule();
    this.paused = false;
    this.ui.setPausedState(false);
    this.ui.hideCurtain();
    this.ui.showTopHud(true);
    this.ui.hideLetterModal();
    this.ui.hideMemoryModal();
    this.ui.hideProposal();
    this.ui.hideCheckpoint();
    this.ui.hideSubtitle();
    this.ui.showFreeHint(false);
    this.user.yawOffset = this.user.targetYawOffset = 0;
    this.user.pitchOffset = this.user.targetPitchOffset = 0;
    this.user.distScale = this.user.targetDistScale = 1.0;

    if (stageName === 'ACT1') {
      this._enterAct1();
      this.ui.showSubtitle(this.config.chapters.act1[0].text);
    } else if (stageName === 'WAIT_WIND') {
      this.stage = 'WAIT_WIND';
      this.base = { yaw: 0.84, pitch: 0.14, dist: 4.55, lookY: -0.78, bloom: 0.22, domeLift: 0.0, gearSpeed: 0.35 };
      this._syncSceneProps();
      this.musicBox.setKeyBeacon(true);
      this.musicBox.setDomeBeacon(false);
      this.musicBox.setMemoriesVisible(0.0);
      this.ui.setActiveChapter(0);
      this.ui.showCheckpoint(this.config.chapters.windPrompt);
    } else if (stageName === 'WAIT_DOME') {
      this.stage = 'WAIT_DOME';
      this.base = { yaw: 0.14, pitch: 0.22, dist: 4.85, lookY: 0.14, bloom: 0.56, domeLift: 0.0, gearSpeed: 1.1 };
      this._syncSceneProps();
      this.effects.setPetalActivity(0.35);
      this.musicBox.setKeyBeacon(false);
      this.musicBox.setDomeBeacon(true);
      this.musicBox.setMemoriesVisible(0.85);
      this.ui.setActiveChapter(1);
      this.ui.showCheckpoint(this.config.chapters.domePrompt);
    } else if (stageName === 'ACT3') {
      this.stage = 'ACT3';
      this.base = { yaw: 0.28, pitch: 0.31, dist: 4.95, lookY: 0.12, bloom: 1.0, domeLift: 1.0, gearSpeed: 1.0 };
      this._syncSceneProps();
      this.effects.setPetalActivity(1.0);
      this.musicBox.setKeyBeacon(false);
      this.musicBox.setDomeBeacon(false);
      this.musicBox.setMemoriesVisible(1.0);
      this.ui.setActiveChapter(2);
      this.ui.showSubtitle(this.config.chapters.act3[1].text);
    } else if (stageName === 'PROPOSAL') {
      this.stage = 'PROPOSAL';
      this.base = { yaw: 0.12, pitch: 0.28, dist: 5.15, lookY: -0.18, bloom: 1.0, domeLift: 1.0, gearSpeed: 0.95 };
      this._syncSceneProps();
      this.effects.setPetalActivity(1.0);
      this.musicBox.setKeyBeacon(false);
      this.musicBox.setDomeBeacon(false);
      this.musicBox.setMemoriesVisible(1.0);
      this.ui.setActiveChapter(3);
      this.ui.showProposal();
    } else if (stageName === 'FREE_CELEBRATION') {
      this.base = { yaw: 0.12, pitch: 0.24, dist: 5.75, lookY: 0.08, bloom: 1.0, domeLift: 1.0, gearSpeed: 0.95 };
      this._syncSceneProps();
      this.musicBox.setMemoriesVisible(1.0);
      this.triggerAccept();
    }
    this._updateCameraTransform(1.0);
  }

  setCameraPose({ yaw, pitch, dist, lookY }) {
    this._clearTweensAndSchedule();
    if (typeof yaw === 'number') this.base.yaw = yaw;
    if (typeof pitch === 'number') this.base.pitch = pitch;
    if (typeof dist === 'number') this.base.dist = dist;
    if (typeof lookY === 'number') this.base.lookY = lookY;
    this.user.yawOffset = this.user.targetYawOffset = 0;
    this.user.pitchOffset = this.user.targetPitchOffset = 0;
    this.user.distScale = this.user.targetDistScale = 1.0;
    this._updateCameraTransform(1.0);
  }

  _updateCameraTransform(dt) {
    const now = performance.now() * 0.001;
    const isAutoFilm = this.stage === 'ACT1' || this.stage === 'ACT2' || this.stage === 'ACT3';

    // Gently ease user orbit offsets back during auto-playing film acts after finger release
    if (isAutoFilm && !this.isDragging && !this.paused && now - this.lastInteractTime > 1.6) {
      const relax = Math.min(1, dt * 1.4);
      this.user.targetYawOffset = THREE.MathUtils.lerp(this.user.targetYawOffset, 0, relax);
      this.user.targetPitchOffset = THREE.MathUtils.lerp(this.user.targetPitchOffset, 0, relax);
      this.user.targetDistScale = THREE.MathUtils.lerp(this.user.targetDistScale, 1.0, relax);
    }

    // Gentle atmospheric idle drift in CURTAIN or idle FREE_CELEBRATION
    if ((this.stage === 'CURTAIN' || this.stage === 'FREE_CELEBRATION') && !this.isDragging && now - this.lastInteractTime > 2.5) {
      this.base.yaw += dt * (this.stage === 'CURTAIN' ? 0.12 : 0.065);
    }

    const damp = Math.min(1, dt * 8.5);
    this.user.yawOffset = THREE.MathUtils.lerp(this.user.yawOffset, this.user.targetYawOffset, damp);
    this.user.pitchOffset = THREE.MathUtils.lerp(this.user.pitchOffset, this.user.targetPitchOffset, damp);
    this.user.distScale = THREE.MathUtils.lerp(this.user.distScale, this.user.targetDistScale, damp);

    const aspect = this.viewportW / this.viewportH;
    const isPortrait = aspect < 0.85;
    const portraitMult = isPortrait ? THREE.MathUtils.clamp(0.84 / aspect, 1.24, 1.56) : 1.0;

    const effYaw = this.base.yaw + this.user.yawOffset;
    const effPitch = THREE.MathUtils.clamp(this.base.pitch + this.user.pitchOffset, -0.18, 1.15);
    const effDist = this.base.dist * this.user.distScale * portraitMult;

    // Proportional lookY shift on short portrait mobile viewports so hero sits above bottom HUD/card
    let portraitLookShift = 0;
    if (isPortrait) {
      portraitLookShift = this.stage === 'PROPOSAL' ? effDist * 0.095 : effDist * 0.05;
    }
    const effLookY = this.base.lookY - portraitLookShift;

    const horiz = Math.cos(effPitch) * effDist;
    this.camera.position.set(
      Math.sin(effYaw) * horiz,
      effLookY + Math.sin(effPitch) * effDist,
      Math.cos(effYaw) * horiz,
    );
    this.camera.lookAt(0, effLookY, 0);
  }

  update(dt) {
    if (!this.paused && this.actSchedule.length > 0) {
      this.actClock += dt;
      for (let i = 0; i < this.actSchedule.length; i++) {
        const ev = this.actSchedule[i];
        if (!ev.fired && this.actClock >= ev.time) {
          ev.fired = true;
          ev.fn();
        }
      }
    }
    this._updateCameraTransform(dt);
  }
}
