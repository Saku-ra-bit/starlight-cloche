import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { Effect } from 'postprocessing';

/**
 * Linear exposure adjustment right before ACESFilmic tone mapping.
 */
export function createExposureEffect(exposure = 1.12) {
  return new Effect(
    'ExposureEffect',
    `uniform float uExposure;
     void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
       outputColor = vec4(max(vec3(0.0), inputColor.rgb * uExposure), inputColor.a);
     }`,
    {
      uniforms: new Map([['uExposure', new THREE.Uniform(exposure)]]),
    },
  );
}

/**
 * Subtle static cinema film grain (0.65%) for organic warmth without banding.
 */
export function createFilmGrainEffect(strength = 0.0065) {
  return new Effect(
    'FilmGrainEffect',
    `uniform float uStrength;
     float _fgHash(vec2 p) {
       p = fract(p * vec2(123.34, 456.21));
       p += dot(p, p + 45.32);
       return fract(p.x * p.y);
     }
     void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
       float g = (_fgHash(gl_FragCoord.xy) - 0.5) * uStrength;
       outputColor = vec4(clamp(inputColor.rgb + g, 0.0, 1.0), inputColor.a);
     }`,
    {
      uniforms: new Map([['uStrength', new THREE.Uniform(strength)]]),
    },
  );
}

function decodeBase64DataUrl(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Loads a real photographed CC0 equirectangular HDRI offline in memory (ZERO fetch("data:...")),
 * baked via PMREMGenerator for genuine photographic reflections on 18K rose gold, steel & crystal.
 */
export async function loadStudioHdrEnv(renderer, hdrUrl, theme) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  try {
    const loader = new HDRLoader();
    loader.setDataType(THREE.FloatType);
    let hdrTex;
    if (typeof hdrUrl === 'string' && hdrUrl.startsWith('data:')) {
      const parsed = loader.parse(decodeBase64DataUrl(hdrUrl));
      // Soft-knee compress extreme studio HDR peaks (>2.8 linear, e.g. 441.0 sun spots)
      // so 18K gold gets rich photographic reflections without blinding white bloom washout!
      const data = parsed.data;
      const knee = 1.8;
      for (let i = 0; i < data.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          const v = data[i + c];
          if (v > knee) {
            data[i + c] = knee + Math.log1p(v - knee) * 0.55;
          }
        }
      }
      hdrTex = new THREE.DataTexture(
        data,
        parsed.width,
        parsed.height,
        THREE.RGBAFormat,
        THREE.FloatType,
      );
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
      hdrTex.magFilter = THREE.LinearFilter;
      hdrTex.minFilter = THREE.LinearFilter;
      hdrTex.needsUpdate = true;
    } else {
      hdrTex = await loader.loadAsync(hdrUrl);
      const data = hdrTex.image && hdrTex.image.data;
      if (data && data.length) {
        const knee = 1.8;
        for (let i = 0; i < data.length; i += 4) {
          for (let c = 0; c < 3; c++) {
            const v = data[i + c];
            if (v > knee) {
              data[i + c] = knee + Math.log1p(v - knee) * 0.55;
            }
          }
        }
        hdrTex.needsUpdate = true;
      }
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
    }
    const rt = pmrem.fromEquirectangular(hdrTex);
    hdrTex.dispose();
    pmrem.dispose();
    return rt;
  } catch (err) {
    console.warn('[StudioEnv] HDRI decode fallback to procedural PMREM studio:', err);
    pmrem.dispose();
    return createStudioEnv(renderer, theme);
  }
}

/**
 * Procedural PMREM studio softbox fallback.
 */
export function createStudioEnv(renderer, theme) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x030308);

  const addPanel = (w, h, colorHex, intensity, pos, lookAt) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
    return mesh;
  };

  addPanel(1.8, 12.2, 0xfff8f0, 6.0, [1.5, 7.6, 2.2], [0, 0, 0]);
  addPanel(1.0, 9.8, 0xe8f2ff, 4.0, [-2.8, 6.8, 1.6], [0, 0, 0]);
  addPanel(2.0, 9.4, theme.rimCool, 3.8, [-6.8, 1.6, -2.4], [0, 0, 0]);
  addPanel(1.8, 9.0, theme.rimWarm, 4.2, [6.6, 2.0, -2.6], [0, 0, 0]);
  addPanel(9.0, 0.9, 0xb8a2d4, 1.4, [0, -5.6, 2.4], [0, 0, 0]);
  addPanel(9.0, 12.0, 0x000000, 1.0, [-8.0, 0.0, 2.5], [0, 0, 0]);
  addPanel(9.0, 12.0, 0x000000, 1.0, [8.0, 0.0, 2.5], [0, 0, 0]);

  const rt = pmrem.fromScene(envScene, 0.032);
  pmrem.dispose();
  envScene.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) obj.material.dispose();
  });
  return rt;
}

/**
 * Converts a grayscale height canvas into a true tangent-space RGB NormalMap CanvasTexture via Sobel derivatives.
 */
function heightCanvasToNormalTexture(heightCanvas, strength = 2.2, repeat = true) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x, y) => {
    const cx = repeat ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const cy = repeat ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
    return src[(cy * w + cx) * 4] / 255.0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * 1024x1024 Authentic Watchmaker Brushed Metal PBR Maps (tangent normalMap + satinRough + polishRough).
 * Eliminates sterile plastic CGI reflections with micro-lathe streaks & subtle artisan hand-polish variation.
 */
export function createMetalPBRMaps(size = 1024) {
  const hCanvas = document.createElement('canvas');
  const sCanvas = document.createElement('canvas');
  const pCanvas = document.createElement('canvas');
  hCanvas.width = hCanvas.height = size;
  sCanvas.width = sCanvas.height = size;
  pCanvas.width = pCanvas.height = size;

  const hCtx = hCanvas.getContext('2d');
  const sCtx = sCanvas.getContext('2d');
  const pCtx = pCanvas.getContext('2d');

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  sCtx.fillStyle = '#525252'; // ~0.32 satin rose-gold roughness base
  sCtx.fillRect(0, 0, size, size);
  pCtx.fillStyle = '#282828'; // ~0.16 mirror-lapped gold roughness base
  pCtx.fillRect(0, 0, size, size);

  let seed = 20261228;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Fine directional watchmaker lathe brush grain along U
  for (let i = 0; i < 1400; i++) {
    const y = rand() * size;
    const hVal = Math.floor(102 + rand() * 52);
    const sVal = Math.floor(54 + rand() * 54);
    const pVal = Math.floor(24 + rand() * 28);
    const lw = 0.6 + rand() * 1.3;

    hCtx.strokeStyle = `rgba(${hVal},${hVal},${hVal},0.34)`;
    hCtx.lineWidth = lw;
    hCtx.beginPath();
    hCtx.moveTo(0, y);
    hCtx.lineTo(size, y + (rand() - 0.5) * 3.0);
    hCtx.stroke();

    sCtx.strokeStyle = `rgba(${sVal},${sVal},${sVal},0.28)`;
    sCtx.lineWidth = lw;
    sCtx.beginPath();
    sCtx.moveTo(0, y);
    sCtx.lineTo(size, y);
    sCtx.stroke();

    pCtx.strokeStyle = `rgba(${pVal},${pVal},${pVal},0.22)`;
    pCtx.lineWidth = lw * 0.8;
    pCtx.beginPath();
    pCtx.moveTo(0, y);
    pCtx.lineTo(size, y);
    pCtx.stroke();
  }

  // Subtle organic hand-polish patina mottling & ultra-fine hairlines (breaks uniform CGI sheen)
  for (let i = 0; i < 90; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 28 + rand() * 90;
    const g = sCtx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    const bright = i % 2 === 0;
    g.addColorStop(0, bright ? 'rgba(115,115,115,0.14)' : 'rgba(32,32,32,0.14)');
    g.addColorStop(1, 'rgba(80,80,80,0)');
    sCtx.fillStyle = g;
    sCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);

    const gp = pCtx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    gp.addColorStop(0, bright ? 'rgba(64,64,64,0.14)' : 'rgba(18,18,18,0.14)');
    gp.addColorStop(1, 'rgba(40,40,40,0)');
    pCtx.fillStyle = gp;
    pCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }

  const normalMap = heightCanvasToNormalTexture(hCanvas, 1.8, true);
  const satinRough = new THREE.CanvasTexture(sCanvas);
  const polishRough = new THREE.CanvasTexture(pCanvas);
  satinRough.wrapS = satinRough.wrapT = THREE.RepeatWrapping;
  polishRough.wrapS = polishRough.wrapT = THREE.RepeatWrapping;
  satinRough.anisotropy = polishRough.anisotropy = 8;

  return { normalMap, satinRough, polishRough };
}

/**
 * 512x512 Steinway Piano-Lacquer Dark Obsidian Marble maps for the 60-fluted plinth foot.
 */
export function createObsidianMarbleMaps(size = 512) {
  const cCol = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  const cHeight = document.createElement('canvas');
  cCol.width = cCol.height = size;
  cRough.width = cRough.height = size;
  cHeight.width = cHeight.height = size;
  const gCol = cCol.getContext('2d');
  const gRough = cRough.getContext('2d');
  const gHeight = cHeight.getContext('2d');

  gCol.fillStyle = '#0d0a13';
  gCol.fillRect(0, 0, size, size);
  gRough.fillStyle = '#242424';
  gRough.fillRect(0, 0, size, size);
  gHeight.fillStyle = '#808080';
  gHeight.fillRect(0, 0, size, size);

  let seed = 99412;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle smoky obsidian bronze-indigo mineral veining
  for (let v = 0; v < 26; v++) {
    let x = rand() * size;
    let y = rand() * size;
    const warm = v % 3 === 0;
    gCol.strokeStyle = warm ? 'rgba(96, 68, 46, 0.14)' : 'rgba(56, 64, 108, 0.14)';
    gCol.lineWidth = 1.2 + rand() * 3.0;
    gRough.strokeStyle = 'rgba(58, 58, 58, 0.22)';
    gRough.lineWidth = 2.0;
    gHeight.strokeStyle = 'rgba(148, 148, 148, 0.18)';
    gHeight.lineWidth = 1.6;

    gCol.beginPath();
    gRough.beginPath();
    gHeight.beginPath();
    gCol.moveTo(x, y);
    gRough.moveTo(x, y);
    gHeight.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      x += (rand() - 0.35) * 44;
      y += (rand() - 0.45) * 32;
      gCol.lineTo(x, y);
      gRough.lineTo(x, y);
      gHeight.lineTo(x, y);
    }
    gCol.stroke();
    gRough.stroke();
    gHeight.stroke();
  }

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  const normalMap = heightCanvasToNormalTexture(cHeight, 1.2, true);

  return { map, roughnessMap, normalMap };
}

/**
 * 2048x256 engraved cylindrical plinth collar maps (classical Roman serif engraving).
 */
export function createEngravedCollarTextures(text, theme, w = 2048, h = 256) {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')];
  };
  const [cCol, gCol] = mk();
  const [cRough, gRough] = mk();
  const [cBump, gBump] = mk();

  gCol.fillStyle = theme.metalBrassHex || '#e5b882';
  gCol.fillRect(0, 0, w, h);
  gRough.fillStyle = '#484848';
  gRough.fillRect(0, 0, w, h);
  gBump.fillStyle = '#cccccc';
  gBump.fillRect(0, 0, w, h);

  for (let i = 0; i < 340; i++) {
    const y = (i / 340) * h;
    const bright = i % 2 === 0;
    const alpha = 0.03 + ((i * 59) % 100) * 0.0005;
    gCol.fillStyle = bright ? `rgba(255,244,224,${alpha})` : `rgba(48,30,14,${alpha})`;
    gCol.fillRect(0, y, w, 1.1);
    const rv = bright ? 64 : 96;
    gRough.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
    gRough.fillRect(0, y, w, 1.1);
    const bv = bright ? 218 : 186;
    gBump.fillStyle = `rgba(${bv},${bv},${bv},0.16)`;
    gBump.fillRect(0, y, w, 1.1);
  }

  const carve = (fn) => {
    fn(gCol, '#26170a');
    fn(gRough, '#dcdcdc');
    fn(gBump, '#202020');
  };

  carve((ctx, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, 18, w, 4);
    ctx.fillRect(0, 29, w, 2);
    ctx.fillRect(0, h - 31, w, 2);
    ctx.fillRect(0, h - 22, w, 4);
  });

  carve((ctx, col) => {
    ctx.fillStyle = col;
    for (let i = 0; i < 240; i++) {
      const x = (i / 240) * w;
      const major = i % 20 === 0;
      const tickH = major ? 24 : 11;
      const tickW = major ? 2.4 : 1.1;
      ctx.fillRect(x - tickW * 0.5, 31, tickW, tickH);
      ctx.fillRect(x - tickW * 0.5, h - 31 - tickH, tickW, tickH);
    }
  });

  const cleanText = (text || 'ETERNAL ROSE  ·  FOR KAY  ·  FOREVER YOURS').trim();
  const displayStr = `✦   ${cleanText}   ✦`;
  carve((ctx, col) => {
    ctx.fillStyle = col;
    ctx.font = '600 42px "Palatino Linotype", "Book Antiqua", "Georgia", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayStr, w * 0.25, h * 0.52);
    ctx.fillText(displayStr, w * 0.75, h * 0.52);
  });

  const makeTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 8;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: makeTex(cCol, true),
    roughnessMap: makeTex(cRough, false),
    normalMap: heightCanvasToNormalTexture(cBump, 2.0, true),
  };
}

/**
 * 2048x128 gilded astronomical astrolabe degree markings for BOTH orbital rings.
 */
export function createCelestialRingTextures(theme, w = 2048, h = 128) {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')];
  };
  const [cCol, gCol] = mk();
  const [cRough, gRough] = mk();
  const [cBump, gBump] = mk();

  gCol.fillStyle = theme.metalBrassHex || '#e5b882';
  gCol.fillRect(0, 0, w, h);
  gRough.fillStyle = '#383838';
  gRough.fillRect(0, 0, w, h);
  gBump.fillStyle = '#cccccc';
  gBump.fillRect(0, 0, w, h);

  const carve = (fn) => {
    fn(gCol, '#28180a');
    fn(gRough, '#d4d4d4');
    fn(gBump, '#242424');
  };

  const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  carve((ctx, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, 10, w, 3);
    ctx.fillRect(0, h - 13, w, 3);
    ctx.font = '600 28px "Palatino Linotype", "Georgia", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let deg = 0; deg < 360; deg += 2) {
      const x = (deg / 360) * w;
      const is30 = deg % 30 === 0;
      const is10 = deg % 10 === 0;
      const th = is30 ? 28 : is10 ? 18 : 10;
      const tw = is30 ? 2.8 : is10 ? 1.8 : 1.1;
      ctx.fillRect(x - tw * 0.5, 13, tw, th);
      ctx.fillRect(x - tw * 0.5, h - 13 - th, tw, th);
      if (is30) {
        const idx = (deg / 30) % 12;
        ctx.fillText(romans[idx], x, h * 0.52);
      } else if (deg % 15 === 0) {
        ctx.fillText('✦', x, h * 0.52);
      }
    }
  });

  const makeTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 8;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: makeTex(cCol, true),
    roughnessMap: makeTex(cRough, false),
    normalMap: heightCanvasToNormalTexture(cBump, 2.0, true),
  };
}

/**
 * Whisper-delicate Viennese etched star-garland filigree band around lower crystal dome hem.
 */
export function createDomeEtchingTexture(w = 1024, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(248, 224, 186, 0.72)';
  ctx.fillStyle = 'rgba(255, 236, 206, 0.85)';

  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.82);
  ctx.lineTo(w, h * 0.82);
  ctx.moveTo(0, h * 0.88);
  ctx.lineTo(w, h * 0.88);
  ctx.stroke();

  const arches = 16;
  const span = w / arches;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < arches; i++) {
    const x0 = i * span;
    const xm = x0 + span * 0.5;
    const x1 = x0 + span;
    ctx.beginPath();
    ctx.moveTo(x0, h * 0.82);
    ctx.quadraticCurveTo(xm, h * 0.34, x1, h * 0.82);
    ctx.stroke();

    ctx.font = '18px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', xm, h * 0.48);

    ctx.beginPath();
    ctx.arc(x0, h * 0.74, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 1024x1024 Organic Rose Petal Velvet Tangent NormalMap & High-Matte RoughnessMap.
 */
export function createPetalVelvetMaps(size = 1024) {
  const hCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  hCanvas.width = hCanvas.height = size;
  rCanvas.width = rCanvas.height = size;
  const hCtx = hCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  // Soft velvet matte gradient: plush 0.90 matte body -> subtly silkier 0.72 curled margin
  const rGrad = rCtx.createLinearGradient(0, size, 0, 0);
  rGrad.addColorStop(0.0, '#e8e8e8'); // ~0.91 deep matte base
  rGrad.addColorStop(0.65, '#dcdcdc'); // ~0.86 velvet body
  rGrad.addColorStop(1.0, '#bdbdbd'); // ~0.74 silky curled lip
  rCtx.fillStyle = rGrad;
  rCtx.fillRect(0, 0, size, size);

  let seed = 88421;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Delicate organic branching capillary rose veins
  for (let i = 0; i < 84; i++) {
    const spread = ((i / 83) - 0.5) * 1.72;
    const x0 = size * 0.5 + spread * size * 0.08;
    const x1 = size * 0.5 + spread * size * 0.42;
    const x2 = size * 0.5 + spread * size * 0.66;

    hCtx.strokeStyle = 'rgba(164,164,164,0.22)';
    hCtx.lineWidth = 1.5 + rand() * 1.4;
    hCtx.beginPath();
    hCtx.moveTo(x0, size);
    hCtx.quadraticCurveTo(x1, size * 0.52, x2, size * 0.03);
    hCtx.stroke();

    if (i % 2 === 0) {
      hCtx.strokeStyle = 'rgba(150,150,150,0.16)';
      hCtx.lineWidth = 1.0;
      hCtx.beginPath();
      hCtx.moveTo((x0 + x1) * 0.5, size * 0.56);
      hCtx.lineTo(x2 + (spread >= 0 ? 24 : -24), size * 0.14);
      hCtx.stroke();
    }
  }

  // Fine microscopic velvet epidermal papillae cellular nap (creates soft real-petal light diffusion)
  for (let i = 0; i < 14000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(110 + rand() * 36);
    hCtx.fillStyle = `rgba(${v},${v},${v},0.28)`;
    hCtx.fillRect(x, y, 2, 2);
  }

  const normalMap = heightCanvasToNormalTexture(hCanvas, 1.55, false);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = 8;
  return { normalMap, roughnessMap };
}

/**
 * 512x512 Botanical rose leaf albedo & tangent normalMap.
 */
export function createLeafBotanicalMaps(size = 512) {
  const cCol = document.createElement('canvas');
  const cHeight = document.createElement('canvas');
  cCol.width = cCol.height = size;
  cHeight.width = cHeight.height = size;
  const gCol = cCol.getContext('2d');
  const gHeight = cHeight.getContext('2d');

  const grad = gCol.createLinearGradient(0, size, 0, 0);
  grad.addColorStop(0.0, '#122c1b');
  grad.addColorStop(0.65, '#194028');
  grad.addColorStop(0.92, '#233f28');
  grad.addColorStop(1.0, '#441f28');
  gCol.fillStyle = grad;
  gCol.fillRect(0, 0, size, size);

  gHeight.fillStyle = '#787878';
  gHeight.fillRect(0, 0, size, size);

  gCol.strokeStyle = 'rgba(66, 110, 70, 0.52)';
  gCol.lineWidth = 4;
  gCol.beginPath();
  gCol.moveTo(size * 0.5, size);
  gCol.lineTo(size * 0.5, size * 0.04);
  gCol.stroke();

  gHeight.strokeStyle = '#d8d8d8';
  gHeight.lineWidth = 5;
  gHeight.beginPath();
  gHeight.moveTo(size * 0.5, size);
  gHeight.lineTo(size * 0.5, size * 0.04);
  gHeight.stroke();

  for (let i = 1; i <= 9; i++) {
    const y0 = size * (1 - i * 0.095);
    const y1 = Math.max(12, y0 - size * 0.14);
    for (const side of [-1, 1]) {
      gCol.strokeStyle = 'rgba(60, 102, 66, 0.34)';
      gCol.lineWidth = 2;
      gCol.beginPath();
      gCol.moveTo(size * 0.5, y0);
      gCol.quadraticCurveTo(size * (0.5 + side * 0.24), y0 - 18, size * (0.5 + side * 0.46), y1);
      gCol.stroke();

      gHeight.strokeStyle = 'rgba(186,186,186,0.55)';
      gHeight.lineWidth = 2.4;
      gHeight.beginPath();
      gHeight.moveTo(size * 0.5, y0);
      gHeight.quadraticCurveTo(size * (0.5 + side * 0.24), y0 - 18, size * (0.5 + side * 0.46), y1);
      gHeight.stroke();
    }
  }

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = heightCanvasToNormalTexture(cHeight, 1.8, false);
  return { map, normalMap };
}

/**
 * Smooth pinpoint radial glow sprite (used for firework bloom core flash & key beacon).
 */
export function createRadialGlowTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.12, 'rgba(255,250,240,0.92)');
  grad.addColorStop(0.32, 'rgba(255,232,204,0.36)');
  grad.addColorStop(0.65, 'rgba(255,210,180,0.07)');
  grad.addColorStop(1.0, 'rgba(255,210,180,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Luxurious Cartier-style deep wine-obsidian radial velvet bed texture.
 */
export function createVelvetBedTexture(theme, size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const half = size * 0.5;
  const isBlue = theme.id === 'midnight-sapphire';
  const g = ctx.createRadialGradient(half, half, 6, half, half, half);
  if (isBlue) {
    g.addColorStop(0.0, '#132042');
    g.addColorStop(0.45, '#0b1228');
    g.addColorStop(0.85, '#060a18');
    g.addColorStop(1.0, '#04060e');
  } else {
    g.addColorStop(0.0, '#320918');
    g.addColorStop(0.42, '#1a060f');
    g.addColorStop(0.82, '#0e0308');
    g.addColorStop(1.0, '#070205');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  let seed = 77123;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = 0.02 + rand() * 0.04;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,210,220,${a})` : `rgba(0,0,0,${a * 1.4})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Boundless equirectangular deep-space nebula backdrop seamlessly blending into theme.bgHex.
 */
export function createNebulaBackdropTexture(theme, w = 1024, h = 512) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = theme.bgHex;
  ctx.fillRect(0, 0, w, h);

  const drawCloud = (cx, cy, rx, ry, color) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, color);
    g.addColorStop(0.55, color.replace(/[\d.]+\)$/, '0.08)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawCloud(w * 0.28, h * 0.44, 240, 120, theme.nebulaPrimary);
  drawCloud(w * 0.72, h * 0.40, 260, 130, theme.nebulaSecondary);
  drawCloud(w * 0.50, h * 0.52, 220, 100, theme.nebulaWarm);
  drawCloud(w * 0.14, h * 0.58, 180, 90, theme.nebulaSecondary);
  drawCloud(w * 0.86, h * 0.54, 190, 95, theme.nebulaPrimary);

  const topFade = ctx.createLinearGradient(0, 0, 0, h * 0.18);
  topFade.addColorStop(0, theme.bgHex);
  topFade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topFade;
  ctx.fillRect(0, 0, w, h * 0.18);

  const botFade = ctx.createLinearGradient(0, h * 0.82, 0, h);
  botFade.addColorStop(0, 'rgba(0,0,0,0)');
  botFade.addColorStop(1, theme.bgHex);
  ctx.fillStyle = botFade;
  ctx.fillRect(0, h * 0.82, w, h * 0.18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

/**
 * Subtle feathered dark contact shadow disc beneath plinth.
 */
export function createContactShadowTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(0,0,0,0.74)');
  g.addColorStop(0.42, 'rgba(4,2,8,0.48)');
  g.addColorStop(0.75, 'rgba(6,4,12,0.14)');
  g.addColorStop(1.0, 'rgba(7,6,13,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
