import * as THREE from 'three';

/**
 * Analytical anti-aliased circular starlight + subtle 4-point diamond sparkle ShaderMaterial.
 */
function createStarlightPointMaterial({
  size = 18.0,
  minPx = 1.6,
  maxPx = 22.0,
  opacity = 0.9,
  sparkleRays = 0.35,
}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSize: { value: size },
      uMinPx: { value: minPx },
      uMaxPx: { value: maxPx },
      uOpacity: { value: opacity },
      uSparkleRays: { value: sparkleRays },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: `
      attribute vec3 color;
      varying vec3 vColor;
      uniform float uSize;
      uniform float uMinPx;
      uniform float uMaxPx;
      uniform float uPixelRatio;
      void main() {
        vColor = color;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.2, -mvPos.z);
        float ptSize = (uSize * uPixelRatio) / dist;
        gl_PointSize = clamp(ptSize, uMinPx * uPixelRatio, uMaxPx * uPixelRatio);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      uniform float uOpacity;
      uniform float uSparkleRays;
      void main() {
        vec2 p = gl_PointCoord - vec2(0.5);
        float d = length(p);
        if (d > 0.5) discard;
        float core = exp(-d * d * 28.0);
        float halo = pow(max(0.0, 1.0 - d * 2.0), 2.5) * 0.58;
        float rayH = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 6.5);
        float rayV = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 6.5);
        float rays = (rayH + rayV) * uSparkleRays * smoothstep(0.5, 0.14, d);
        float alpha = clamp((core + halo + rays) * uOpacity, 0.0, 1.0);
        vec3 col = vColor * (1.0 + core * 0.72);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

/**
 * Builds crisp 3D constellation strokes & star nodes spelling "K A Y" cleanly above the rose.
 */
function buildKayConstellationData(theme) {
  const strokes = [
    // Letter K
    [[-0.98, 0.24], [-0.98, 0.88]],
    [[-0.52, 0.88], [-0.96, 0.56]],
    [[-0.96, 0.56], [-0.50, 0.24]],
    // Letter A
    [[-0.25, 0.24], [0.00, 0.88]],
    [[0.00, 0.88], [0.25, 0.24]],
    [[-0.15, 0.48], [0.15, 0.48]],
    // Letter Y
    [[0.50, 0.88], [0.75, 0.56]],
    [[1.00, 0.88], [0.75, 0.56]],
    [[0.75, 0.56], [0.75, 0.24]],
  ];

  const lineVerts = [];
  const lineCols = [];
  const starVerts = [];
  const starCols = [];
  const cGold = new THREE.Color(0xffe6b8);
  const cWhite = new THREE.Color(0xfffaf2);
  const cRose = new THREE.Color(theme.petalTip || 0xff6b8b);

  strokes.forEach(([[x0, y0], [x1, y1]]) => {
    // Connecting constellation line
    lineVerts.push(x0, y0, 0.04, x1, y1, 0.04);
    lineCols.push(cGold.r, cGold.g, cGold.b, cGold.r, cGold.g, cGold.b);

    // Dense twinkling star points along stroke
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(4, Math.round(dist / 0.055));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const sx = x0 + (x1 - x0) * t;
      const sy = y0 + (y1 - y0) * t;
      const sz = (Math.random() - 0.5) * 0.04;
      starVerts.push(sx, sy, sz);
      const isAnchor = s === 0 || s === steps;
      const col = isAnchor ? cWhite : s % 3 === 0 ? cRose : cGold;
      const lum = isAnchor ? 1.35 : 1.0;
      starCols.push(col.r * lum, col.g * lum, col.b * lum);
    }
  });

  // Subtle decorative dots between K · A · Y
  [[-0.38, 0.55], [0.38, 0.55]].forEach(([dx, dy]) => {
    starVerts.push(dx, dy, 0.02);
    starCols.push(cWhite.r * 1.2, cWhite.g * 1.2, cWhite.b * 1.2);
  });

  return { lineVerts, lineCols, starVerts, starCols };
}

/**
 * Cinema-Grade 3D Fireworks Engine (Rising Comet Rockets + Core Flash + Dynamic Scene Light +
 * 160-Spark Curved Ribbon LineSegments Trails + Glitter Strobes), "K · A · Y" Heart Constellation,
 * Golden Shooting Stars, Swirling 3D Velvet Petals & Diamond Starfield.
 */
export function createEffectsSystem(scene, theme, glowTexture, petalGeometry) {
  const effectsRoot = new THREE.Group();
  scene.add(effectsRoot);

  const cTmp = new THREE.Color();

  // =========================================================================
  // 1. DISTANT DIAMOND STARFIELD + ORBITING GOLDEN STARDUST
  // =========================================================================
  const starCount = 480;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);

  for (let i = 0; i < starCount; i++) {
    const r = 18 + Math.random() * 16;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    if (i % 6 === 0) cTmp.setHex(theme.rimWarm);
    else if (i % 9 === 0) cTmp.setHex(theme.rimCool);
    else cTmp.setHex(0xfffaf4);
    const b = 0.42 + Math.random() * 0.58;
    starCol[i * 3] = cTmp.r * b;
    starCol[i * 3 + 1] = cTmp.g * b;
    starCol[i * 3 + 2] = cTmp.b * b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starPoints = new THREE.Points(
    starGeo,
    createStarlightPointMaterial({
      size: 120.0,
      minPx: 1.5,
      maxPx: 8.0,
      opacity: 0.88,
      sparkleRays: 0.42,
    }),
  );
  effectsRoot.add(starPoints);

  const dustCount = 220;
  const dustPos = new Float32Array(dustCount * 3);
  const dustCol = new Float32Array(dustCount * 3);
  const dustMeta = [];
  for (let i = 0; i < dustCount; i++) {
    const rad = 1.65 + Math.random() * 2.85;
    const ang = Math.random() * Math.PI * 2;
    const y = -1.6 + Math.random() * 4.1;
    const speed = (0.08 + Math.random() * 0.14) * (i % 2 === 0 ? 1 : -1);
    const rise = 0.05 + Math.random() * 0.10;
    dustMeta.push({ rad, ang, y, speed, rise, phase: Math.random() * Math.PI * 2 });
    dustPos[i * 3] = Math.cos(ang) * rad;
    dustPos[i * 3 + 1] = y;
    dustPos[i * 3 + 2] = Math.sin(ang) * rad;

    cTmp.setHex(i % 5 === 0 ? theme.petalTip : theme.rimWarm);
    const b = 0.52 + Math.random() * 0.48;
    dustCol[i * 3] = cTmp.r * b;
    dustCol[i * 3 + 1] = cTmp.g * b;
    dustCol[i * 3 + 2] = cTmp.b * b;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
  const dustMat = createStarlightPointMaterial({
    size: 44.0,
    minPx: 1.8,
    maxPx: 10.5,
    opacity: 0.76,
    sparkleRays: 0.35,
  });
  effectsRoot.add(new THREE.Points(dustGeo, dustMat));

  // =========================================================================
  // 2. 3D INSTANCED SWIRLING VELVET ROSE PETALS (48 petals)
  // =========================================================================
  const petalCount = 48;
  const floatingPetalMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.80,
    metalness: 0.0,
    sheen: 0.85,
    sheenColor: new THREE.Color(theme.petalSheen),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0,
  });
  const petalInst = new THREE.InstancedMesh(petalGeometry, floatingPetalMat, petalCount);
  petalInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  effectsRoot.add(petalInst);

  const petalStates = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < petalCount; i++) {
    petalStates.push({
      ang: Math.random() * Math.PI * 2,
      rad: 1.55 + Math.random() * 2.5,
      y: -1.4 + Math.random() * 3.8,
      angSpeed: 0.18 + Math.random() * 0.24,
      fallSpeed: 0.10 + Math.random() * 0.16,
      rotX: Math.random() * Math.PI * 2,
      rotY: Math.random() * Math.PI * 2,
      rotZ: Math.random() * Math.PI * 2,
      spinX: (Math.random() - 0.5) * 1.4,
      spinY: (Math.random() - 0.5) * 1.6,
      scale: 0.20 + Math.random() * 0.16,
      burstVel: 0,
    });
  }
  let targetPetalActivity = 0.0;
  let currentPetalActivity = 0.0;

  // =========================================================================
  // 3. INTERACTIVE TOUCH SPARKLES & DOME DOUBLE-HELIX SPIRAL POOL
  // =========================================================================
  const sparkleMax = 480;
  const spPos = new Float32Array(sparkleMax * 3);
  const spCol = new Float32Array(sparkleMax * 3);
  const spVel = [];
  const spLife = new Float32Array(sparkleMax);
  const spMaxLife = new Float32Array(sparkleMax);
  for (let i = 0; i < sparkleMax; i++) {
    spPos[i * 3 + 1] = -999;
    spVel.push(new THREE.Vector3());
  }

  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
  effectsRoot.add(
    new THREE.Points(
      spGeo,
      createStarlightPointMaterial({
        size: 64.0,
        minPx: 2.0,
        maxPx: 14.0,
        opacity: 0.96,
        sparkleRays: 0.52,
      }),
    ),
  );

  let spCursor = 0;
  function spawnTouchSparkle(worldPos, count = 28, colorOverride = null) {
    for (let i = 0; i < count; i++) {
      const idx = spCursor;
      spCursor = (spCursor + 1) % sparkleMax;
      spPos[idx * 3] = worldPos.x + (Math.random() - 0.5) * 0.14;
      spPos[idx * 3 + 1] = worldPos.y + (Math.random() - 0.5) * 0.14;
      spPos[idx * 3 + 2] = worldPos.z + (Math.random() - 0.5) * 0.14;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 0.45 + Math.random() * 1.45;
      spVel[idx].set(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.cos(phi) * speed * 0.8 + 0.45,
        Math.sin(phi) * Math.sin(theta) * speed,
      );

      const hex = colorOverride || (i % 3 === 0 ? theme.petalTip : theme.rimWarm);
      cTmp.setHex(hex);
      spCol[idx * 3] = cTmp.r;
      spCol[idx * 3 + 1] = cTmp.g;
      spCol[idx * 3 + 2] = cTmp.b;

      spMaxLife[idx] = 0.85 + Math.random() * 0.80;
      spLife[idx] = spMaxLife[idx];
    }
    spGeo.attributes.position.needsUpdate = true;
    spGeo.attributes.color.needsUpdate = true;
  }

  // =========================================================================
  // 4. CINEMA-GRADE 3D STREAKY FIREWORKS ENGINE
  //    (Rising Comet Rockets + Core Flash + Dynamic PointLight + 9-Frame LineSegments Trails)
  // =========================================================================
  const fwFlashLight = new THREE.PointLight(0xffd28e, 0.0, 14.0, 1.4);
  fwFlashLight.position.set(0, 2.4, -1.8);
  effectsRoot.add(fwFlashLight);

  // Detonation bloom flash sprites pool
  const flashPool = [];
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xfff0cc,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    effectsRoot.add(sprite);
    flashPool.push({ sprite, life: 0, maxLife: 0.36 });
  }
  let flashCursor = 0;
  function spawnDetonationFlash(pos, colorHex) {
    const f = flashPool[flashCursor];
    flashCursor = (flashCursor + 1) % flashPool.length;
    f.sprite.position.copy(pos);
    f.sprite.material.color.setHex(colorHex).lerp(new THREE.Color(0xffffff), 0.55);
    f.sprite.visible = true;
    f.life = f.maxLife;
    fwFlashLight.position.set(pos.x * 0.65, pos.y * 0.75, Math.max(-1.6, pos.z + 1.2));
    fwFlashLight.color.setHex(colorHex);
    fwFlashLight.intensity = 6.5;
  }

  // Pooled 1100 firework sparks with 14-frame history ring-buffer -> 13 connected LineSegments per spark!
  const FW_MAX_SPARKS = 1100;
  const TRAIL_PTS = 14;
  const TRAIL_SEGS = TRAIL_PTS - 1;
  const fwLinePos = new Float32Array(FW_MAX_SPARKS * TRAIL_SEGS * 2 * 3);
  const fwLineCol = new Float32Array(FW_MAX_SPARKS * TRAIL_SEGS * 2 * 3);
  const fwTipPos = new Float32Array(FW_MAX_SPARKS * 3);
  const fwTipCol = new Float32Array(FW_MAX_SPARKS * 3);

  const fwSparks = [];
  for (let i = 0; i < FW_MAX_SPARKS; i++) {
    fwTipPos[i * 3 + 1] = -999;
    const hist = new Float32Array(TRAIL_PTS * 3);
    for (let h = 0; h < TRAIL_PTS; h++) hist[h * 3 + 1] = -999;
    fwSparks.push({
      active: false,
      x: 0, y: -999, z: 0,
      vx: 0, vy: 0, vz: 0,
      drag: 0.24,
      gravity: 0.85,
      r: 1, g: 0.85, b: 0.55,
      tailR: 0.9, tailG: 0.45, tailB: 0.15,
      strobe: false,
      life: 0,
      maxLife: 1.8,
      hist,
    });
  }

  const fwLineGeo = new THREE.BufferGeometry();
  fwLineGeo.setAttribute('position', new THREE.BufferAttribute(fwLinePos, 3));
  fwLineGeo.setAttribute('color', new THREE.BufferAttribute(fwLineCol, 3));
  const fwLines = new THREE.LineSegments(
    fwLineGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  fwLines.frustumCulled = false;
  effectsRoot.add(fwLines);

  const fwTipGeo = new THREE.BufferGeometry();
  fwTipGeo.setAttribute('position', new THREE.BufferAttribute(fwTipPos, 3));
  fwTipGeo.setAttribute('color', new THREE.BufferAttribute(fwTipCol, 3));
  const fwTips = new THREE.Points(
    fwTipGeo,
    createStarlightPointMaterial({
      size: 130.0,
      minPx: 2.5,
      maxPx: 20.0,
      opacity: 1.0,
      sparkleRays: 0.58,
    }),
  );
  fwTips.frustumCulled = false;
  effectsRoot.add(fwTips);

  // Rising Comet Rockets + Shooting Stars LineSegments
  const MAX_STREAKS = 10;
  const rockets = [];
  const shootingStars = [];
  const streakPos = new Float32Array(MAX_STREAKS * 2 * 3);
  const streakCol = new Float32Array(MAX_STREAKS * 2 * 3);
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  streakGeo.setAttribute('color', new THREE.BufferAttribute(streakCol, 3));
  const streakLines = new THREE.LineSegments(
    streakGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  streakLines.frustumCulled = false;
  effectsRoot.add(streakLines);

  let fwSparkCursor = 0;
  let celebrationActive = false;
  let nextAutoFwTimer = 0.25;
  let nextShootingStarTimer = 2.8;
  let styleCycle = 0;
  let onFireworkBurstCallback = null;

  function allocateSpark(ox, oy, oz, vx, vy, vz, headHex, tailHex, opts = {}) {
    const sp = fwSparks[fwSparkCursor];
    fwSparkCursor = (fwSparkCursor + 1) % FW_MAX_SPARKS;
    sp.active = true;
    sp.x = ox;
    sp.y = oy;
    sp.z = oz;
    sp.vx = vx;
    sp.vy = vy;
    sp.vz = vz;
    sp.drag = opts.drag ?? 0.22;
    sp.gravity = opts.gravity ?? 0.92;
    sp.strobe = Boolean(opts.strobe);
    sp.maxLife = opts.maxLife ?? (1.85 + Math.random() * 0.75);
    sp.life = sp.maxLife;

    cTmp.setHex(headHex);
    sp.r = cTmp.r * 1.35;
    sp.g = cTmp.g * 1.35;
    sp.b = cTmp.b * 1.35;

    cTmp.setHex(tailHex);
    sp.tailR = cTmp.r;
    sp.tailG = cTmp.g;
    sp.tailB = cTmp.b;

    for (let h = 0; h < TRAIL_PTS; h++) {
      sp.hist[h * 3] = ox;
      sp.hist[h * 3 + 1] = oy;
      sp.hist[h * 3 + 2] = oz;
    }
  }

  function detonateFirework(origin, style = 'auto') {
    const styles = ['willow', 'chrysanthemum', 'heart', 'sapphire'];
    const chosen = style === 'auto' ? styles[styleCycle++ % styles.length] : style;
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;

    if (chosen === 'willow') {
      spawnDetonationFlash(origin, 0xffd27a);
      const count = 160;
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = 2.0 + Math.random() * 1.75;
        allocateSpark(
          ox, oy, oz,
          Math.sin(phi) * Math.cos(theta) * spd,
          Math.cos(phi) * spd + 0.35,
          Math.sin(phi) * Math.sin(theta) * spd,
          0xfff6d4,
          0xe6882c,
          { drag: 0.16, gravity: 1.28, strobe: i % 3 === 0, maxLife: 2.15 + Math.random() * 0.85 },
        );
      }
    } else if (chosen === 'heart') {
      spawnDetonationFlash(origin, 0xff4d84);
      const count = 150;
      for (let i = 0; i < count; i++) {
        const t = (i / count) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const spread = 0.145 + (Math.random() - 0.5) * 0.025;
        const isGoldCore = i % 4 === 0;
        allocateSpark(
          ox, oy, oz,
          hx * spread,
          hy * spread + 0.25,
          (Math.random() - 0.5) * 0.45,
          isGoldCore ? 0xffe8a8 : 0xff548e,
          isGoldCore ? 0xd98434 : 0xbf1748,
          { drag: 0.20, gravity: 0.62, strobe: i % 5 === 0, maxLife: 1.95 + Math.random() * 0.55 },
        );
      }
    } else if (chosen === 'sapphire') {
      spawnDetonationFlash(origin, 0x6ec2ff);
      const count = 155;
      for (let i = 0; i < count; i++) {
        const isRing = i < 42;
        let vx, vy, vz;
        if (isRing) {
          const a = (i / 42) * Math.PI * 2;
          const spd = 2.05 + Math.random() * 0.25;
          vx = Math.cos(a) * spd;
          vy = Math.sin(a) * spd;
          vz = (Math.random() - 0.5) * 0.35;
        } else {
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const spd = 2.2 + Math.random() * 1.4;
          vx = Math.sin(phi) * Math.cos(theta) * spd;
          vy = Math.cos(phi) * spd;
          vz = Math.sin(phi) * Math.sin(theta) * spd;
        }
        allocateSpark(
          ox, oy, oz, vx, vy, vz,
          isRing ? 0xfff3d1 : 0x70c6ff,
          isRing ? 0xe09f4a : 0x2658d4,
          { drag: 0.22, gravity: 0.92, strobe: i % 4 === 0, maxLife: 1.85 + Math.random() * 0.65 },
        );
      }
    } else {
      // Crimson-Rose Double Chrysanthemum
      spawnDetonationFlash(origin, 0xff6288);
      const count = 165;
      for (let i = 0; i < count; i++) {
        const isInner = i < 50;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = isInner ? (1.25 + Math.random() * 0.5) : (2.35 + Math.random() * 1.35);
        allocateSpark(
          ox, oy, oz,
          Math.sin(phi) * Math.cos(theta) * spd,
          Math.cos(phi) * spd + 0.18,
          Math.sin(phi) * Math.sin(theta) * spd,
          isInner ? 0xfff0be : 0xff4c7c,
          isInner ? 0xe59c42 : 0xb01238,
          { drag: 0.20, gravity: 0.95, strobe: i % 4 === 0, maxLife: 1.9 + Math.random() * 0.7 },
        );
      }
    }

    if (onFireworkBurstCallback) onFireworkBurstCallback();
  }

  function launchFirework(target, style = 'auto') {
    rockets.push({
      start: new THREE.Vector3(target.x * 0.45, -1.65, target.z),
      target: target.clone(),
      t: 0,
      dur: 0.44 + Math.random() * 0.14,
      style,
    });
  }

  function launchFireworkInstant(origin, style = 'auto') {
    detonateFirework(origin, style);
  }

  function launchGrandSalute(instant = false) {
    const shells = [
      { pos: new THREE.Vector3(-1.82, 1.92, -2.50), style: 'willow' },
      { pos: new THREE.Vector3(0.0, 2.28, -2.70), style: 'heart' },
      { pos: new THREE.Vector3(1.82, 1.98, -2.55), style: 'chrysanthemum' },
    ];
    shells.forEach((sh) => {
      if (instant) detonateFirework(sh.pos, sh.style);
      else launchFirework(sh.pos, sh.style);
    });
  }

  function launchShootingStar() {
    const fromLeft = Math.random() > 0.5;
    const startX = fromLeft ? -5.8 : 5.8;
    const endX = fromLeft ? 5.2 : -5.2;
    const startY = 2.6 + Math.random() * 1.8;
    const endY = startY - (1.2 + Math.random() * 1.1);
    const z = -3.8 - Math.random() * 2.2;
    shootingStars.push({
      start: new THREE.Vector3(startX, startY, z),
      end: new THREE.Vector3(endX, endY, z),
      t: 0,
      dur: 0.85 + Math.random() * 0.35,
    });
  }

  // =========================================================================
  // 5. SURPRISE 1: PULSING 3D HEART + RADIANT "K · A · Y" STAR CONSTELLATION
  // =========================================================================
  const constellationGroup = new THREE.Group();
  constellationGroup.position.set(0, 0.96, -2.15);
  effectsRoot.add(constellationGroup);

  const heartCount = 240;
  const heartPos = new Float32Array(heartCount * 3);
  const heartCol = new Float32Array(heartCount * 3);
  const heartLinePos = new Float32Array(heartCount * 2 * 3);
  const heartLineCol = new Float32Array(heartCount * 2 * 3);

  const hPts = [];
  for (let i = 0; i < heartCount; i++) {
    const t = (i / heartCount) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3) * 0.125;
    const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 0.125 + 0.35;
    // Pure smooth curve at z=0 for crisp heartLinePos (ZERO jagged zigzag!)
    hPts.push([hx, hy, 0]);

    heartPos[i * 3] = hx + (Math.random() - 0.5) * 0.06;
    heartPos[i * 3 + 1] = hy + (Math.random() - 0.5) * 0.06;
    heartPos[i * 3 + 2] = (Math.random() - 0.5) * 0.12;

    cTmp.setHex(i % 3 === 0 ? theme.rimWarm : theme.petalTip);
    heartCol[i * 3] = cTmp.r * 1.15;
    heartCol[i * 3 + 1] = cTmp.g * 1.15;
    heartCol[i * 3 + 2] = cTmp.b * 1.15;
  }
  for (let i = 0; i < heartCount; i++) {
    const p0 = hPts[i];
    const p1 = hPts[(i + 1) % heartCount];
    const base = i * 6;
    heartLinePos[base] = p0[0];
    heartLinePos[base + 1] = p0[1];
    heartLinePos[base + 2] = p0[2];
    heartLinePos[base + 3] = p1[0];
    heartLinePos[base + 4] = p1[1];
    heartLinePos[base + 5] = p1[2];
    heartLineCol[base] = 0.92;
    heartLineCol[base + 1] = 0.56;
    heartLineCol[base + 2] = 0.62;
    heartLineCol[base + 3] = 0.92;
    heartLineCol[base + 4] = 0.56;
    heartLineCol[base + 5] = 0.62;
  }

  const heartGeo = new THREE.BufferGeometry();
  heartGeo.setAttribute('position', new THREE.BufferAttribute(heartPos, 3));
  heartGeo.setAttribute('color', new THREE.BufferAttribute(heartCol, 3));
  const heartMat = createStarlightPointMaterial({
    size: 74.0,
    minPx: 2.0,
    maxPx: 14.0,
    opacity: 0.0,
    sparkleRays: 0.48,
  });
  constellationGroup.add(new THREE.Points(heartGeo, heartMat));

  const heartLineGeo = new THREE.BufferGeometry();
  heartLineGeo.setAttribute('position', new THREE.BufferAttribute(heartLinePos, 3));
  heartLineGeo.setAttribute('color', new THREE.BufferAttribute(heartLineCol, 3));
  const heartLineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  constellationGroup.add(new THREE.LineSegments(heartLineGeo, heartLineMat));

  // Glowing "K A Y" constellation centered proudly in the upper heart cavity above the rose!
  const kayData = buildKayConstellationData(theme);
  const kayStarGeo = new THREE.BufferGeometry();
  kayStarGeo.setAttribute('position', new THREE.Float32BufferAttribute(kayData.starVerts, 3));
  kayStarGeo.setAttribute('color', new THREE.Float32BufferAttribute(kayData.starCols, 3));
  const kayStarMat = createStarlightPointMaterial({
    size: 94.0,
    minPx: 2.6,
    maxPx: 16.0,
    opacity: 0.0,
    sparkleRays: 0.62,
  });
  constellationGroup.add(new THREE.Points(kayStarGeo, kayStarMat));

  const kayLineGeo = new THREE.BufferGeometry();
  kayLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(kayData.lineVerts, 3));
  kayLineGeo.setAttribute('color', new THREE.Float32BufferAttribute(kayData.lineCols, 3));
  const kayLineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  constellationGroup.add(new THREE.LineSegments(kayLineGeo, kayLineMat));

  let heartTargetOpacity = 0.0;

  return {
    flashLight: fwFlashLight,
    setPetalActivity(v) {
      targetPetalActivity = THREE.MathUtils.clamp(v, 0, 1);
    },
    triggerBloomBurst() {
      targetPetalActivity = 1.0;
      for (let i = 0; i < petalCount; i++) {
        const ps = petalStates[i];
        ps.rad = 1.05 + Math.random() * 1.45;
        ps.y = -0.2 + Math.random() * 1.6;
        ps.burstVel = 0.65 + Math.random() * 0.95;
      }
      // Double-helix golden spiral ribbon wrapping up the lifting crystal dome!
      for (let k = 0; k < 14; k++) {
        const t = k / 13;
        const a1 = t * Math.PI * 4.0;
        const a2 = a1 + Math.PI;
        const y = -0.65 + t * 2.35;
        const r = 1.24 * (1.0 - t * 0.25);
        spawnTouchSparkle(new THREE.Vector3(Math.cos(a1) * r, y, Math.sin(a1) * r), 10, theme.rimWarm);
        spawnTouchSparkle(new THREE.Vector3(Math.cos(a2) * r, y, Math.sin(a2) * r), 10, 0xfff4d6);
      }
    },
    spawnTouchSparkle,
    launchFirework,
    launchFireworkInstant,
    launchGrandSalute,
    launchShootingStar,
    setOnFireworkBurst(cb) {
      onFireworkBurstCallback = cb;
    },
    setCelebrationActive(active) {
      celebrationActive = active;
      heartTargetOpacity = active ? 0.96 : 0.0;
      if (active) {
        nextAutoFwTimer = 1.35;
        launchGrandSalute(false);
        launchShootingStar();
      }
    },
    resetAll() {
      celebrationActive = false;
      heartTargetOpacity = 0.0;
      targetPetalActivity = 0.0;
      currentPetalActivity = 0.0;
      floatingPetalMat.opacity = 0.0;
      rockets.length = 0;
      shootingStars.length = 0;
    },
    update(dt, elapsed) {
      starPoints.rotation.y += dt * 0.007;

      // Orbiting stardust
      const dPosArr = dustGeo.attributes.position.array;
      for (let i = 0; i < dustCount; i++) {
        const dm = dustMeta[i];
        dm.ang += dt * dm.speed;
        dm.y += dt * dm.rise;
        if (dm.y > 2.7) dm.y = -1.65;
        const r = dm.rad + Math.sin(elapsed * 0.8 + dm.phase) * 0.12;
        dPosArr[i * 3] = Math.cos(dm.ang) * r;
        dPosArr[i * 3 + 1] = dm.y;
        dPosArr[i * 3 + 2] = Math.sin(dm.ang) * r;
      }
      dustGeo.attributes.position.needsUpdate = true;
      dustMat.uniforms.uOpacity.value = 0.62 + Math.sin(elapsed * 1.7) * 0.14;

      // Swirling 3D velvet petals
      currentPetalActivity = THREE.MathUtils.lerp(currentPetalActivity, targetPetalActivity, Math.min(1, dt * 2.2));
      floatingPetalMat.opacity = currentPetalActivity * 0.92;
      petalInst.visible = currentPetalActivity > 0.02;
      if (petalInst.visible) {
        for (let i = 0; i < petalCount; i++) {
          const ps = petalStates[i];
          ps.ang += dt * ps.angSpeed;
          ps.rad += dt * ps.burstVel * 0.65;
          ps.burstVel *= Math.pow(0.18, dt);
          if (ps.rad > 3.6) ps.rad = 1.5 + (i % 7) * 0.28;
          ps.y -= dt * ps.fallSpeed;
          if (ps.y < -1.65) ps.y = 2.45;
          ps.rotX += dt * ps.spinX;
          ps.rotY += dt * ps.spinY;
          dummy.position.set(Math.cos(ps.ang) * ps.rad, ps.y, Math.sin(ps.ang) * ps.rad);
          dummy.rotation.set(ps.rotX, ps.rotY, ps.rotZ);
          dummy.scale.setScalar(ps.scale * (0.45 + 0.55 * currentPetalActivity));
          dummy.updateMatrix();
          petalInst.setMatrixAt(i, dummy.matrix);
        }
        petalInst.instanceMatrix.needsUpdate = true;
      }

      // Touch sparkles
      let spDirty = false;
      for (let i = 0; i < sparkleMax; i++) {
        if (spLife[i] > 0) {
          spLife[i] -= dt;
          spDirty = true;
          if (spLife[i] <= 0) {
            spPos[i * 3 + 1] = -999;
          } else {
            const v = spVel[i];
            v.multiplyScalar(Math.pow(0.28, dt));
            v.y += dt * 0.16;
            spPos[i * 3] += v.x * dt;
            spPos[i * 3 + 1] += v.y * dt;
            spPos[i * 3 + 2] += v.z * dt;
            const fade = spLife[i] / spMaxLife[i];
            spCol[i * 3] *= 0.985 + 0.015 * fade;
            spCol[i * 3 + 1] *= 0.985 + 0.015 * fade;
            spCol[i * 3 + 2] *= 0.985 + 0.015 * fade;
          }
        }
      }
      if (spDirty) {
        spGeo.attributes.position.needsUpdate = true;
        spGeo.attributes.color.needsUpdate = true;
      }

      // Auto-cadence celebration fireworks & periodic shooting stars
      if (celebrationActive) {
        nextAutoFwTimer -= dt;
        if (nextAutoFwTimer <= 0) {
          nextAutoFwTimer = 1.15 + Math.random() * 0.65;
          const fx = (Math.random() - 0.5) * 4.8;
          const fy = 1.65 + Math.random() * 1.65;
          const fz = -2.1 - Math.random() * 1.5;
          launchFirework(new THREE.Vector3(fx, fy, fz), 'auto');
        }
        nextShootingStarTimer -= dt;
        if (nextShootingStarTimer <= 0) {
          nextShootingStarTimer = 3.5 + Math.random() * 2.5;
          launchShootingStar();
        }
      }

      // Update rising rockets & shooting stars LineSegments
      streakPos.fill(-999);
      let streakIdx = 0;

      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i];
        rk.t += dt / rk.dur;
        if (rk.t >= 1.0) {
          detonateFirework(rk.target, rk.style);
          rockets.splice(i, 1);
          continue;
        }
        const eased = 1.0 - Math.pow(1.0 - rk.t, 2.2);
        const prevEased = Math.max(0, 1.0 - Math.pow(1.0 - Math.max(0, rk.t - 0.14), 2.2));
        if (streakIdx < MAX_STREAKS) {
          const b = streakIdx * 6;
          streakPos[b] = THREE.MathUtils.lerp(rk.start.x, rk.target.x, eased);
          streakPos[b + 1] = THREE.MathUtils.lerp(rk.start.y, rk.target.y, eased);
          streakPos[b + 2] = THREE.MathUtils.lerp(rk.start.z, rk.target.z, eased);
          streakPos[b + 3] = THREE.MathUtils.lerp(rk.start.x, rk.target.x, prevEased);
          streakPos[b + 4] = THREE.MathUtils.lerp(rk.start.y, rk.target.y, prevEased);
          streakPos[b + 5] = THREE.MathUtils.lerp(rk.start.z, rk.target.z, prevEased);
          streakCol[b] = 1.4; streakCol[b + 1] = 1.25; streakCol[b + 2] = 0.85;
          streakCol[b + 3] = 0.4; streakCol[b + 4] = 0.22; streakCol[b + 5] = 0.05;
          streakIdx++;
        }
      }

      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const ss = shootingStars[i];
        ss.t += dt / ss.dur;
        if (ss.t >= 1.0) {
          shootingStars.splice(i, 1);
          continue;
        }
        const head = Math.min(1, ss.t);
        const tail = Math.max(0, ss.t - 0.22);
        const fade = Math.sin(ss.t * Math.PI);
        if (streakIdx < MAX_STREAKS) {
          const b = streakIdx * 6;
          streakPos[b] = THREE.MathUtils.lerp(ss.start.x, ss.end.x, head);
          streakPos[b + 1] = THREE.MathUtils.lerp(ss.start.y, ss.end.y, head);
          streakPos[b + 2] = ss.start.z;
          streakPos[b + 3] = THREE.MathUtils.lerp(ss.start.x, ss.end.x, tail);
          streakPos[b + 4] = THREE.MathUtils.lerp(ss.start.y, ss.end.y, tail);
          streakPos[b + 5] = ss.start.z;
          streakCol[b] = 1.5 * fade; streakCol[b + 1] = 1.4 * fade; streakCol[b + 2] = 1.15 * fade;
          streakCol[b + 3] = 0.1 * fade; streakCol[b + 4] = 0.08 * fade; streakCol[b + 5] = 0.04 * fade;
          streakIdx++;
        }
      }
      streakGeo.attributes.position.needsUpdate = true;
      streakGeo.attributes.color.needsUpdate = true;

      // Update detonation flash sprites & dynamic scene light decay
      if (fwFlashLight.intensity > 0.02) {
        fwFlashLight.intensity *= Math.pow(0.012, dt);
      } else {
        fwFlashLight.intensity = 0;
      }
      for (let i = 0; i < flashPool.length; i++) {
        const f = flashPool[i];
        if (f.life > 0) {
          f.life -= dt;
          if (f.life <= 0) {
            f.sprite.visible = false;
          } else {
            const p = 1.0 - f.life / f.maxLife;
            const sc = 0.4 + p * 2.9;
            f.sprite.scale.set(sc, sc, 1);
            f.sprite.material.opacity = Math.pow(1.0 - p, 1.6) * 0.95;
          }
        }
      }

      // Update 1100 Firework Sparks & 9-Frame Curved Streaky LineSegments Trails!
      let fwDirty = false;
      for (let i = 0; i < FW_MAX_SPARKS; i++) {
        const sp = fwSparks[i];
        if (!sp.active) continue;
        fwDirty = true;
        sp.life -= dt;
        const lineOffset = i * TRAIL_SEGS * 6;

        if (sp.life <= 0) {
          sp.active = false;
          fwTipPos[i * 3 + 1] = -999;
          for (let s = 0; s < TRAIL_SEGS * 6; s += 3) {
            fwLinePos[lineOffset + s + 1] = -999;
          }
          continue;
        }

        // Shift trail ring history
        for (let h = TRAIL_PTS - 1; h > 0; h--) {
          sp.hist[h * 3] = sp.hist[(h - 1) * 3];
          sp.hist[h * 3 + 1] = sp.hist[(h - 1) * 3 + 1];
          sp.hist[h * 3 + 2] = sp.hist[(h - 1) * 3 + 2];
        }

        const dragFactor = Math.pow(sp.drag, dt);
        sp.vx *= dragFactor;
        sp.vy = sp.vy * dragFactor - sp.gravity * dt;
        sp.vz *= dragFactor;

        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.z += sp.vz * dt;

        sp.hist[0] = sp.x;
        sp.hist[1] = sp.y;
        sp.hist[2] = sp.z;

        const ratio = sp.life / sp.maxLife;
        const strobe = sp.strobe && ratio < 0.55
          ? (Math.sin(elapsed * 42 + i * 3.1) > 0.15 ? 1.35 : 0.25)
          : (0.85 + 0.15 * Math.sin(elapsed * 20 + i));
        const headLum = Math.pow(ratio, 0.55) * strobe;

        fwTipPos[i * 3] = sp.x;
        fwTipPos[i * 3 + 1] = sp.y;
        fwTipPos[i * 3 + 2] = sp.z;
        fwTipCol[i * 3] = sp.r * headLum;
        fwTipCol[i * 3 + 1] = sp.g * headLum;
        fwTipCol[i * 3 + 2] = sp.b * headLum;

        // Write 8 connected curved line segments with blazing tip -> warm fading tail gradient
        for (let s = 0; s < TRAIL_SEGS; s++) {
          const b = lineOffset + s * 6;
          fwLinePos[b] = sp.hist[s * 3];
          fwLinePos[b + 1] = sp.hist[s * 3 + 1];
          fwLinePos[b + 2] = sp.hist[s * 3 + 2];
          fwLinePos[b + 3] = sp.hist[(s + 1) * 3];
          fwLinePos[b + 4] = sp.hist[(s + 1) * 3 + 1];
          fwLinePos[b + 5] = sp.hist[(s + 1) * 3 + 2];

          const t0 = 1.0 - s / TRAIL_SEGS;
          const t1 = 1.0 - (s + 1) / TRAIL_SEGS;
          const fade0 = Math.pow(t0, 1.35) * ratio * 1.42;
          const fade1 = Math.pow(t1, 1.35) * ratio * 1.42;

          const r0 = THREE.MathUtils.lerp(sp.tailR, sp.r, t0) * fade0;
          const g0 = THREE.MathUtils.lerp(sp.tailG, sp.g, t0) * fade0;
          const b0 = THREE.MathUtils.lerp(sp.tailB, sp.b, t0) * fade0;
          const r1 = THREE.MathUtils.lerp(sp.tailR, sp.r, t1) * fade1;
          const g1 = THREE.MathUtils.lerp(sp.tailG, sp.g, t1) * fade1;
          const b1 = THREE.MathUtils.lerp(sp.tailB, sp.b, t1) * fade1;

          fwLineCol[b] = r0;
          fwLineCol[b + 1] = g0;
          fwLineCol[b + 2] = b0;
          fwLineCol[b + 3] = r1;
          fwLineCol[b + 4] = g1;
          fwLineCol[b + 5] = b1;
        }
      }
      if (fwDirty) {
        fwLineGeo.attributes.position.needsUpdate = true;
        fwLineGeo.attributes.color.needsUpdate = true;
        fwTipGeo.attributes.position.needsUpdate = true;
        fwTipGeo.attributes.color.needsUpdate = true;
      }

      // Pulsing 3D Heart + "K · A · Y" Constellation
      const curOp = heartMat.uniforms.uOpacity.value;
      const nextOp = THREE.MathUtils.lerp(curOp, heartTargetOpacity, Math.min(1, dt * 1.9));
      heartMat.uniforms.uOpacity.value = nextOp;
      heartLineMat.opacity = nextOp * 0.24;
      kayStarMat.uniforms.uOpacity.value = nextOp * 1.0;
      kayLineMat.opacity = nextOp * 0.52;
      constellationGroup.visible = nextOp > 0.01;
      if (constellationGroup.visible) {
        const beat = 1.0 + Math.sin(elapsed * 2.5) * 0.038 + Math.sin(elapsed * 5.0) * 0.012;
        constellationGroup.scale.setScalar(beat);
        constellationGroup.rotation.y = Math.sin(elapsed * 0.45) * 0.14;
      }
    },
  };
}
