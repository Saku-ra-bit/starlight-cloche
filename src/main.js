import './styles/main.css';
import * as THREE from 'three';
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  BloomEffect,
  VignetteEffect,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

import envStudioUrl from './assets/env_studio.hdr';
import { getConfessionConfig, getThemePreset } from './config/confessionConfig.js';
import {
  loadStudioHdrEnv,
  createMetalPBRMaps,
  createPetalVelvetMaps,
  createRadialGlowTexture,
  createNebulaBackdropTexture,
  createExposureEffect,
  createFilmGrainEffect,
} from './scene/studioEnv.js';
import { createMusicBoxAssembly } from './scene/musicBoxModel.js';
import { createEffectsSystem } from './scene/particlesAndFireworks.js';
import { CameraDirector } from './scene/cameraDirector.js';
import { MusicEngine } from './audio/musicEngine.js';
import { createCinemaUI } from './ui/cinemaUI.js';

const LIGHTING_MOODS = [
  { name: 'Velvet', bg: 0x06050b, key: 0xfff1df, keyInt: 1.52, cool: 0x4a8eff, coolInt: 1.15, warm: 0xffce94, warmInt: 1.25, back: 0xd91c3c, backInt: 0.85 },
  { name: 'Amber', bg: 0x0c0706, key: 0xffdeb0, keyInt: 1.72, cool: 0xffa058, coolInt: 0.90, warm: 0xffc87d, warmInt: 1.55, back: 0xe6452e, backInt: 0.95 },
  { name: 'Starlight', bg: 0x040712, key: 0xe6f2ff, keyInt: 1.58, cool: 0x5cb4ff, coolInt: 1.55, warm: 0xffd6ad, warmInt: 0.95, back: 0xc92c6a, backInt: 0.85 },
];

async function bootstrap() {
  const config = getConfessionConfig();
  const theme = getThemePreset(config.themePreset);

  const canvas = document.getElementById('webgl-canvas');
  const stageWrap = document.getElementById('stage-wrap');

  const isMobile =
    /MicroMessenger|Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    window.matchMedia('(max-width: 768px), (pointer: coarse)').matches;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: isMobile,
    alpha: false,
    powerPreference: isMobile ? 'default' : 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = !isMobile;
  if (!isMobile) {
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  let currentDpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(currentDpr);
  const initW = stageWrap.clientWidth || window.innerWidth;
  const initH = stageWrap.clientHeight || window.innerHeight;
  renderer.setSize(initW, initH, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.bgInt);

  // Load real photographed studio HDRI offline for genuine 18K gold, steel & crystal reflections!
  const envRT = await loadStudioHdrEnv(renderer, envStudioUrl, theme);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.78;

  const nebulaTex = createNebulaBackdropTexture(theme);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(42, 32, 24),
    new THREE.MeshBasicMaterial({
      map: nebulaTex,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  scene.add(skyDome);

  const camera = new THREE.PerspectiveCamera(40, initW / Math.max(1, initH), 0.1, 100);

  // Studio Lighting Rig + Subtle Warm Crimson Rose Backlight for Velvet SSS!
  const hemiLight = new THREE.HemisphereLight(0x322a4a, 0x120a16, 0.44);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff1df, 1.52);
  keyLight.position.set(3.8, 6.6, 5.2);
  if (!isMobile) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    const d = 3.6;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
  }
  scene.add(keyLight);

  const rimCoolLight = new THREE.DirectionalLight(theme.rimCool, 1.15);
  rimCoolLight.position.set(-5.8, 2.8, -3.6);
  scene.add(rimCoolLight);

  const rimWarmLight = new THREE.DirectionalLight(theme.rimWarm, 1.25);
  rimWarmLight.position.set(5.6, 3.0, -3.4);
  scene.add(rimWarmLight);

  // Restrained crimson backlight behind the rose for realistic velvet SSS translucency (no salmon washout!)
  const roseBackLight = new THREE.DirectionalLight(0xd91c3c, 0.85);
  roseBackLight.position.set(0.8, 4.2, -4.8);
  scene.add(roseBackLight);

  // High-Craft 1024px Tangent-Space PBR Maps
  const textures = {
    metal: createMetalPBRMaps(1024),
    velvet: createPetalVelvetMaps(1024),
    glow: createRadialGlowTexture(256),
  };

  const musicBox = await createMusicBoxAssembly(config, theme, textures);
  scene.add(musicBox.group);

  const effects = createEffectsSystem(scene, theme, textures.glow, musicBox.petalSampleGeometry);

  const music = new MusicEngine(config.customBgmUrl);
  effects.setOnFireworkBurst(() => music.playFireworkPop());

  // Tiered Desktop Post-Processing vs Mobile Direct ACESFilmic
  let composer = null;
  let useComposer = false;
  if (!isMobile) {
    try {
      renderer.toneMapping = THREE.NoToneMapping;
      composer = new EffectComposer(renderer, {
        frameBufferType: THREE.HalfFloatType,
        multisampling: 4,
      });
      composer.addPass(new RenderPass(scene, camera));

      const n8ao = new N8AOPostPass(scene, camera, initW, initH);
      n8ao.configuration.gammaCorrection = false;
      n8ao.configuration.halfRes = true;
      n8ao.configuration.aoRadius = 0.4;
      n8ao.configuration.distanceFalloff = 0.9;
      n8ao.configuration.intensity = 1.65;
      n8ao.configuration.color = new THREE.Color(0x05070b);
      composer.addPass(n8ao);

      const bloom = new BloomEffect({
        mipmapBlur: true,
        radius: 0.36,
        luminanceThreshold: 2.9,
        luminanceSmoothing: 0.25,
        intensity: 0.085,
      });
      const smaa = new SMAAEffect();
      const exposure = createExposureEffect(1.04);
      const toneMap = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
      const vignette = new VignetteEffect({ eskil: false, offset: 0.28, darkness: 0.36 });
      const grain = createFilmGrainEffect(0.0065);

      composer.addPass(new EffectPass(camera, bloom, smaa, exposure, toneMap, vignette, grain));
      composer.setSize(initW, initH);
      useComposer = true;
    } catch (err) {
      console.warn('[Renderer] Post-processing fallback to direct rendering:', err);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      composer = null;
      useComposer = false;
    }
  }

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const tapPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const tapPoint = new THREE.Vector3();

  let director = null;
  let whisperIdx = 0;
  let moodIdx = 0;

  function applyMood(idx) {
    moodIdx = idx % LIGHTING_MOODS.length;
    const m = LIGHTING_MOODS[moodIdx];
    scene.background.setHex(m.bg);
    keyLight.color.setHex(m.key);
    keyLight.intensity = m.keyInt;
    rimCoolLight.color.setHex(m.cool);
    rimCoolLight.intensity = m.coolInt;
    rimWarmLight.color.setHex(m.warm);
    rimWarmLight.intensity = m.warmInt;
    roseBackLight.color.setHex(m.back);
    roseBackLight.intensity = m.backInt;
    ui.setMoodLabel(m.name);
  }

  function triggerRoseSecret() {
    const whispers = config.secretWhispers || [];
    const msg = whispers[whisperIdx % whispers.length] || 'Always yours, Kay. ✨';
    whisperIdx++;
    musicBox.pulseHeart();
    music.playSparkle();
    effects.spawnTouchSparkle(musicBox.getRoseWorldPosition(), 38, 0xffd28e);
    effects.launchShootingStar();
    ui.showWhisper(msg);
  }

  const ui = createCinemaUI(config, theme, {
    onStart: (muted) => director.startExperience(muted),
    onToggleMute: () => {
      const m = music.toggleMute();
      ui.setMuteState(m);
    },
    onTogglePause: () => director.togglePause(),
    onReplay: () => director.replay(),
    onCheckpointClick: () => {
      if (director.stage === 'WAIT_WIND') director.triggerWindKey();
      else if (director.stage === 'WAIT_DOME') director.triggerDomeLift();
    },
    onAccept: () => director.triggerAccept(),
    onShyClick: () => music.playSparkle(),
    onLaunchSalute: () => {
      effects.launchGrandSalute(false);
      effects.launchShootingStar();
      music.playCelebrationChord();
    },
    onCycleMood: () => {
      applyMood(moodIdx + 1);
      music.playSparkle();
    },
  });

  function handleCanvasTap(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);

    const hits = raycaster.intersectObjects(musicBox.interactables, false);
    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const kind = hitObj.userData?.interactable;

      if (kind === 'windingKey' && director.stage === 'WAIT_WIND') {
        director.triggerWindKey();
        return;
      }
      if (kind === 'crystalDome' && director.stage === 'WAIT_DOME') {
        director.triggerDomeLift();
        return;
      }
      if (kind === 'roseHeart' && (director.stage === 'FREE_CELEBRATION' || director.stage === 'ACT3' || director.stage === 'PROPOSAL')) {
        triggerRoseSecret();
        return;
      }
      if (kind === 'memory' && director.stage !== 'WAIT_WIND' && director.stage !== 'WAIT_DOME') {
        const memIdx = hitObj.userData.memoryIndex;
        const mem = config.memories[memIdx];
        if (mem) {
          music.playSparkle();
          effects.spawnTouchSparkle(hits[0].point, 24);
          ui.showMemoryModal(mem);
          return;
        }
      }
    }

    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    tapPlane.setFromNormalAndCoplanarPoint(camDir.negate(), new THREE.Vector3(0, 0.2, -1.6));
    if (raycaster.ray.intersectPlane(tapPlane, tapPoint)) {
      if (director.stage === 'FREE_CELEBRATION') {
        const fwOrigin = tapPoint.clone();
        fwOrigin.y = Math.max(1.1, Math.min(3.5, fwOrigin.y));
        effects.launchFirework(fwOrigin, 'auto');
        music.playSparkle();
      } else {
        effects.spawnTouchSparkle(tapPoint, 22);
        music.playSparkle();
      }
    }
  }

  director = new CameraDirector({
    camera,
    domElement: canvas,
    config,
    musicBox,
    effects,
    music,
    ui,
    onCanvasTap: handleCanvasTap,
  });

  function onResize() {
    const w = stageWrap.clientWidth || window.innerWidth;
    const h = stageWrap.clientHeight || window.innerHeight;
    director.setViewport(w, h);
    renderer.setSize(w, h, false);
    if (useComposer && composer) {
      composer.setSize(w, h);
    }
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => window.setTimeout(onResize, 120));

  let lastTime = performance.now();
  let rollingFrameMs = 16.7;

  function animate(now) {
    requestAnimationFrame(animate);
    const frameMs = Math.min(100, now - lastTime);
    const dt = Math.min(0.05, frameMs * 0.001);
    lastTime = now;
    const elapsed = now * 0.001;

    if (isMobile) {
      rollingFrameMs = rollingFrameMs * 0.94 + frameMs * 0.06;
      if (rollingFrameMs > 55 && currentDpr > 1.25) {
        currentDpr = Math.max(1.25, currentDpr - 0.15);
        renderer.setPixelRatio(currentDpr);
        rollingFrameMs = 24;
      }
    }

    skyDome.rotation.y += dt * 0.006;
    musicBox.update(dt, elapsed);
    effects.update(dt, elapsed);
    director.update(dt);

    if (useComposer && composer) {
      try {
        composer.render(dt);
      } catch (err) {
        console.warn('[Renderer] Runtime composer fallback:', err);
        useComposer = false;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.12;
        renderer.render(scene, camera);
      }
    } else {
      renderer.render(scene, camera);
    }
  }

  requestAnimationFrame(animate);

  window.__CONFESSION_APP__ = {
    isMobile,
    useComposer,
    cadNodes: musicBox.cadNodeNames,
    getState: () => ({
      stage: director.stage,
      paused: director.paused,
      bloom: director.base.bloom,
      domeLift: director.base.domeLift,
      viewport: [director.viewportW, director.viewportH],
    }),
    jumpToStage: (stage) => director.jumpToStage(stage),
    setCameraPose: (pose) => director.setCameraPose(pose),
    triggerWindKey: () => director.triggerWindKey(),
    triggerDomeLift: () => director.triggerDomeLift(),
    triggerAccept: () => director.triggerAccept(),
    openMemory: (idx) => ui.showMemoryModal(config.memories[idx]),
    closeMemory: () => ui.hideMemoryModal(),
    closeLetter: () => ui.hideLetterModal(),
    launchFirework: (x = 0, y = 2.2, z = -2.4, style = 'willow') =>
      effects.launchFireworkInstant(new THREE.Vector3(x, y, z), style),
    launchGrandSalute: (instant = false) => effects.launchGrandSalute(instant),
    launchShootingStar: () => effects.launchShootingStar(),
    triggerRoseSecret,
    cycleMood: () => applyMood(moodIdx + 1),
    sampleCenterBrightness: () => {
      const gl = renderer.getContext();
      const cw = canvas.width;
      const ch = canvas.height;
      const px = new Uint8Array(4 * 32 * 32);
      gl.readPixels(Math.floor(cw * 0.5 - 16), Math.floor(ch * 0.5 - 16), 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let sum = 0;
      let maxVal = 0;
      for (let i = 0; i < px.length; i += 4) {
        const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        sum += lum;
        if (lum > maxVal) maxVal = lum;
      }
      return { avgLum: +(sum / (32 * 32)).toFixed(2), maxLum: +maxVal.toFixed(1) };
    },
  };
}

bootstrap().catch((err) => {
  console.error('[ConfessionApp] Fatal initialization error:', err);
});
