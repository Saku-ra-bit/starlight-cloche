/**
 * Centralized Personalization Config — Dedicated to Kay.
 * Edit once -> updates both online dist/ and offline single-file HTML.
 */

export const THEME_PRESETS = {
  'crimson-gold': {
    id: 'crimson-gold',
    bgHex: '#07060d',
    bgInt: 0x07060d,
    nebulaPrimary: 'rgba(84, 24, 58, 0.34)',
    nebulaSecondary: 'rgba(34, 58, 128, 0.28)',
    nebulaWarm: 'rgba(204, 146, 86, 0.16)',
    // Deep, plush velvet blood-crimson rose (Freedom / Black Baccara rose — ZERO washed-out coral/pink!)
    petalInner: 0x0d0104,
    petalMid: 0x4b020c,
    petalTip: 0x98081e,
    petalSheen: 0x6e0a1d,
    petalSss: 0xb80820,
    petalCoreGlow: 0xd91c3c,
    metalBrass: 0xdba36b,
    metalBrassHex: '#dba36b',
    metalDark: 0x6b4b2c,
    plinthLacquer: 0x110d17,
    velvetBed: 0x16050d,
    rimCool: 0x4a8eff,
    rimWarm: 0xffd4a0,
    accentCss: '#e5b884',
    accentGlowCss: 'rgba(229, 184, 132, 0.42)',
    roseCss: '#d92848',
    fireworkPalette: [0xffd28e, 0xff4c7c, 0xfff3dc, 0x6aa8ff, 0xff92b0],
  },
  'champagne-blush': {
    id: 'champagne-blush',
    bgHex: '#0b0710',
    bgInt: 0x0b0710,
    nebulaPrimary: 'rgba(128, 52, 92, 0.30)',
    nebulaSecondary: 'rgba(54, 62, 132, 0.24)',
    nebulaWarm: 'rgba(232, 186, 132, 0.18)',
    petalInner: 0x521429,
    petalMid: 0xb85272,
    petalTip: 0xf4b6c9,
    petalSheen: 0xffdfe9,
    petalSss: 0xf26b92,
    petalCoreGlow: 0xff92b2,
    metalBrass: 0xe8c996,
    metalBrassHex: '#e8c996',
    metalDark: 0x7a6244,
    plinthLacquer: 0x181118,
    velvetBed: 0x200d17,
    rimCool: 0x7a9cff,
    rimWarm: 0xffe2be,
    accentCss: '#ecd0a0',
    accentGlowCss: 'rgba(236, 208, 160, 0.42)',
    roseCss: '#e37b9a',
    fireworkPalette: [0xffe0b2, 0xffa6c4, 0xfff6ea, 0x8fb0ff, 0xffd1e0],
  },
  'midnight-sapphire': {
    id: 'midnight-sapphire',
    bgHex: '#050812',
    bgInt: 0x050812,
    nebulaPrimary: 'rgba(24, 66, 148, 0.34)',
    nebulaSecondary: 'rgba(46, 36, 120, 0.28)',
    nebulaWarm: 'rgba(196, 178, 146, 0.15)',
    petalInner: 0x07123a,
    petalMid: 0x163da8,
    petalTip: 0x58a6ff,
    petalSheen: 0x9cd4ff,
    petalSss: 0x3b8eff,
    petalCoreGlow: 0x58b0ff,
    metalBrass: 0xd4d8e4,
    metalBrassHex: '#d4d8e4',
    metalDark: 0x566078,
    plinthLacquer: 0x0d1220,
    velvetBed: 0x080f20,
    rimCool: 0x64b5ff,
    rimWarm: 0xffe0b2,
    accentCss: '#c8d6f0',
    accentGlowCss: 'rgba(130, 184, 255, 0.42)',
    roseCss: '#58a6ff',
    fireworkPalette: [0x8cd0ff, 0xffe2b8, 0xe8f4ff, 0x628cff, 0xb6e2ff],
  },
};

export const DEFAULT_CONFIG = {
  recipientName: 'Kay',
  senderName: 'Yours, Always',
  dateLabel: 'WINTER · 2026',
  engravingText: 'ETERNAL ROSE  ·  FOR KAY  ·  FOREVER YOURS',
  themePreset: 'crimson-gold',
  customBgmUrl: '',

  openingTitle: 'Starlight Cloche',
  openingSubtitle: 'A rose that never fades, kept beneath crystal and starlight—made only for you, Kay.',

  chapters: {
    act1: [
      { text: 'Inside this quiet universe of glass and gold,', duration: 3.2 },
      { text: 'time was sealed into a gentle midnight waltz—', duration: 3.2 },
      { text: 'until you arrived, Kay, and gave every star its course.', duration: 3.4 },
    ],
    windPrompt: 'Turn the Brass Key · Awaken Waltz',
    act2: [
      { text: 'Every turn of the gear counts a heartbeat kept for you.', duration: 3.7 },
      { text: 'Every memory in orbit outshines the Milky Way.', duration: 3.8 },
      { text: 'All the quiet tenderness I hold, I saved for you alone.', duration: 3.8 },
    ],
    domePrompt: 'Touch the Crystal Cloche · Unveil Rose',
    act3: [
      { text: 'Winds may scatter the clouds and seasons turn their pages,', duration: 3.2 },
      { text: 'yet this rose blooming for you will never lose a petal.', duration: 3.3 },
      { text: 'Because my answer has always been, and will always be, you—Kay.', duration: 3.4 },
    ],
  },

  memories: [
    {
      id: 'm1',
      date: 'CHAPTER I',
      title: 'First Light',
      caption: 'The world was rushing past in a blur, until you smiled, Kay—and suddenly everything grew still.',
      imageUrl: '',
    },
    {
      id: 'm2',
      date: 'CHAPTER II',
      title: 'Evening Walk',
      caption: 'Every quiet street we wandered together turned warm amber beneath the streetlights.',
      imageUrl: '',
    },
    {
      id: 'm3',
      date: 'CHAPTER III',
      title: 'Unspoken Joy',
      caption: 'Seeing your name light up my screen remains the easiest way my whole day brightens.',
      imageUrl: '',
    },
    {
      id: 'm4',
      date: 'CHAPTER IV',
      title: 'Every Tomorrow',
      caption: 'All the horizons unseen and songs unheard—I want to share every single one with you.',
      imageUrl: '',
    },
  ],

  secretWhispers: [
    'Kay, my favorite place in the whole world is wherever you are.',
    'Even a thousand tiny gears could never keep pace with my heart around you.',
    'Look up—every shooting star tonight carries a quiet wish for you, Kay.',
    'Fifty-six velvet petals, and not a single one will ever fade.',
    'Tap anywhere in the night sky—every firework is yours to light.',
    'Thank you for being my brightest constellation, Kay. Always yours. ✨',
  ],

  proposal: {
    eyebrow: 'FOR KAY · AN INVITATION',
    question: 'Kay, through every season yet to come, I want to hold your hand. Will you be mine?',
    acceptText: 'Yes, Forever ✨',
    shyTexts: [
      'Let me think…',
      'Look once more at this eternal rose',
      'Even the stars are spelling your name',
      'The music box refuses to stop playing',
      'Alright—you have my heart 💕',
    ],
    acceptTitle: 'Always & Forever, Kay',
    acceptLetter:
      'Dear Kay, thank you for stepping into my constellation. From tonight onward, this rose is no longer merely light beneath glass—it is my quiet, unwavering promise to choose you, every single day.',
  },
};

export function getConfessionConfig() {
  const override =
    typeof window !== 'undefined' && window.__CONFESSION_CONFIG__
      ? window.__CONFESSION_CONFIG__
      : {};
  return {
    ...DEFAULT_CONFIG,
    ...override,
    chapters: {
      ...DEFAULT_CONFIG.chapters,
      ...(override.chapters || {}),
    },
    proposal: {
      ...DEFAULT_CONFIG.proposal,
      ...(override.proposal || {}),
    },
    memories:
      Array.isArray(override.memories) && override.memories.length > 0
        ? override.memories
        : DEFAULT_CONFIG.memories,
    secretWhispers:
      Array.isArray(override.secretWhispers) && override.secretWhispers.length > 0
        ? override.secretWhispers
        : DEFAULT_CONFIG.secretWhispers,
  };
}

export function getThemePreset(presetName) {
  return THEME_PRESETS[presetName] || THEME_PRESETS['crimson-gold'];
}
