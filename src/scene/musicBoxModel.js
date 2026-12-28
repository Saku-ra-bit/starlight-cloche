import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toCreasedNormals, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createEngravedCollarTextures,
  createCelestialRingTextures,
  createDomeEtchingTexture,
  createLeafBotanicalMaps,
  createContactShadowTexture,
  createVelvetBedTexture,
  createObsidianMarbleMaps,
} from './studioEnv.js';
import musicBoxGlbUrl from '../assets/music_box_cad.glb';

function decodeBase64DataUrl(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function loadCadGlb(url) {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    if (typeof url === 'string' && url.startsWith('data:')) {
      try {
        loader.parse(decodeBase64DataUrl(url), '', (gltf) => resolve(gltf), reject);
      } catch (err) {
        reject(err);
      }
    } else {
      loader.load(url, (gltf) => resolve(gltf), undefined, reject);
    }
  });
}

function ensureCylindricalUVs(geo) {
  if (geo.attributes.uv) return;
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = norm ? Math.abs(norm.getY(i)) : 0;
    if (ny >= 0.72) {
      uvs[i * 2] = x * 0.68 + 0.5;
      uvs[i * 2 + 1] = z * 0.68 + 0.5;
    } else {
      uvs[i * 2] = (Math.atan2(z, x) / (Math.PI * 2) + 0.5) * 2.0;
      uvs[i * 2 + 1] = y * 2.4;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

export function buildBandRing(innerR, outerR, height, bevel = 0.014, segments = 112) {
  const hh = height * 0.5;
  const b = Math.min(bevel, (outerR - innerR) * 0.35, hh * 0.45);
  const pts = [
    new THREE.Vector2(innerR + b, -hh),
    new THREE.Vector2(outerR - b, -hh),
    new THREE.Vector2(outerR, -hh + b),
    new THREE.Vector2(outerR, hh - b),
    new THREE.Vector2(outerR - b, hh),
    new THREE.Vector2(innerR + b, hh),
    new THREE.Vector2(innerR, hh - b),
    new THREE.Vector2(innerR, -hh + b),
    new THREE.Vector2(innerR + b, -hh),
  ];
  const raw = new THREE.LatheGeometry(pts, segments);
  const creased = toCreasedNormals(raw, Math.PI / 5);
  raw.dispose();
  return creased;
}

function createGearGeometry(teeth, outerR, rootR, thickness, holeR) {
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.32;
    const a3 = a0 + step * 0.56;
    const a4 = a0 + step * 0.70;
    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);
    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
  shape.holes.push(centerHole);

  const rimInner = rootR * 0.78;
  const hubOuter = holeR * 1.9;
  if (rimInner - hubOuter > 0.04) {
    const spokeCount = 5;
    const spokeStep = (Math.PI * 2) / spokeCount;
    const cutR = (rimInner - hubOuter) * 0.42;
    const midR = (rimInner + hubOuter) * 0.5;
    for (let s = 0; s < spokeCount; s++) {
      const sa = s * spokeStep;
      const hole = new THREE.Path();
      hole.absarc(Math.cos(sa) * midR, Math.sin(sa) * midR, cutR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.011, thickness * 0.24),
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * PHOTOREALISTIC BOTANICAL ROSE PETAL GEOMETRY (22x26 subdivision):
 * - Broad, lush, softly rounded heart/fan silhouette (ZERO spiky lotus corners!)
 * - Deep embracing cylindrical horizontal wrap (1.20..2.05 rad) so neighboring petals overlap smoothly
 * - Plush living belly + silky backward-rolled upper scroll lip
 * - Rich deep velvet blood-crimson/garnet gradient (never washed-out pink plastic!)
 */
export function createRosePetalGeometry(
  width,
  height,
  wrapAngle,
  bellyDepth,
  scrollCurl,
  theme,
  seedOffset = 0,
  segU = 22,
  segV = 26,
) {
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];

  const cInner = new THREE.Color(theme.petalInner);
  const cMid = new THREE.Color(theme.petalMid);
  const cTip = new THREE.Color(theme.petalTip);
  const tmpColor = new THREE.Color();

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    // Swells broadly from narrow petiole base to lush full rose petal width
    const wBase = 0.22 + 0.78 * Math.pow(Math.sin(Math.min(1, v * 0.86 + 0.10) * Math.PI * 0.68), 0.68);
    // Softly round off the very top shoulders so the rim is velvety and circular, NEVER pointy
    const topSoft = v > 0.86 ? 1.0 - Math.pow((v - 0.86) / 0.14, 2.0) * 0.18 : 1.0;

    for (let iu = 0; iu <= segU; iu++) {
      const uNorm = iu / segU;
      const u = uNorm * 2 - 1; // [-1, 1]

      // Smooth elliptical crown top silhouette (with whisper-soft natural rose heart dimple at center)
      const crownEllipse = Math.sqrt(Math.max(0.02, 1.0 - 0.74 * u * u));
      const softNotch = 0.018 * Math.exp(-u * u * 22.0) * Math.pow(v, 3.0);
      const pyBase = v * height * (0.80 + 0.20 * crownEllipse - softNotch);

      // Deep embracing cylindrical horizontal wrap around the flower heart
      const arcW = width * wBase * topSoft;
      const halfWrap = wrapAngle * 0.5 * (0.42 + 0.58 * Math.pow(v, 0.72));
      const rArc = arcW / Math.max(0.28, halfWrap * 2.0);
      const theta = u * halfWrap;
      const px = rArc * Math.sin(theta);
      const zWrap = rArc * (Math.cos(theta) - 1.0); // curves smoothly INWARD at side edges

      // Living plush petal belly outward
      const belly = bellyDepth * Math.sin(v * Math.PI * 0.86) * (0.55 + 0.45 * Math.cos(u * Math.PI * 0.5));

      // Silky backward-rolled scroll lip on upper 34% (stronger curl along upper shoulders)
      const tRoll = Math.max(0, (v - 0.64) / 0.36);
      const shoulder = 0.68 + 0.32 * u * u;
      const zRoll = scrollCurl * Math.pow(tRoll, 1.85) * shoulder;
      const yRollDrop = -scrollCurl * 0.46 * Math.pow(tRoll, 2.45) * shoulder;

      // Subtle organic natural rim undulation
      const wave = 0.014 * width * Math.sin(u * Math.PI * 1.65 + seedOffset) * Math.pow(v, 1.85);

      positions.push(px, pyBase + yRollDrop, zWrap + belly + zRoll + wave);
      uvs.push(uNorm, 1.0 - v);

      // Deep velvety blood-crimson color gradation (deep dark crevices -> lush crimson -> warm ruby edge)
      if (v < 0.38) {
        tmpColor.lerpColors(cInner, cMid, v / 0.38);
      } else {
        tmpColor.lerpColors(cMid, cTip, (v - 0.38) / 0.62);
      }
      // Subtle ambient occlusion darkening in lower crevices & edges
      const ao = 0.62 + 0.38 * Math.pow(v, 0.85) - 0.06 * u * u * (1.0 - v);
      colors.push(
        Math.min(1, tmpColor.r * ao),
        Math.min(1, tmpColor.g * ao),
        Math.min(1, tmpColor.b * ao),
      );
    }
  }

  const row = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createRoseLeafGeometry(length = 0.46, width = 0.22) {
  const segU = 10;
  const segV = 16;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const baseProfile = Math.sin(v * Math.PI) * Math.pow(1 - v * 0.26, 0.42);
    const serration = 1 + 0.085 * Math.sin(v * Math.PI * 14) * Math.sin(v * Math.PI);

    for (let iu = 0; iu <= segU; iu++) {
      const uNorm = iu / segU;
      const u = uNorm * 2 - 1;
      const x = u * (width * 0.5) * baseProfile * serration;
      const y = v * length;
      const arch = -0.15 * length * Math.pow(v, 1.85);
      const midribFold = Math.abs(u) * 0.036 * baseProfile;
      const z = arch + midribFold;
      positions.push(x, y, z);
      uvs.push(uNorm, 1.0 - v);
    }
  }

  const row = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createMemoryPlaqueTextures(mem, index) {
  const w = 768;
  const h = 960;

  const fCanvas = document.createElement('canvas');
  fCanvas.width = w;
  fCanvas.height = h;
  const fCtx = fCanvas.getContext('2d');

  const wrapEnglish = (ctx, text, maxW, maxLines) => {
    const words = (text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const word of words) {
      const test = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = word;
        if (lines.length >= maxLines) break;
      } else {
        cur = test;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    return lines;
  };

  const drawFront = (img) => {
    const bg = fCtx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#161124');
    bg.addColorStop(0.55, '#100c1a');
    bg.addColorStop(1, '#1d1223');
    fCtx.fillStyle = bg;
    fCtx.fillRect(0, 0, w, h);

    const glow = fCtx.createRadialGradient(w * 0.5, h * 0.34, 16, w * 0.5, h * 0.34, 340);
    glow.addColorStop(0, 'rgba(229, 184, 132, 0.24)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    fCtx.fillStyle = glow;
    fCtx.fillRect(0, 0, w, h);

    fCtx.strokeStyle = 'rgba(229, 184, 132, 0.78)';
    fCtx.lineWidth = 3.5;
    fCtx.strokeRect(30, 30, w - 60, h - 60);
    fCtx.strokeStyle = 'rgba(229, 184, 132, 0.30)';
    fCtx.lineWidth = 1.8;
    fCtx.strokeRect(48, 48, w - 96, h - 96);

    fCtx.fillStyle = '#ecc896';
    fCtx.font = '26px "Palatino Linotype", Georgia, serif';
    fCtx.textAlign = 'center';
    fCtx.textBaseline = 'middle';
    [[64, 64], [w - 64, 64], [64, h - 64], [w - 64, h - 64]].forEach(([x, y]) => {
      fCtx.fillText('✦', x, y);
    });

    fCtx.fillStyle = 'rgba(236, 200, 150, 0.90)';
    fCtx.font = '600 26px "Palatino Linotype", Georgia, serif';
    fCtx.fillText((mem.date || `CHAPTER 0${index + 1}`).toUpperCase(), w * 0.5, 118);

    if (img) {
      const px = 88;
      const py = 166;
      const pw = w - 176;
      const ph = 420;
      fCtx.save();
      fCtx.beginPath();
      fCtx.rect(px, py, pw, ph);
      fCtx.clip();
      const scale = Math.max(pw / img.width, ph / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      fCtx.drawImage(img, px + (pw - dw) * 0.5, py + (ph - dh) * 0.5, dw, dh);
      fCtx.restore();
      fCtx.strokeStyle = 'rgba(236, 200, 150, 0.85)';
      fCtx.lineWidth = 3;
      fCtx.strokeRect(px, py, pw, ph);
    } else {
      const cx = w * 0.5;
      const cy = 358;
      fCtx.strokeStyle = 'rgba(236, 200, 150, 0.34)';
      fCtx.lineWidth = 2;
      fCtx.beginPath();
      fCtx.arc(cx, cy, 134, 0, Math.PI * 2);
      fCtx.stroke();
      fCtx.beginPath();
      fCtx.arc(cx, cy, 94, 0, Math.PI * 2);
      fCtx.stroke();

      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        fCtx.beginPath();
        fCtx.moveTo(cx + Math.cos(a) * 124, cy + Math.sin(a) * 124);
        fCtx.lineTo(cx + Math.cos(a) * 134, cy + Math.sin(a) * 134);
        fCtx.stroke();
      }

      const pts = [
        [cx - 72, cy - 28],
        [cx - 18, cy - 64],
        [cx + 48, cy - 20],
        [cx + 18, cy + 48],
        [cx - 52, cy + 38],
      ];
      fCtx.strokeStyle = 'rgba(236, 200, 150, 0.68)';
      fCtx.lineWidth = 2.2;
      fCtx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? fCtx.moveTo(x, y) : fCtx.lineTo(x, y)));
      fCtx.closePath();
      fCtx.stroke();

      pts.forEach(([x, y], i) => {
        fCtx.fillStyle = i === 1 ? '#ff8fa8' : '#ffe8c4';
        fCtx.beginPath();
        fCtx.arc(x, y, i === 1 ? 8.5 : 5.5, 0, Math.PI * 2);
        fCtx.fill();
      });

      fCtx.fillStyle = 'rgba(248, 228, 202, 0.94)';
      fCtx.font = 'italic 48px "Palatino Linotype", Georgia, serif';
      fCtx.fillText(`0${index + 1}`, cx, cy + 6);
    }

    fCtx.fillStyle = '#fff6ec';
    fCtx.font = 'italic 54px "Palatino Linotype", "Book Antiqua", Georgia, serif';
    fCtx.fillText(mem.title || 'Starlight Memory', w * 0.5, img ? 658 : 596);

    fCtx.strokeStyle = 'rgba(229, 184, 132, 0.48)';
    fCtx.lineWidth = 2;
    fCtx.beginPath();
    fCtx.moveTo(w * 0.34, img ? 702 : 644);
    fCtx.lineTo(w * 0.66, img ? 702 : 644);
    fCtx.stroke();

    fCtx.fillStyle = 'rgba(242, 230, 222, 0.86)';
    fCtx.font = '27px "Avenir Next", "Segoe UI", sans-serif';
    const lines = wrapEnglish(fCtx, mem.caption || '', w - 160, 3);
    const startY = img ? 752 : 706;
    lines.forEach((ln, i) => fCtx.fillText(ln, w * 0.5, startY + i * 40));

    const sheen = fCtx.createLinearGradient(0, 0, w * 0.7, h * 0.45);
    sheen.addColorStop(0.0, 'rgba(255,255,255,0.06)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    fCtx.fillStyle = sheen;
    fCtx.fillRect(30, 30, w - 60, h - 60);

    fCtx.fillStyle = 'rgba(236, 200, 150, 0.76)';
    fCtx.font = '600 22px "Palatino Linotype", Georgia, serif';
    fCtx.fillText('✦  TAP TO READ MEMORY  ✦', w * 0.5, h - 78);
  };

  drawFront(null);
  const frontTex = new THREE.CanvasTexture(fCanvas);
  frontTex.colorSpace = THREE.SRGBColorSpace;
  frontTex.anisotropy = 8;

  if (mem.imageUrl) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      drawFront(img);
      frontTex.needsUpdate = true;
    };
    img.src = mem.imageUrl;
  }

  const bCanvas = document.createElement('canvas');
  bCanvas.width = 384;
  bCanvas.height = 480;
  const bCtx = bCanvas.getContext('2d');
  bCtx.fillStyle = '#120e1c';
  bCtx.fillRect(0, 0, 384, 480);
  bCtx.strokeStyle = 'rgba(229, 184, 132, 0.62)';
  bCtx.lineWidth = 2.5;
  bCtx.strokeRect(20, 20, 344, 440);
  bCtx.strokeStyle = 'rgba(229, 184, 132, 0.25)';
  bCtx.lineWidth = 1.5;
  bCtx.strokeRect(32, 32, 320, 416);
  bCtx.beginPath();
  bCtx.arc(192, 240, 86, 0, Math.PI * 2);
  bCtx.stroke();
  bCtx.beginPath();
  bCtx.arc(192, 240, 62, 0, Math.PI * 2);
  bCtx.stroke();
  bCtx.fillStyle = 'rgba(236, 200, 150, 0.80)';
  bCtx.font = '44px Georgia, serif';
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillText('✦', 192, 240);
  const backTex = new THREE.CanvasTexture(bCanvas);
  backTex.colorSpace = THREE.SRGBColorSpace;

  return { frontTex, backTex };
}

/**
 * Builds the ultra-fine Physical-Conductor 18K Gold CAD + Velvet Subsurface-Scattering 56-Petal Rose Music Box.
 */
export async function createMusicBoxAssembly(config, theme, textures) {
  const root = new THREE.Group();
  const interactables = [];

  // =========================================================================
  // TRUE PHYSICAL CONDUCTOR METALS (metalness: 1.0 + anisotropy + tangent normalMap + HDRI!)
  // =========================================================================
  const metalMaps = textures.metal;
  const marbleMaps = createObsidianMarbleMaps(512);

  const brassMat = new THREE.MeshPhysicalMaterial({
    color: theme.metalBrass,
    metalness: 1.0,
    roughness: 0.30,
    roughnessMap: metalMaps.satinRough,
    normalMap: metalMaps.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    anisotropy: 0.72,
    anisotropyRotation: 0.0,
    envMapIntensity: 1.22,
    side: THREE.DoubleSide,
  });

  const polishedGoldMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(theme.metalBrass).lerp(new THREE.Color(0xffe6bd), 0.22),
    metalness: 1.0,
    roughness: 0.14,
    roughnessMap: metalMaps.polishRough,
    normalMap: metalMaps.normalMap,
    normalScale: new THREE.Vector2(0.12, 0.12),
    anisotropy: 0.35,
    clearcoat: 0.16,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.38,
    side: THREE.DoubleSide,
  });

  const darkBrassMat = new THREE.MeshPhysicalMaterial({
    color: theme.metalDark,
    metalness: 1.0,
    roughness: 0.36,
    roughnessMap: metalMaps.satinRough,
    normalMap: metalMaps.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    anisotropy: 0.55,
    envMapIntensity: 1.12,
    side: THREE.DoubleSide,
  });

  const bluedSteelMat = new THREE.MeshPhysicalMaterial({
    color: 0x264d94,
    metalness: 1.0,
    roughness: 0.14,
    roughnessMap: metalMaps.polishRough,
    normalMap: metalMaps.normalMap,
    normalScale: new THREE.Vector2(0.14, 0.14),
    anisotropy: 0.65,
    envMapIntensity: 1.45,
    side: THREE.DoubleSide,
  });

  const steelCombMat = new THREE.MeshPhysicalMaterial({
    color: 0xcad3e0,
    metalness: 1.0,
    roughness: 0.14,
    roughnessMap: metalMaps.polishRough,
    normalMap: metalMaps.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    anisotropy: 0.68,
    envMapIntensity: 1.42,
    side: THREE.DoubleSide,
  });

  const rubyJewelMat = new THREE.MeshPhysicalMaterial({
    color: 0xb80830,
    emissive: new THREE.Color(0x4a0314),
    emissiveIntensity: 0.72,
    roughness: 0.05,
    metalness: 0.04,
    clearcoat: 1.0,
    ior: 1.77,
    envMapIntensity: 1.8,
  });

  const lacquerMat = new THREE.MeshPhysicalMaterial({
    map: marbleMaps.map,
    roughnessMap: marbleMaps.roughnessMap,
    normalMap: marbleMaps.normalMap,
    normalScale: new THREE.Vector2(0.16, 0.16),
    metalness: 0.06,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.045,
    ior: 1.56,
    envMapIntensity: 1.18,
  });

  const velvetBedTex = createVelvetBedTexture(theme, 512);
  const velvetMat = new THREE.MeshPhysicalMaterial({
    map: velvetBedTex,
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.96,
    sheen: 0.34,
    sheenRoughness: 0.80,
    sheenColor: new THREE.Color(theme.petalInner),
  });

  const finialMat = new THREE.MeshPhysicalMaterial({
    color: 0xfffaf2,
    transparent: true,
    opacity: 0.86,
    roughness: 0.025,
    metalness: 0.14,
    clearcoat: 1.0,
    ior: 2.4,
    envMapIntensity: 3.2,
  });

  // =========================================================================
  // 1. REAL OPENCASCADE B-REP CAD HOUSING (UV-Mapped GLB)
  // =========================================================================
  const plinthGroup = new THREE.Group();
  root.add(plinthGroup);

  const domeGroup = new THREE.Group();
  root.add(domeGroup);

  const keyAnchor = new THREE.Group();
  const keyAzimuthRad = Math.PI / 6;
  const keyMountR = 68.5 * 0.02;
  keyAnchor.position.set(
    Math.cos(keyAzimuthRad) * keyMountR,
    -59.5 * 0.02,
    Math.sin(keyAzimuthRad) * keyMountR,
  );
  keyAnchor.rotation.y = -keyAzimuthRad;
  plinthGroup.add(keyAnchor);

  const keySpinGroup = new THREE.Group();
  keyAnchor.add(keySpinGroup);

  const gltf = await loadCadGlb(musicBoxGlbUrl);
  const cadNodes = {};
  gltf.scene.traverse((obj) => {
    if (obj.isMesh) {
      const nodeName = obj.name || (obj.parent && obj.parent.name) || '';
      cadNodes[nodeName] = obj;
    }
  });

  const attachCadNode = (name, targetGroup, material, extraFn) => {
    const mesh = cadNodes[name];
    if (!mesh) return null;
    mesh.removeFromParent();
    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    try {
      const merged = mergeVertices(mesh.geometry, 1e-4);
      const creased = toCreasedNormals(merged, Math.PI / 4.5);
      merged.dispose();
      mesh.geometry.dispose();
      mesh.geometry = creased;
    } catch (_) {
      mesh.geometry.computeVertexNormals();
    }
    ensureCylindricalUVs(mesh.geometry);
    mesh.material = material;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (extraFn) extraFn(mesh);
    targetGroup.add(mesh);
    return mesh;
  };

  attachCadNode('plinth_foot', plinthGroup, lacquerMat);
  attachCadNode('gallery_colonnade', plinthGroup, brassMat);
  attachCadNode('clockwork_bridge', plinthGroup, darkBrassMat);
  attachCadNode('bezel_crown', plinthGroup, polishedGoldMat);
  attachCadNode('stem_rosette', plinthGroup, polishedGoldMat);
  attachCadNode('music_comb', plinthGroup, steelCombMat);
  attachCadNode('hex_fasteners', plinthGroup, steelCombMat);
  attachCadNode('ruby_jewels', plinthGroup, rubyJewelMat);

  const cadKeyMesh = attachCadNode('winding_key', keySpinGroup, polishedGoldMat, (m) => {
    m.userData.interactable = 'windingKey';
  });
  if (cadKeyMesh) interactables.push(cadKeyMesh);

  const cadFinialMesh = attachCadNode('crown_finial', domeGroup, finialMat);

  // =========================================================================
  // 1B. ENGRAVED COLLAR, 7-GEAR HOROLOGY TRAIN, 72-PIN DRUM & BALANCE WHEEL
  // =========================================================================
  const engravedMaps = createEngravedCollarTextures(config.engravingText, theme);
  const engravedMat = new THREE.MeshPhysicalMaterial({
    map: engravedMaps.map,
    roughnessMap: engravedMaps.roughnessMap,
    normalMap: engravedMaps.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    metalness: 1.0,
    roughness: 0.28,
    anisotropy: 0.55,
    envMapIntensity: 1.25,
  });
  const collarMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.436, 1.436, 0.072, 112, 1, true),
    engravedMat,
  );
  collarMesh.position.y = -0.854;
  collarMesh.rotation.y = -Math.PI * 0.25;
  plinthGroup.add(collarMesh);

  const velvetBed = new THREE.Mesh(new THREE.CylinderGeometry(1.186, 1.186, 0.024, 80), velvetMat);
  velvetBed.position.y = -0.818;
  velvetBed.receiveShadow = true;
  plinthGroup.add(velvetBed);

  const galleryGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.29, 1.29, 0.43, 80, 1, true),
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f8ff,
      transparent: true,
      opacity: 0.08,
      roughness: 0.04,
      metalness: 0.04,
      clearcoat: 1.0,
      envMapIntensity: 2.0,
      depthWrite: false,
    }),
  );
  galleryGlass.position.y = -1.175;
  plinthGroup.add(galleryGlass);

  const gearMeshes = [];
  const gearSpecs = [
    { teeth: 20, outR: 0.30, rootR: 0.258, thick: 0.042, hole: 0.044, pos: [0.34, -1.27, 0.96], speed: 1.0, mat: polishedGoldMat },
    { teeth: 12, outR: 0.19, rootR: 0.155, thick: 0.040, hole: 0.034, pos: [0.74, -1.22, 0.74], speed: -1.66, mat: bluedSteelMat },
    { teeth: 14, outR: 0.22, rootR: 0.184, thick: 0.036, hole: 0.036, pos: [0.34, -1.14, 0.96], speed: -1.35, mat: brassMat },
    { teeth: 16, outR: 0.26, rootR: 0.220, thick: 0.042, hole: 0.040, pos: [-0.82, -1.23, 0.66], speed: 1.25, mat: brassMat },
    { teeth: 18, outR: 0.28, rootR: 0.238, thick: 0.042, hole: 0.042, pos: [-0.26, -1.25, -0.96], speed: -1.1, mat: polishedGoldMat },
    { teeth: 12, outR: 0.20, rootR: 0.165, thick: 0.040, hole: 0.035, pos: [0.48, -1.20, -0.88], speed: 1.65, mat: bluedSteelMat },
    { teeth: 15, outR: 0.24, rootR: 0.200, thick: 0.038, hole: 0.038, pos: [-0.88, -1.18, -0.58], speed: 1.3, mat: brassMat },
  ];

  gearSpecs.forEach((sp) => {
    const gMesh = new THREE.Mesh(
      createGearGeometry(sp.teeth, sp.outR, sp.rootR, sp.thick, sp.hole),
      sp.mat,
    );
    gMesh.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
    gMesh.rotation.x = Math.PI * 0.5;
    plinthGroup.add(gMesh);

    const arbor = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.44, 14), steelCombMat);
    arbor.position.set(sp.pos[0], -1.19, sp.pos[2]);
    plinthGroup.add(arbor);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.018, 16), rubyJewelMat);
    cap.position.set(sp.pos[0], sp.pos[1] + 0.028, sp.pos[2]);
    plinthGroup.add(cap);

    gearMeshes.push({ mesh: gMesh, speed: sp.speed });
  });

  // Oscillating Horological Balance Wheel + Helical Archimedes Hairspring
  const balanceGroup = new THREE.Group();
  balanceGroup.position.set(0.74, -1.07, 0.74);
  plinthGroup.add(balanceGroup);

  const balanceRim = new THREE.Mesh(buildBandRing(0.155, 0.185, 0.024, 0.005, 48), polishedGoldMat);
  balanceGroup.add(balanceRim);
  for (let b = 0; b < 3; b++) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.012, 0.018), polishedGoldMat);
    arm.rotation.y = (b / 3) * Math.PI;
    balanceGroup.add(arm);
  }
  for (let p = 0; p < 12; p++) {
    const pa = (p / 12) * Math.PI * 2;
    const poise = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.022, 8), steelCombMat);
    poise.position.set(Math.cos(pa) * 0.192, 0, Math.sin(pa) * 0.192);
    poise.rotation.z = Math.PI * 0.5;
    poise.rotation.y = -pa;
    balanceGroup.add(poise);
  }
  const springPts = [];
  for (let s = 0; s <= 72; s++) {
    const t = s / 72;
    const a = t * Math.PI * 8;
    const r = 0.025 + t * 0.105;
    springPts.push(new THREE.Vector3(Math.cos(a) * r, 0.022, Math.sin(a) * r));
  }
  const hairspring = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(springPts), 96, 0.0045, 6, false),
    bluedSteelMat,
  );
  balanceGroup.add(hairspring);

  // 72-Pin Spiral-Tracked Brass Music Cylinder
  const musicDrumGroup = new THREE.Group();
  musicDrumGroup.position.set(-0.26, -1.21, 0.96);
  musicDrumGroup.rotation.y = 0.28;
  plinthGroup.add(musicDrumGroup);

  const drumBody = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.48, 32), polishedGoldMat);
  drumBody.rotation.z = Math.PI * 0.5;
  musicDrumGroup.add(drumBody);

  const pinGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.024, 6);
  const pinCount = 72;
  const pinInst = new THREE.InstancedMesh(pinGeo, steelCombMat, pinCount);
  const pinDummy = new THREE.Object3D();
  for (let i = 0; i < pinCount; i++) {
    const angle = ((i * 137.5) % 360) * (Math.PI / 180);
    const xPos = -0.21 + (i / (pinCount - 1)) * 0.42;
    pinDummy.position.set(xPos, Math.sin(angle) * 0.114, Math.cos(angle) * 0.114);
    pinDummy.rotation.set(angle, 0, 0);
    pinDummy.updateMatrix();
    pinInst.setMatrixAt(i, pinDummy.matrix);
  }
  drumBody.add(pinInst);

  const galleryLight = new THREE.PointLight(theme.rimWarm, 1.15, 3.4, 1.75);
  galleryLight.position.set(0.22, -1.14, 1.12);
  plinthGroup.add(galleryLight);

  const keyBeaconMat = new THREE.MeshBasicMaterial({
    color: theme.rimWarm,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const keyBeacon = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.30, 48), keyBeaconMat);
  keyBeacon.position.set(0.46, 0, 0);
  keyBeacon.rotation.y = Math.PI * 0.5;
  keyAnchor.add(keyBeacon);

  const keyGlowSpriteMat = new THREE.SpriteMaterial({
    map: textures.glow,
    color: theme.rimWarm,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const keyGlowSprite = new THREE.Sprite(keyGlowSpriteMat);
  keyGlowSprite.position.set(0.46, 0, 0);
  keyGlowSprite.scale.set(0.98, 0.98, 1);
  keyAnchor.add(keyGlowSprite);

  const keyHitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.64, 12, 12),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  keyHitProxy.position.set(0.36, 0, 0);
  keyHitProxy.userData.interactable = 'windingKey';
  keyAnchor.add(keyHitProxy);
  interactables.push(keyHitProxy);

  // =========================================================================
  // 2. PHOTOREALISTIC 56-PETAL VELVET SUBSURFACE-SCATTERING ETERNAL ROSE
  // =========================================================================
  const roseGroup = new THREE.Group();
  root.add(roseGroup);

  const stemMat = new THREE.MeshStandardMaterial({
    color: 0x183823,
    roughness: 0.56,
    metalness: 0.04,
    envMapIntensity: 0.7,
  });

  const leafMaps = createLeafBotanicalMaps(512);
  const leafMat = new THREE.MeshPhysicalMaterial({
    map: leafMaps.map,
    normalMap: leafMaps.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.42,
    metalness: 0.02,
    clearcoat: 0.22,
    clearcoatRoughness: 0.42,
    side: THREE.DoubleSide,
  });

  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, -0.78, 0.0),
    new THREE.Vector3(-0.046, -0.44, 0.035),
    new THREE.Vector3(0.042, -0.09, -0.02),
    new THREE.Vector3(0.01, 0.24, 0.01),
  ]);
  const stemMesh = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 36, 0.034, 16, false), stemMat);
  stemMesh.castShadow = true;
  roseGroup.add(stemMesh);

  const thornGeo = new THREE.ConeGeometry(0.015, 0.070, 8);
  const thornMat = new THREE.MeshStandardMaterial({ color: 0x3b1e23, roughness: 0.50, metalness: 0.05 });
  [
    { t: 0.24, ang: 0.8 },
    { t: 0.40, ang: 2.9 },
    { t: 0.54, ang: -1.1 },
    { t: 0.68, ang: 1.5 },
    { t: 0.80, ang: -2.4 },
  ].forEach((th) => {
    const pos = stemCurve.getPoint(th.t);
    const thorn = new THREE.Mesh(thornGeo, thornMat);
    thorn.position.set(pos.x + Math.cos(th.ang) * 0.032, pos.y, pos.z + Math.sin(th.ang) * 0.032);
    thorn.rotation.set(0, -th.ang, -1.95);
    roseGroup.add(thorn);
  });

  const leafGeo = createRoseLeafGeometry(0.46, 0.23);
  const buildLeafSprig = (stemT, yawAngle, tiltZ, scale) => {
    const p = stemCurve.getPoint(stemT);
    const sprig = new THREE.Group();
    sprig.position.copy(p);
    sprig.rotation.set(0.16, yawAngle, tiltZ);
    sprig.scale.setScalar(scale);

    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.28, 8), stemMat);
    twig.position.y = 0.14;
    sprig.add(twig);

    const term = new THREE.Mesh(leafGeo, leafMat);
    term.position.set(0, 0.22, 0);
    term.castShadow = true;
    sprig.add(term);

    for (const side of [-1, 1]) {
      const lat = new THREE.Mesh(leafGeo, leafMat);
      lat.position.set(side * 0.03, 0.12, 0);
      lat.rotation.set(0.12, side * 0.18, -side * 0.88);
      lat.scale.setScalar(0.68);
      lat.castShadow = true;
      sprig.add(lat);
    }
    roseGroup.add(sprig);
  };
  buildLeafSprig(0.36, 0.42, -0.94, 0.98);
  buildLeafSprig(0.60, 2.52, -0.82, 0.86);

  const bloomHead = new THREE.Group();
  bloomHead.position.set(0.01, 0.23, 0.01);
  bloomHead.rotation.set(0.08, 0.0, -0.04);
  roseGroup.add(bloomHead);

  const receptacle = new THREE.Mesh(new THREE.SphereGeometry(0.125, 22, 16), stemMat);
  receptacle.scale.set(1.0, 0.78, 1.0);
  receptacle.position.y = -0.04;
  bloomHead.add(receptacle);

  const sepalGeo = createRoseLeafGeometry(0.36, 0.092);
  for (let s = 0; s < 5; s++) {
    const sa = (s / 5) * Math.PI * 2 + 0.2;
    const sPivot = new THREE.Group();
    sPivot.rotation.y = sa;
    const sepal = new THREE.Mesh(sepalGeo, leafMat);
    sepal.position.set(0, -0.04, 0.095);
    sepal.rotation.x = 1.28;
    sPivot.add(sepal);
    bloomHead.add(sPivot);
  }

  // TRUE DEEP-VELVET SUBSURFACE SCATTERING ROSE MATERIAL (Freedom / Black Baccara Crimson, ZERO coral washout!)
  const sssUniforms = {
    uSssColor: { value: new THREE.Color(theme.petalSss || 0xb80820) },
    uHeartPulse: { value: 0.0 },
  };
  const petalMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.0,
    clearcoat: 0.0, // Strictly zero plastic specular!
    sheen: 0.44,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(theme.petalSheen),
    normalMap: textures.velvet.normalMap,
    normalScale: new THREE.Vector2(0.54, 0.54),
    roughnessMap: textures.velvet.roughnessMap,
    envMapIntensity: 0.28,
    side: THREE.DoubleSide,
  });

  petalMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssColor = sssUniforms.uSssColor;
    shader.uniforms.uHeartPulse = sssUniforms.uHeartPulse;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vPetalThin;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         vPetalThin = 1.0 - uv.y;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vPetalThin;
         uniform vec3 uSssColor;
         uniform float uHeartPulse;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 _sssView = normalize(vViewPosition);
         vec3 _sssNorm = normalize(normal);
         vec3 _sssBackLight = normalize((viewMatrix * vec4(0.32, 0.70, -0.64, 0.0)).xyz);
         float _sssTrans = pow(clamp(dot(_sssView, -_sssBackLight + _sssNorm * 0.42), 0.0, 1.0), 2.5);
         float _sssRim = pow(1.0 - abs(dot(_sssNorm, _sssView)), 3.1);
         float _thinMask = 0.10 + 0.90 * smoothstep(0.34, 0.96, vPetalThin);
         outgoingLight += uSssColor * (_sssTrans * 0.22 + _sssRim * 0.11 + uHeartPulse * 0.34) * _thinMask;
         #include <opaque_fragment>`,
      );
  };

  // 7 Lush High-Centered Hybrid-Tea Rose Whorls (56 Overlapping Embracing Velvet Petals!)
  // Proud vertical spiraled rosebud chalice center + gracefully cupped outer petals (never flat saucer!)
  const goldenAngle = 2.39996323;
  const whorlDefs = [
    { count: 5, radius: 0.036, yOff: 0.11, w: 0.31, h: 0.50, wrap: 2.15, belly: 0.042, curl: 0.035, closed: -0.14, open: -0.02 },
    { count: 6, radius: 0.068, yOff: 0.08, w: 0.40, h: 0.54, wrap: 1.98, belly: 0.052, curl: 0.065, closed: -0.08, open: 0.08 },
    { count: 7, radius: 0.102, yOff: 0.05, w: 0.49, h: 0.57, wrap: 1.80, belly: 0.062, curl: 0.105, closed: 0.00, open: 0.20 },
    { count: 8, radius: 0.138, yOff: 0.02, w: 0.58, h: 0.59, wrap: 1.62, belly: 0.070, curl: 0.145, closed: 0.08, open: 0.35 },
    { count: 9, radius: 0.175, yOff: -0.01, w: 0.67, h: 0.60, wrap: 1.46, belly: 0.078, curl: 0.195, closed: 0.18, open: 0.52 },
    { count: 10, radius: 0.212, yOff: -0.03, w: 0.75, h: 0.61, wrap: 1.32, belly: 0.084, curl: 0.240, closed: 0.28, open: 0.69 },
    { count: 11, radius: 0.246, yOff: -0.05, w: 0.82, h: 0.62, wrap: 1.20, belly: 0.090, curl: 0.285, closed: 0.38, open: 0.86 },
  ];

  const petalRecords = [];
  const petalGeosByWhorl = [];
  const dewMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.82,
    roughness: 0.01,
    metalness: 0.02,
    clearcoat: 1.0,
    ior: 1.33,
    envMapIntensity: 3.0,
  });
  const dewGeo = new THREE.SphereGeometry(0.016, 16, 16);

  let globalPetalIdx = 0;
  whorlDefs.forEach((wd, wIdx) => {
    const variantA = createRosePetalGeometry(wd.w, wd.h, wd.wrap, wd.belly, wd.curl, theme, wIdx * 1.15);
    const variantB = createRosePetalGeometry(wd.w * 1.03, wd.h * 0.98, wd.wrap * 0.97, wd.belly * 1.06, wd.curl * 1.08, theme, wIdx * 1.15 + 2.1);
    petalGeosByWhorl.push({ geo: variantA, def: wd });

    for (let i = 0; i < wd.count; i++) {
      const azimuth = globalPetalIdx * goldenAngle + wIdx * 0.44;
      const yawGroup = new THREE.Group();
      yawGroup.rotation.y = azimuth;
      bloomHead.add(yawGroup);

      const pivot = new THREE.Group();
      pivot.position.set(0, wd.yOff, wd.radius);
      yawGroup.add(pivot);

      const mesh = new THREE.Mesh(i % 2 === 0 ? variantA : variantB, petalMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.rotation.z = ((globalPetalIdx % 5) - 2) * 0.024;
      pivot.add(mesh);

      if (wIdx >= 4 && i % 3 === 0) {
        const dew = new THREE.Mesh(dewGeo, dewMat);
        dew.position.set((i % 2 === 0 ? 0.14 : -0.13), wd.h * 0.66, wd.belly * 0.85);
        dew.scale.set(1.0, 1.18, 0.72);
        mesh.add(dew);
      }

      petalRecords.push({
        pivot,
        mesh,
        closedAngle: wd.closed,
        openAngle: wd.open,
        phase: globalPetalIdx * 0.59,
        whorl: wIdx,
      });
      globalPetalIdx++;
    }
  });

  // 2 Fallen Sculpted Velvet Rose Petals resting gracefully on the deep Cartier velvet cushion
  const fallenPetalGeo = petalGeosByWhorl[4].geo;
  [
    { pos: [0.44, -0.785, 0.38], rot: [1.48, 0.45, 0.92], scale: 0.42 },
    { pos: [-0.52, -0.786, 0.24], rot: [1.52, -0.82, -0.58], scale: 0.36 },
  ].forEach((fp) => {
    const fMesh = new THREE.Mesh(fallenPetalGeo, petalMat);
    fMesh.position.set(fp.pos[0], fp.pos[1], fp.pos[2]);
    fMesh.rotation.set(fp.rot[0], fp.rot[1], fp.rot[2]);
    fMesh.scale.setScalar(fp.scale);
    fMesh.receiveShadow = true;
    plinthGroup.add(fMesh);
  });

  // Interactive Rose Heart Tap Proxy (triggers Kay's Secret Love Whispers + Shooting Star!)
  const roseHeartHitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 12, 12),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  roseHeartHitProxy.position.set(0, 0.34, 0);
  roseHeartHitProxy.userData.interactable = 'roseHeart';
  bloomHead.add(roseHeartHitProxy);
  interactables.push(roseHeartHitProxy);

  const heartLight = new THREE.PointLight(theme.petalCoreGlow, 0.52, 2.8, 1.9);
  heartLight.position.set(0, 0.38, 0);
  bloomHead.add(heartLight);

  const heartGlowSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color: theme.petalCoreGlow,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  heartGlowSprite.position.set(0, 0.34, 0);
  heartGlowSprite.scale.set(0.38, 0.38, 1);
  bloomHead.add(heartGlowSprite);

  // =========================================================================
  // 3. CRYSTAL CLOCHE GLASS DOME + DELICATE VIENNESE ETCHED HEM FILIGREE
  // =========================================================================
  const domePts = [];
  const domeR = 1.21;
  domePts.push(new THREE.Vector2(domeR, -0.80));
  domePts.push(new THREE.Vector2(domeR, 0.49));
  const archSteps = 28;
  for (let i = 1; i <= archSteps; i++) {
    const a = (i / archSteps) * (Math.PI * 0.5);
    const r = Math.cos(a) * domeR;
    const y = 0.49 + Math.sin(a) * 1.21;
    domePts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  const domeGeo = new THREE.LatheGeometry(domePts, 96);

  const domeGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf6f9ff,
    transparent: true,
    opacity: 0.12,
    roughness: 0.025,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.52,
    reflectivity: 1.0,
    envMapIntensity: 2.7,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const domeMesh = new THREE.Mesh(domeGeo, domeGlassMat);
  domeMesh.renderOrder = 10;
  domeMesh.userData.interactable = 'crystalDome';
  domeGroup.add(domeMesh);

  const etchingTex = createDomeEtchingTexture(1024, 256);
  const etchingMat = new THREE.MeshBasicMaterial({
    map: etchingTex,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const etchingBand = new THREE.Mesh(
    new THREE.CylinderGeometry(domeR + 0.004, domeR + 0.004, 0.24, 96, 1, true),
    etchingMat,
  );
  etchingBand.position.y = -0.66;
  etchingBand.renderOrder = 12;
  domeGroup.add(etchingBand);

  const domeFresnelMat = new THREE.ShaderMaterial({
    uniforms: {
      uColorCool: { value: new THREE.Color(theme.rimCool).lerp(new THREE.Color(0xffffff), 0.45) },
      uColorWarm: { value: new THREE.Color(theme.rimWarm) },
      uOpacity: { value: 0.56 },
      uBeacon: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vY;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        vY = position.y;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColorCool;
      uniform vec3 uColorWarm;
      uniform float uOpacity;
      uniform float uBeacon;
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vY;
      void main() {
        float ndv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndv, 3.15);
        float blend = smoothstep(-0.6, 1.5, vY);
        vec3 col = mix(uColorWarm, uColorCool, blend * 0.55);
        float wave = 0.5 + 0.5 * sin(vY * 3.8 - uTime * 3.2);
        float beaconBoost = uBeacon * (0.24 + 0.38 * wave) * pow(1.0 - ndv, 1.8);
        float alpha = (fresnel * uOpacity + beaconBoost);
        gl_FragColor = vec4(col * (1.15 + uBeacon * 0.45), alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const domeFresnelMesh = new THREE.Mesh(domeGeo, domeFresnelMat);
  domeFresnelMesh.scale.setScalar(1.003);
  domeFresnelMesh.renderOrder = 11;
  domeGroup.add(domeFresnelMesh);

  const domeHitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(1.24, 1.24, 2.42, 16),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  domeHitProxy.position.y = 0.42;
  domeHitProxy.userData.interactable = 'crystalDome';
  domeGroup.add(domeHitProxy);
  interactables.push(domeHitProxy);

  // =========================================================================
  // 4. ENGRAVED ASTROLABE CELESTIAL RINGS & 4 HIDPI MEMORY PLAQUES
  // =========================================================================
  const ringsGroup = new THREE.Group();
  ringsGroup.position.y = 0.16;
  root.add(ringsGroup);

  const ringMaps = createCelestialRingTextures(theme, 2048, 128);
  const engravedRingMat = new THREE.MeshPhysicalMaterial({
    map: ringMaps.map,
    roughnessMap: ringMaps.roughnessMap,
    normalMap: ringMaps.normalMap,
    normalScale: new THREE.Vector2(0.40, 0.40),
    metalness: 1.0,
    roughness: 0.20,
    anisotropy: 0.60,
    envMapIntensity: 1.35,
  });

  const outerRingGroup = new THREE.Group();
  outerRingGroup.rotation.set(0.68, 0.18, -0.34);
  ringsGroup.add(outerRingGroup);

  const outerRingMesh = new THREE.Mesh(buildBandRing(2.04, 2.12, 0.072, 0.015, 128), engravedRingMat);
  outerRingGroup.add(outerRingMesh);

  const diamondCabMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xffe9cc),
    emissiveIntensity: 0.45,
    roughness: 0.04,
    metalness: 0.1,
    clearcoat: 1.0,
  });
  [
    { a: 0.35, ruby: true },
    { a: 2.15, ruby: false },
    { a: 4.45, ruby: true },
  ].forEach((g) => {
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.056, 1),
      g.ruby ? rubyJewelMat : diamondCabMat,
    );
    gem.position.set(Math.cos(g.a) * 2.08, 0, Math.sin(g.a) * 2.08);
    outerRingGroup.add(gem);
  });

  const innerRingGroup = new THREE.Group();
  innerRingGroup.rotation.set(-0.66, -0.28, 0.42);
  ringsGroup.add(innerRingGroup);

  const innerRingMesh = new THREE.Mesh(buildBandRing(1.76, 1.82, 0.054, 0.012, 112), engravedRingMat);
  innerRingGroup.add(innerRingMesh);

  const memoriesOrbitGroup = new THREE.Group();
  root.add(memoriesOrbitGroup);

  const memoryMeshes = [];
  const memories = (config.memories || []).slice(0, 4);
  const memHeights = [-0.14, 0.36, -0.02, 0.42];
  const memAngles = [-1.18, 1.15, 2.52, -2.52];

  const plaqueFrameGeo = new THREE.BoxGeometry(0.54, 0.68, 0.030);
  const plaqueFaceGeo = new THREE.PlaneGeometry(0.48, 0.62);
  const plaqueHitGeo = new THREE.BoxGeometry(0.76, 0.90, 0.24);

  memories.forEach((mem, idx) => {
    const { frontTex, backTex } = createMemoryPlaqueTextures(mem, idx);
    const holder = new THREE.Group();
    const ang = memAngles[idx % memAngles.length];
    const rad = 2.66;
    const baseY = memHeights[idx % memHeights.length];

    holder.position.set(Math.cos(ang) * rad, baseY, Math.sin(ang) * rad);
    holder.lookAt(0, baseY * 0.6, 0);
    holder.rotateY(Math.PI);

    const frameMesh = new THREE.Mesh(plaqueFrameGeo, polishedGoldMat);
    frameMesh.userData = { interactable: 'memory', memoryIndex: idx };
    holder.add(frameMesh);

    const frontMesh = new THREE.Mesh(
      plaqueFaceGeo,
      new THREE.MeshStandardMaterial({
        map: frontTex,
        roughness: 0.26,
        metalness: 0.12,
        emissive: new THREE.Color(0x2a1c28),
        emissiveIntensity: 0.36,
      }),
    );
    frontMesh.position.z = 0.018;
    frontMesh.userData = { interactable: 'memory', memoryIndex: idx };
    holder.add(frontMesh);

    const backMesh = new THREE.Mesh(
      plaqueFaceGeo,
      new THREE.MeshStandardMaterial({
        map: backTex,
        roughness: 0.34,
        metalness: 0.2,
      }),
    );
    backMesh.position.z = -0.018;
    backMesh.rotation.y = Math.PI;
    backMesh.userData = { interactable: 'memory', memoryIndex: idx };
    holder.add(backMesh);

    const hitBox = new THREE.Mesh(plaqueHitGeo, new THREE.MeshBasicMaterial({ visible: false }));
    hitBox.userData = { interactable: 'memory', memoryIndex: idx };
    holder.add(hitBox);

    memoriesOrbitGroup.add(holder);
    interactables.push(hitBox, frontMesh, backMesh, frameMesh);
    memoryMeshes.push({ holder, baseY, phase: idx * 1.6, frontMat: frontMesh.material });
  });

  // =========================================================================
  // 5. SUBTLE FEATHERED CONTACT SHADOW DISC (y = -1.79)
  // =========================================================================
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.8, 5.8),
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(256),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = -1.79;
  root.add(contactShadow);

  // =========================================================================
  // ANIMATION & STATE CONTROLLER
  // =========================================================================
  let currentBloom = 0.18;
  let currentDomeLift = 0.0;
  let currentGearSpeed = 0.22;
  let keyBeaconTarget = 0.0;
  let domeBeaconTarget = 0.0;
  let keySpinVelocity = 0.0;
  let memoryGlowBoost = 0.0;
  let memoryScaleTarget = 1.0;
  let memoryScaleCurrent = 1.0;
  let heartPulseLevel = 0.0;

  function applyBloom(t, elapsed = 0) {
    currentBloom = THREE.MathUtils.clamp(t, 0, 1);
    const breath = Math.sin(elapsed * 1.45) * 0.016;

    for (let i = 0; i < petalRecords.length; i++) {
      const rec = petalRecords[i];
      const whorlBias = THREE.MathUtils.clamp((currentBloom - (6 - rec.whorl) * 0.036) / 0.82, 0, 1);
      const eased = whorlBias * whorlBias * (3 - 2 * whorlBias);
      const angle = THREE.MathUtils.lerp(rec.closedAngle, rec.openAngle, eased);
      const microBreath = breath * (0.24 + rec.whorl * 0.15) * Math.sin(elapsed * 1.3 + rec.phase);
      rec.pivot.rotation.x = angle + microBreath;
      const scaleExpand = 0.94 + eased * 0.10;
      rec.mesh.scale.set(scaleExpand, 0.96 + eased * 0.08, scaleExpand);
    }

    heartLight.intensity = 0.42 + currentBloom * 0.58 + heartPulseLevel * 1.65;
    heartGlowSprite.material.opacity = 0.06 + currentBloom * 0.10 + heartPulseLevel * 0.30;
    const gs = 0.36 + currentBloom * 0.22 + heartPulseLevel * 0.35;
    heartGlowSprite.scale.set(gs, gs, 1);
  }

  function applyDomeLift(t) {
    currentDomeLift = THREE.MathUtils.clamp(t, 0, 1);
    const eased = currentDomeLift * currentDomeLift * (3 - 2 * currentDomeLift);
    domeGroup.position.y = eased * 2.15;
    domeGroup.rotation.y = eased * 0.65;
    const fade = 1.0 - THREE.MathUtils.smoothstep(currentDomeLift, 0.25, 0.96);
    domeGlassMat.opacity = 0.12 * fade;
    domeFresnelMat.uniforms.uOpacity.value = 0.56 * fade;
    etchingMat.opacity = 0.22 * fade;
    finialMat.opacity = 0.86 * fade;
    if (cadFinialMesh) cadFinialMesh.visible = fade > 0.02;
    domeGroup.visible = fade > 0.01;
  }

  applyBloom(currentBloom, 0);
  applyDomeLift(0);

  return {
    group: root,
    interactables,
    petalSampleGeometry: petalGeosByWhorl[3].geo,
    cadNodeNames: Object.keys(cadNodes),
    setBloom(t) {
      applyBloom(t, performance.now() * 0.001);
    },
    setDomeLift(t) {
      applyDomeLift(t);
    },
    setGearSpeed(s) {
      currentGearSpeed = s;
    },
    setKeyBeacon(active) {
      keyBeaconTarget = active ? 1.0 : 0.0;
    },
    setDomeBeacon(active) {
      domeBeaconTarget = active ? 1.0 : 0.0;
    },
    setMemoryGlow(v) {
      memoryGlowBoost = v;
    },
    setMemoriesVisible(scaleFactor) {
      memoryScaleTarget = THREE.MathUtils.clamp(scaleFactor, 0, 1);
    },
    triggerWindKeySpin() {
      keySpinVelocity = 11.5;
    },
    pulseHeart() {
      heartPulseLevel = 1.0;
    },
    getKeyWorldPosition(out = new THREE.Vector3()) {
      return keyGlowSprite.getWorldPosition(out);
    },
    getRoseWorldPosition(out = new THREE.Vector3()) {
      return bloomHead.getWorldPosition(out);
    },
    getDomeWorldPosition(out = new THREE.Vector3()) {
      return out.set(0, 0.55, 0);
    },
    update(dt, elapsed) {
      if (heartPulseLevel > 0.001) {
        heartPulseLevel *= Math.pow(0.22, dt);
      }
      sssUniforms.uHeartPulse.value = heartPulseLevel;

      applyBloom(currentBloom, elapsed);

      for (let i = 0; i < gearMeshes.length; i++) {
        gearMeshes[i].mesh.rotation.z += dt * currentGearSpeed * gearMeshes[i].speed;
      }
      drumBody.rotation.x += dt * currentGearSpeed * 0.85;

      const oscAmp = 0.22 + Math.min(0.45, currentGearSpeed * 0.28);
      balanceGroup.rotation.y = Math.sin(elapsed * 9.5) * oscAmp;

      if (keySpinVelocity > 0.01) {
        keySpinGroup.rotation.x += dt * keySpinVelocity;
        keySpinVelocity *= Math.pow(0.24, dt);
      } else {
        keySpinGroup.rotation.x += dt * currentGearSpeed * 0.16;
      }

      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.2);
      const kbOpacity = THREE.MathUtils.lerp(
        keyBeaconMat.opacity,
        keyBeaconTarget * (0.35 + pulse * 0.55),
        Math.min(1, dt * 6),
      );
      keyBeaconMat.opacity = kbOpacity;
      keyBeacon.scale.setScalar(0.92 + pulse * 0.28);
      keyGlowSpriteMat.opacity = kbOpacity * 0.72;

      domeFresnelMat.uniforms.uTime.value = elapsed;
      domeFresnelMat.uniforms.uBeacon.value = THREE.MathUtils.lerp(
        domeFresnelMat.uniforms.uBeacon.value,
        domeBeaconTarget,
        Math.min(1, dt * 5),
      );

      const ringSpin = 0.09 + currentGearSpeed * 0.12;
      outerRingMesh.rotation.y += dt * ringSpin;
      innerRingMesh.rotation.y -= dt * ringSpin * 1.35;

      memoriesOrbitGroup.rotation.y += dt * (0.045 + currentGearSpeed * 0.045);
      memoryScaleCurrent = THREE.MathUtils.lerp(memoryScaleCurrent, memoryScaleTarget, Math.min(1, dt * 4.5));
      memoriesOrbitGroup.visible = memoryScaleCurrent > 0.02;
      for (let i = 0; i < memoryMeshes.length; i++) {
        const mm = memoryMeshes[i];
        mm.holder.position.y = mm.baseY + Math.sin(elapsed * 0.95 + mm.phase) * 0.085;
        mm.holder.scale.setScalar(memoryScaleCurrent);
        mm.frontMat.emissiveIntensity =
          0.28 + memoryGlowBoost * 0.45 + Math.sin(elapsed * 1.8 + mm.phase) * 0.08;
      }
    },
  };
}
