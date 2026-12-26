import * as THREE from 'three';
import type { IplMatchFixture, VenueConfig } from '../types/venue';
import { IPL_2027_TEAMS } from '../data/ipl2027/teams';

/**
 * Procedural PBR texture suite (Blender Cycles architectural-render standard).
 * - Albedo & emissive maps use THREE.SRGBColorSpace
 * - Roughness & bump maps use THREE.NoColorSpace
 * - All bundles expose a dispose() helper for clean unmount GPU memory release.
 */

export interface OutfieldGrassPBR {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface ConcreteBowlPBR {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface PitchSquarePBR {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface MatchPitchPBR {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface SurfacePBR {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  aoMap?: THREE.CanvasTexture;
  dispose: () => void;
}

export interface MoldedSeatPBR {
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Converts a grayscale height canvas into a crisp tangent-space RGB normal map
 * using a 3x3 Sobel filter. Uses THREE.NoColorSpace as required for data maps.
 */
export function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength = 2.2,
  repeatX = 1,
  repeatY = 1,
  wrap = true
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const octx = outCanvas.getContext('2d')!;
  const img = octx.createImageData(w, h);
  const dst = img.data;

  const sample = (x: number, y: number): number => {
    const sx = wrap ? (x + w) % w : Math.max(0, Math.min(w - 1, x));
    const sy = wrap ? (y + h) % h : Math.max(0, Math.min(h - 1, y));
    return src[(sy * w + sx) * 4] / 255;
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

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      const nzz = nz * invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      dst[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      dst[idx + 2] = Math.max(0, Math.min(255, Math.round((nzz * 0.5 + 0.5) * 255)));
      dst[idx + 3] = 255;
    }
  }

  octx.putImageData(img, 0, 0);
  // Release temporary scratch height canvas memory immediately on low-RAM devices
  heightCanvas.width = 0;
  heightCanvas.height = 0;
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Wraps an ambient occlusion canvas into a Three.js texture bound to UV channel 0
 * so MeshStandardMaterial.aoMap works directly on standard single-UV geometries.
 */
export function aoCanvasToTexture(
  aoCanvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  wrap = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(aoCanvas);
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.channel = 0;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeSeededRand(seedInit: number): () => number {
  let seed = Math.max(1, seedInit % 2147483647);
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export interface VenueArchitecturePBR {
  floor: ConcreteBowlPBR;
  wall: ConcreteBowlPBR;
  fascia: ConcreteBowlPBR;
  dispose: () => void;
}

interface VenueMaterialPalette {
  floorBase: string;
  floorRgb: [number, number, number];
  floorTintDark: string;
  wallStyle: 'motera-fluted' | 'wankhede-cladding' | 'chinnaswamy-brick' | 'eden-heritage' | 'chepauk-louver';
  wallBase: string;
  wallAccent: string;
  fasciaBase: string;
  fasciaTrim: string;
}

const VENUE_MATERIAL_PALETTES: Record<string, VenueMaterialPalette> = {
  'narendra-modi-stadium-ahmedabad': {
    floorBase: '#7c8490',
    floorRgb: [120, 128, 139],
    floorTintDark: 'rgba(18, 24, 36, 0.16)',
    wallStyle: 'motera-fluted',
    wallBase: '#c6cdd6',
    wallAccent: '#334155',
    fasciaBase: '#3c4654',
    fasciaTrim: '#94a3b8',
  },
  'wankhede-stadium-mumbai': {
    floorBase: '#87857f',
    floorRgb: [132, 130, 124],
    floorTintDark: 'rgba(34, 30, 24, 0.16)',
    wallStyle: 'wankhede-cladding',
    wallBase: '#d4cfc5',
    wallAccent: '#525b66',
    fasciaBase: '#4a433a',
    fasciaTrim: '#d97706',
  },
  'chinnaswamy-stadium-bengaluru': {
    floorBase: '#78777b',
    floorRgb: [118, 117, 121],
    floorTintDark: 'rgba(42, 22, 18, 0.15)',
    wallStyle: 'chinnaswamy-brick',
    wallBase: '#8e4b3a',
    wallAccent: '#6b7280',
    fasciaBase: '#33363e',
    fasciaTrim: '#b91c1c',
  },
  'eden-gardens-kolkata': {
    floorBase: '#6c7470',
    floorRgb: [106, 114, 110],
    floorTintDark: 'rgba(16, 30, 24, 0.18)',
    wallStyle: 'eden-heritage',
    wallBase: '#d5d0c2',
    wallAccent: '#25523b',
    fasciaBase: '#274235',
    fasciaTrim: '#d6d3c4',
  },
  'chepauk-stadium-chennai': {
    floorBase: '#8c9096',
    floorRgb: [138, 142, 148],
    floorTintDark: 'rgba(20, 28, 38, 0.15)',
    wallStyle: 'chepauk-louver',
    wallBase: '#bcc4cc',
    wallAccent: '#2b3948',
    fasciaBase: '#364150',
    fasciaTrim: '#eab308',
  },
};

function buildFloorPBR(palette: VenueMaterialPalette, seedInit: number): ConcreteBowlPBR {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  let seed = seedInit;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  ctx.fillStyle = palette.floorBase;
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(218, 218, 218)';
  rctx.fillRect(0, 0, size, size);
  bctx.fillStyle = 'rgb(128, 128, 128)';
  bctx.fillRect(0, 0, size, size);

  // Refined, low-contrast architectural concrete slab tonal variation
  const slabCols = 4;
  const slabRows = 4;
  const slabW = size / slabCols;
  const slabH = size / slabRows;
  const [br, bg, bb] = palette.floorRgb;
  for (let sy = 0; sy < slabRows; sy++) {
    for (let sx = 0; sx < slabCols; sx++) {
      const d = Math.round((rand() - 0.5) * 7);
      ctx.fillStyle = `rgba(${br + d}, ${bg + d}, ${bb + d}, 0.45)`;
      ctx.fillRect(sx * slabW, sy * slabH, slabW, slabH);
      const rv = 218 + Math.round((rand() - 0.5) * 10);
      rctx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      rctx.fillRect(sx * slabW, sy * slabH, slabW, slabH);
    }
  }

  // Subtle architectural curing variation (soft, never blotchy)
  for (let i = 0; i < 42; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 55 + rand() * 110;
    const grad = ctx.createRadialGradient(px, py, 4, px, py, rad);
    grad.addColorStop(
      0,
      i % 2 === 0 ? 'rgba(18, 24, 34, 0.045)' : 'rgba(220, 226, 234, 0.035)'
    );
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Refined, understated step riser shadow & light-catching nosing
  for (let y = 0; y < size; y += 64) {
    ctx.fillStyle = 'rgba(12, 16, 24, 0.11)';
    ctx.fillRect(0, y, size, 4);
    bctx.fillStyle = 'rgb(108, 108, 108)';
    bctx.fillRect(0, y, size, 4);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.065)';
    ctx.fillRect(0, y + 4, size, 2.5);
    bctx.fillStyle = 'rgb(144, 144, 144)';
    bctx.fillRect(0, y + 4, size, 2.5);

    // Very soft broomed concrete finish lines
    for (let g = 16; g < 56; g += 8) {
      ctx.fillStyle = 'rgba(16, 20, 28, 0.02)';
      ctx.fillRect(0, y + g, size, 1);
      bctx.fillStyle = 'rgb(122, 122, 122)';
      bctx.fillRect(0, y + g, size, 1);
    }
  }

  // Subtle precast slab expansion seams
  for (let x = 0; x < size; x += slabW) {
    ctx.fillStyle = 'rgba(12, 16, 24, 0.12)';
    ctx.fillRect(x, 0, 2, size);
    bctx.fillStyle = 'rgb(104, 104, 104)';
    bctx.fillRect(x, 0, 2, size);
  }

  // Smooth fine mineral concrete micro-grain (refined, zero loud speckle noise)
  for (let i = 0; i < 8500; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const light = rand() > 0.5;
    ctx.fillStyle = light ? 'rgba(232, 238, 244, 0.028)' : 'rgba(14, 18, 26, 0.035)';
    ctx.fillRect(gx, gy, 1.5, 1.5);
    const bv = light ? 134 + Math.floor(rand() * 12) : 114 + Math.floor(rand() * 12);
    bctx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
    bctx.fillRect(gx, gy, 1.5, 1.5);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 4);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 4);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 4);
  bumpMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(bumpCanvas, 2.4, 2, 4, true);

  // Baked step-riser & slab-joint contact AO map (channel 0)
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const actx = aoCanvas.getContext('2d')!;
  actx.fillStyle = 'rgb(248, 248, 248)';
  actx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 64) {
    const aoGrad = actx.createLinearGradient(0, y, 0, y + 18);
    aoGrad.addColorStop(0, 'rgb(142, 142, 142)');
    aoGrad.addColorStop(1, 'rgb(248, 248, 248)');
    actx.fillStyle = aoGrad;
    actx.fillRect(0, y, size, 18);
  }
  for (let x = 0; x < size; x += slabW) {
    actx.fillStyle = 'rgb(168, 168, 168)';
    actx.fillRect(x, 0, 5, size);
  }
  const aoMap = aoCanvasToTexture(aoCanvas, 2, 4, true);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
      bumpMap.dispose();
    },
  };
}

function buildWallFacadePBR(palette: VenueMaterialPalette, seedInit: number): ConcreteBowlPBR {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  let seed = seedInit + 771;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  ctx.fillStyle = palette.wallBase;
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(198, 198, 198)';
  rctx.fillRect(0, 0, size, size);
  bctx.fillStyle = 'rgb(128, 128, 128)';
  bctx.fillRect(0, 0, size, size);

  if (palette.wallStyle === 'motera-fluted') {
    // Populous architectural fluted precast concrete facade panels + deep vertical shadow ribs
    for (let x = 0; x < size; x += 64) {
      const grad = ctx.createLinearGradient(x, 0, x + 64, 0);
      grad.addColorStop(0, 'rgba(20, 28, 42, 0.28)');
      grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.14)');
      grad.addColorStop(0.85, 'rgba(200, 210, 222, 0.04)');
      grad.addColorStop(1, 'rgba(15, 23, 38, 0.34)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 64, size);

      bctx.fillStyle = 'rgb(64, 64, 64)';
      bctx.fillRect(x, 0, 8, size);
      bctx.fillStyle = 'rgb(184, 184, 184)';
      bctx.fillRect(x + 8, 0, 12, size);
    }
    // Architectural horizontal floor-slab reveals
    for (let y = 0; y < size; y += 256) {
      ctx.fillStyle = palette.wallAccent;
      ctx.fillRect(0, y, size, 12);
      bctx.fillStyle = 'rgb(52, 52, 52)';
      bctx.fillRect(0, y, size, 12);
      rctx.fillStyle = 'rgb(130, 130, 130)';
      rctx.fillRect(0, y, size, 12);
    }
  } else if (palette.wallStyle === 'wankhede-cladding') {
    // Mumbai contemporary dry-cladding stone/composite modular facade
    for (let y = 0; y < size; y += 128) {
      const offset = ((y / 128) % 2) * 128;
      for (let x = -128; x < size; x += 256) {
        const shade = Math.round((rand() - 0.5) * 18);
        ctx.fillStyle = `rgba(${210 + shade}, ${205 + shade}, ${194 + shade}, 0.72)`;
        ctx.fillRect(x + offset + 3, y + 3, 250, 122);
        ctx.strokeStyle = 'rgba(30, 36, 46, 0.42)';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + offset + 2, y + 2, 252, 124);
        bctx.strokeStyle = 'rgb(56, 56, 56)';
        bctx.lineWidth = 5;
        bctx.strokeRect(x + offset + 2, y + 2, 252, 124);
      }
    }
  } else if (palette.wallStyle === 'chinnaswamy-brick') {
    // Bengaluru exposed terracotta brick masonry courses framed by structural RCC piers
    const brickH = 32;
    const brickW = 96;
    for (let y = 0; y < size; y += brickH) {
      const rowOffset = ((y / brickH) % 2) * (brickW / 2);
      for (let x = -brickW; x < size + brickW; x += brickW) {
        const d = Math.round((rand() - 0.5) * 28);
        ctx.fillStyle = `rgb(${144 + d}, ${74 + Math.round(d * 0.5)}, ${58 + Math.round(d * 0.4)})`;
        ctx.fillRect(x + rowOffset + 3, y + 3, brickW - 6, brickH - 6);
        bctx.fillStyle = 'rgb(168, 168, 168)';
        bctx.fillRect(x + rowOffset + 3, y + 3, brickW - 6, brickH - 6);
      }
      // Mortar joints
      ctx.fillStyle = 'rgba(205, 198, 188, 0.55)';
      ctx.fillRect(0, y, size, 3);
      bctx.fillStyle = 'rgb(72, 72, 72)';
      bctx.fillRect(0, y, size, 3);
    }
    // Exposed concrete structural piers
    for (let x = 0; x < size; x += 256) {
      ctx.fillStyle = palette.wallAccent;
      ctx.fillRect(x, 0, 28, size);
      bctx.fillStyle = 'rgb(208, 208, 208)';
      bctx.fillRect(x, 0, 28, size);
    }
  } else if (palette.wallStyle === 'eden-heritage') {
    // Kolkata heritage plastered off-white masonry with classic Eden green horizontal cornice trim
    for (let y = 0; y < size; y += 256) {
      ctx.fillStyle = palette.wallAccent;
      ctx.fillRect(0, y, size, 26);
      ctx.fillStyle = 'rgba(255, 252, 240, 0.35)';
      ctx.fillRect(0, y + 26, size, 6);
      bctx.fillStyle = 'rgb(188, 188, 188)';
      bctx.fillRect(0, y, size, 26);
    }
    // Vertical colonial pilaster ribs
    for (let x = 0; x < size; x += 128) {
      ctx.fillStyle = 'rgba(30, 42, 34, 0.16)';
      ctx.fillRect(x, 0, 14, size);
      bctx.fillStyle = 'rgb(176, 176, 176)';
      bctx.fillRect(x + 2, 0, 10, size);
    }
  } else {
    // Chepauk Hopkins concrete frame + recessed dark coastal airflow louvers
    for (let x = 0; x < size; x += 128) {
      ctx.fillStyle = '#c8d0d8';
      ctx.fillRect(x, 0, 24, size);
      bctx.fillStyle = 'rgb(202, 202, 202)';
      bctx.fillRect(x, 0, 24, size);

      // Louvered coastal ventilation slats between structural piers
      for (let y = 16; y < size; y += 24) {
        ctx.fillStyle = palette.wallAccent;
        ctx.fillRect(x + 26, y, 98, 10);
        ctx.fillStyle = 'rgba(235, 242, 248, 0.28)';
        ctx.fillRect(x + 26, y + 10, 98, 4);
        bctx.fillStyle = 'rgb(62, 62, 62)';
        bctx.fillRect(x + 26, y, 98, 10);
      }
    }
  }

  // Subtle exterior plaster/stone grain
  for (let i = 0; i < 16000; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 1);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 1);
  bumpMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(bumpCanvas, 3.0, 3, 1, true);

  // Architectural wall cavity AO (fluted ribs, brick mortar, louvers, pilasters)
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const actx = aoCanvas.getContext('2d')!;
  actx.fillStyle = 'rgb(248, 248, 248)';
  actx.fillRect(0, 0, size, size);
  if (palette.wallStyle === 'motera-fluted') {
    for (let x = 0; x < size; x += 64) {
      actx.fillStyle = 'rgb(156, 156, 156)';
      actx.fillRect(x, 0, 10, size);
    }
    for (let y = 0; y < size; y += 256) {
      actx.fillStyle = 'rgb(138, 138, 138)';
      actx.fillRect(0, y, size, 16);
    }
  } else if (palette.wallStyle === 'wankhede-cladding') {
    for (let y = 0; y < size; y += 128) {
      const offset = ((y / 128) % 2) * 128;
      for (let x = -128; x < size; x += 256) {
        actx.strokeStyle = 'rgb(148, 148, 148)';
        actx.lineWidth = 6;
        actx.strokeRect(x + offset + 2, y + 2, 252, 124);
      }
    }
  } else if (palette.wallStyle === 'chinnaswamy-brick') {
    for (let y = 0; y < size; y += 32) {
      actx.fillStyle = 'rgb(176, 176, 176)';
      actx.fillRect(0, y, size, 4);
    }
    for (let x = 0; x < size; x += 256) {
      actx.fillStyle = 'rgb(196, 196, 196)';
      actx.fillRect(x - 4, 0, 36, size);
    }
  } else if (palette.wallStyle === 'eden-heritage') {
    for (let y = 0; y < size; y += 256) {
      actx.fillStyle = 'rgb(162, 162, 162)';
      actx.fillRect(0, y + 24, size, 14);
    }
    for (let x = 0; x < size; x += 128) {
      actx.fillStyle = 'rgb(184, 184, 184)';
      actx.fillRect(x - 3, 0, 18, size);
    }
  } else {
    for (let x = 0; x < size; x += 128) {
      for (let y = 16; y < size; y += 24) {
        actx.fillStyle = 'rgb(122, 122, 122)';
        actx.fillRect(x + 26, y, 98, 11);
      }
    }
  }
  const aoMap = aoCanvasToTexture(aoCanvas, 3, 1, true);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
      bumpMap.dispose();
    },
  };
}

function buildFasciaCladdingPBR(palette: VenueMaterialPalette): ConcreteBowlPBR {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Sleek brushed architectural metal/composite mid-tier fascia
  ctx.fillStyle = palette.fasciaBase;
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(104, 104, 104)'; // metallic sheen ~0.40 roughness
  rctx.fillRect(0, 0, size, size);
  bctx.fillStyle = 'rgb(128, 128, 128)';
  bctx.fillRect(0, 0, size, size);

  // Horizontal brushed aluminum sheen lines
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(0, y, size, 2);
  }

  // Crisp composite panel seams
  for (let x = 0; x < size; x += 128) {
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(x, 0, 3, size);
    bctx.fillStyle = 'rgb(58, 58, 58)';
    bctx.fillRect(x, 0, 3, size);
  }

  // Top & bottom architectural trim accent band
  ctx.fillStyle = palette.fasciaTrim;
  ctx.fillRect(0, 12, size, 16);
  ctx.fillRect(0, size - 28, size, 16);
  rctx.fillStyle = 'rgb(76, 76, 76)';
  rctx.fillRect(0, 12, size, 16);
  rctx.fillRect(0, size - 28, size, 16);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(18, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(18, 1);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(18, 1);
  bumpMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(bumpCanvas, 2.2, 18, 1, true);

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const actx = aoCanvas.getContext('2d')!;
  actx.fillStyle = 'rgb(250, 250, 250)';
  actx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 128) {
    actx.fillStyle = 'rgb(154, 154, 154)';
    actx.fillRect(x - 1, 0, 6, size);
  }
  const topBotAO = actx.createLinearGradient(0, 0, 0, 32);
  topBotAO.addColorStop(0, 'rgb(150, 150, 150)');
  topBotAO.addColorStop(1, 'rgb(250, 250, 250)');
  actx.fillStyle = topBotAO;
  actx.fillRect(0, 0, size, 32);
  const aoMap = aoCanvasToTexture(aoCanvas, 18, 1, true);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
      bumpMap.dispose();
    },
  };
}

function synthesizeVenuePalette(venue: VenueConfig): VenueMaterialPalette {
  const styles: VenueMaterialPalette['wallStyle'][] = [
    'wankhede-cladding',
    'chinnaswamy-brick',
    'eden-heritage',
    'chepauk-louver',
    'motera-fluted',
  ];
  let hash = 5381;
  for (let i = 0; i < venue.venueId.length; i++) {
    hash = ((hash << 5) + hash + venue.venueId.charCodeAt(i)) >>> 0;
  }
  const style =
    venue.roofStyle === 'chinnaswamy-solar-truss'
      ? 'chinnaswamy-brick'
      : venue.roofStyle === 'chepauk-hopkins-arch'
        ? 'chepauk-louver'
        : venue.roofStyle === 'eden-cantilever-cauldron'
          ? 'eden-heritage'
          : styles[hash % styles.length];

  const primary = new THREE.Color(venue.seatPalette.primary || '#1e40af');
  const secondary = new THREE.Color(venue.seatPalette.secondary || '#ea580c');
  const wallCol = new THREE.Color('#c9c5bc').lerp(primary, 0.14);
  const fasciaCol = new THREE.Color('#343c48').lerp(primary, 0.22);

  return {
    floorBase: '#7c828b',
    floorRgb: [122, 128, 136],
    floorTintDark: 'rgba(18, 24, 34, 0.16)',
    wallStyle: style,
    wallBase: `#${wallCol.getHexString()}`,
    wallAccent: `#${secondary.clone().multiplyScalar(0.55).getHexString()}`,
    fasciaBase: `#${fasciaCol.getHexString()}`,
    fasciaTrim: `#${secondary.getHexString()}`,
  };
}

/**
 * Generates 3 completely distinct architectural PBR texture sets per stadium:
 * 1. floor  -> Stepped concrete seating terraces & treads (horizontal anti-slip broomed concrete)
 * 2. wall   -> Exterior podium & structural facade walls (fluted concrete / dry cladding / brick / heritage / louvers)
 * 3. fascia -> Mid-tier corporate & hospitality ring walls (brushed composite metal cladding)
 *
 * Accepts either a venueId string or full VenueConfig so any newly added stadium automatically
 * receives its own unique material palette without ever cloning Narendra Modi Stadium.
 */
export function createVenueArchitecturePBR(
  venueOrId: VenueConfig | string
): VenueArchitecturePBR {
  const venueId = typeof venueOrId === 'string' ? venueOrId : venueOrId.venueId;
  const palette =
    (typeof venueOrId !== 'string' && venueOrId.materialProfile) ||
    VENUE_MATERIAL_PALETTES[venueId] ||
    (typeof venueOrId !== 'string'
      ? synthesizeVenuePalette(venueOrId)
      : VENUE_MATERIAL_PALETTES['wankhede-stadium-mumbai']);
  let seed = 10007;
  for (let i = 0; i < venueId.length; i++) {
    seed = (seed * 31 + venueId.charCodeAt(i)) % 999983;
  }
  const floor = buildFloorPBR(palette, seed);
  const wall = buildWallFacadePBR(palette, seed);
  const fascia = buildFasciaCladdingPBR(palette);
  return {
    floor,
    wall,
    fascia,
    dispose: () => {
      floor.dispose();
      wall.dispose();
      fascia.dispose();
    },
  };
}

/**
 * High-resolution architectural precast stadium terrace & riser PBR texture set (1024x1024).
 * Designed for seamless tiling over GLB stepped seating bowls (already UV-mapped u=0..24, v=0..1).
 * Includes modular slab expansion joints, broomed anti-slip tread grooves, foot-traffic patina,
 * fine mineral aggregate grain, roughness variation (0.74-0.94), and physical bump detail.
 */
export function createStandTerracePBR(): ConcreteBowlPBR {
  const size = 1024;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Deterministic PRNG for organic mineral aggregate & patina
  let seed = 48271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Base architectural poured concrete (bright natural precast concrete, never flat plastic)
  ctx.fillStyle = '#7e8691';
  ctx.fillRect(0, 0, size, size);

  // Base roughness around 0.84 (rgb 214)
  rctx.fillStyle = 'rgb(214, 214, 214)';
  rctx.fillRect(0, 0, size, size);

  bctx.fillStyle = 'rgb(128, 128, 128)';
  bctx.fillRect(0, 0, size, size);

  // 1. Modular precast concrete slab tonal variation (4 slabs across x 4 bands vertically)
  const slabCols = 4;
  const slabRows = 4;
  const slabW = size / slabCols;
  const slabH = size / slabRows;
  for (let sy = 0; sy < slabRows; sy++) {
    for (let sx = 0; sx < slabCols; sx++) {
      const shadeDelta = Math.round((rand() - 0.5) * 18);
      const r = 122 + shadeDelta;
      const g = 129 + shadeDelta;
      const b = 138 + shadeDelta;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.58)`;
      ctx.fillRect(sx * slabW, sy * slabH, slabW, slabH);

      const roughDelta = Math.round((rand() - 0.5) * 18);
      const rv = 212 + roughDelta;
      rctx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      rctx.fillRect(sx * slabW, sy * slabH, slabW, slabH);
    }
  }

  // 2. Soft mottled concrete curing clouds & foot-traffic weathering patches
  for (let i = 0; i < 140; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 28 + rand() * 88;
    const isDark = rand() > 0.45;
    const grad = ctx.createRadialGradient(px, py, 2, px, py, rad);
    grad.addColorStop(
      0,
      isDark ? 'rgba(30, 36, 46, 0.14)' : 'rgba(182, 192, 204, 0.10)'
    );
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();

    // Worn walkway patches are slightly smoother (lower roughness)
    if (isDark) {
      const rGrad = rctx.createRadialGradient(px, py, 2, px, py, rad);
      rGrad.addColorStop(0, 'rgba(186, 186, 186, 0.35)');
      rGrad.addColorStop(1, 'rgba(214, 214, 214, 0)');
      rctx.fillStyle = rGrad;
      rctx.beginPath();
      rctx.arc(px, py, rad, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  // 3. Horizontal broomed concrete anti-slip traction lines & subtle step tread banding
  for (let y = 0; y < size; y += 64) {
    // Riser shadow base
    ctx.fillStyle = 'rgba(15, 20, 30, 0.24)';
    ctx.fillRect(0, y, size, 5);
    bctx.fillStyle = 'rgb(86, 86, 86)';
    bctx.fillRect(0, y, size, 4);

    // Light-catching concrete step nosing bevel
    ctx.fillStyle = 'rgba(218, 226, 236, 0.14)';
    ctx.fillRect(0, y + 5, size, 3);
    bctx.fillStyle = 'rgb(168, 168, 168)';
    bctx.fillRect(0, y + 5, size, 3);

    // Fine anti-slip broom grooves along each tread
    for (let g = 14; g < 58; g += 6) {
      ctx.fillStyle = 'rgba(20, 26, 36, 0.05)';
      ctx.fillRect(0, y + g, size, 1.5);
      bctx.fillStyle = 'rgb(112, 112, 112)';
      bctx.fillRect(0, y + g, size, 1.5);
    }
  }

  // 4. Crisp vertical precast expansion joints & formwork tie-rod dimples
  for (let x = 0; x < size; x += slabW) {
    ctx.fillStyle = 'rgba(15, 20, 30, 0.36)';
    ctx.fillRect(x, 0, 3, size);
    ctx.fillStyle = 'rgba(205, 214, 224, 0.12)';
    ctx.fillRect(x + 3, 0, 2, size);

    bctx.fillStyle = 'rgb(64, 64, 64)';
    bctx.fillRect(x, 0, 3, size);
    bctx.fillStyle = 'rgb(154, 154, 154)';
    bctx.fillRect(x + 3, 0, 2, size);

    rctx.fillStyle = 'rgb(242, 242, 242)';
    rctx.fillRect(x, 0, 4, size);

    // Subtle formwork tie holes
    for (let y = 32; y < size; y += 128) {
      ctx.fillStyle = 'rgba(18, 24, 34, 0.28)';
      ctx.beginPath();
      ctx.arc(x + 28, y, 2.5, 0, Math.PI * 2);
      ctx.arc(x + slabW - 28, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 5. Dense multi-scale mineral aggregate grain & micro-pores
  for (let i = 0; i < 32000; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const gs = rand() > 0.85 ? 2.5 : 1.4;
    const light = rand() > 0.52;
    ctx.fillStyle = light
      ? 'rgba(225, 232, 240, 0.085)'
      : 'rgba(16, 22, 32, 0.11)';
    ctx.fillRect(gx, gy, gs, gs);

    const bv = light ? 142 + Math.floor(rand() * 34) : 84 + Math.floor(rand() * 36);
    bctx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
    bctx.fillRect(gx, gy, gs, gs);

    if (i < 16000) {
      const rv = 192 + Math.floor(rand() * 48); // 0.75..0.94
      rctx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      rctx.fillRect(gx, gy, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 4);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 4);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 4);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  const normalMap = heightCanvasToNormalTexture(bumpCanvas, 2.2, 2, 4, true);

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const actx = aoCanvas.getContext('2d')!;
  actx.fillStyle = 'rgb(245, 245, 245)';
  actx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 64) {
    actx.fillStyle = 'rgb(164, 164, 164)';
    actx.fillRect(0, y, size, 8);
  }
  const aoMap = aoCanvasToTexture(aoCanvas, 2, 4, true);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
      bumpMap.dispose();
    },
  };
}

export interface PtfeMembranePBR {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Photorealistic mowed Bermuda stadium outfield PBR set (2048x2048 albedo + 1024 data maps).
 * Replaces stark pinwheel radial wedges with soft-feathered parallel cylinder-mower passes,
 * secondary cross-mow sheen, multi-octave organic chlorophyll/moisture noise, subtle
 * bowler/fielder match-wear zones, fine directional blade grain, Sobel normalMap, and aoMap.
 */
export function createOutfieldGrassPBR(): OutfieldGrassPBR {
  // Right-sized for low-RAM devices (Cycle 2 GLSL shaders supply infinite world-space micro-blade detail)
  const size = 1024;
  const dataSize = 512;
  const cx = size / 2;
  const cy = size / 2;
  const dcx = dataSize / 2;
  const dcy = dataSize / 2;
  const rand = makeSeededRand(7331);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = dataSize;
  roughCanvas.height = dataSize;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = dataSize;
  heightCanvas.height = dataSize;
  const hctx = heightCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = dataSize;
  aoCanvas.height = dataSize;
  const actx = aoCanvas.getContext('2d')!;

  // Authentic stadium Bermuda turf base (muted natural olive-emerald, never neon)
  ctx.fillStyle = '#2d5e31';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(218, 218, 218)'; // ~0.855 base roughness
  rctx.fillRect(0, 0, dataSize, dataSize);
  hctx.fillStyle = 'rgb(128, 128, 128)';
  hctx.fillRect(0, 0, dataSize, dataSize);
  actx.fillStyle = 'rgb(252, 252, 252)';
  actx.fillRect(0, 0, dataSize, dataSize);

  // 1. Soft-feathered primary North-South cylinder-mower bands (~24 passes across oval)
  const stripeCount = 24;
  const stripeW = size / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const x0 = i * stripeW;
    const isLight = i % 2 === 0;
    const grad = ctx.createLinearGradient(x0, 0, x0 + stripeW, 0);
    if (isLight) {
      grad.addColorStop(0.0, 'rgba(92, 146, 78, 0.02)');
      grad.addColorStop(0.14, 'rgba(104, 158, 86, 0.13)');
      grad.addColorStop(0.86, 'rgba(104, 158, 86, 0.13)');
      grad.addColorStop(1.0, 'rgba(92, 146, 78, 0.02)');
    } else {
      grad.addColorStop(0.0, 'rgba(22, 52, 26, 0.02)');
      grad.addColorStop(0.14, 'rgba(18, 48, 24, 0.14)');
      grad.addColorStop(0.86, 'rgba(18, 48, 24, 0.14)');
      grad.addColorStop(1.0, 'rgba(22, 52, 26, 0.02)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, stripeW, size);

    // Subtle blade-lay specular roughness shift (0.80 vs 0.90)
    const rx0 = i * (dataSize / stripeCount);
    const rw = dataSize / stripeCount;
    const rGrad = rctx.createLinearGradient(rx0, 0, rx0 + rw, 0);
    const rv = isLight ? 204 : 230;
    rGrad.addColorStop(0.0, 'rgba(218,218,218,0)');
    rGrad.addColorStop(0.15, `rgba(${rv},${rv},${rv},0.9)`);
    rGrad.addColorStop(0.85, `rgba(${rv},${rv},${rv},0.9)`);
    rGrad.addColorStop(1.0, 'rgba(218,218,218,0)');
    rctx.fillStyle = rGrad;
    rctx.fillRect(rx0, 0, rw, dataSize);
  }

  // 2. Very subtle East-West secondary cross-mow pass (authentic groundsman checkerboard sheen)
  const crossCount = 22;
  const crossH = size / crossCount;
  for (let j = 0; j < crossCount; j++) {
    const y0 = j * crossH;
    const isLight = j % 2 === 0;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + crossH);
    if (isLight) {
      grad.addColorStop(0, 'rgba(116, 162, 92, 0.0)');
      grad.addColorStop(0.2, 'rgba(116, 162, 92, 0.045)');
      grad.addColorStop(0.8, 'rgba(116, 162, 92, 0.045)');
      grad.addColorStop(1, 'rgba(116, 162, 92, 0.0)');
    } else {
      grad.addColorStop(0, 'rgba(18, 44, 22, 0.0)');
      grad.addColorStop(0.2, 'rgba(18, 44, 22, 0.045)');
      grad.addColorStop(0.8, 'rgba(18, 44, 22, 0.045)');
      grad.addColorStop(1, 'rgba(18, 44, 22, 0.0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, size, crossH);
  }

  // 3. Faint concentric outfield maintenance contour pass
  for (let r = 360; r < size * 0.49; r += 112) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(118, 168, 96, 0.032)';
    ctx.lineWidth = 42;
    ctx.stroke();
  }

  // 4. Multi-octave organic chlorophyll & soil moisture variation (macro + meso)
  for (let i = 0; i < 220; i++) {
    const isMacro = i < 70;
    const px = rand() * size;
    const py = rand() * size;
    const rad = isMacro ? 95 + rand() * 145 : 26 + rand() * 52;
    const tone = i % 3;
    const grad = ctx.createRadialGradient(px, py, rad * 0.08, px, py, rad);
    if (tone === 0) {
      grad.addColorStop(0, isMacro ? 'rgba(64, 96, 38, 0.11)' : 'rgba(72, 108, 44, 0.08)');
    } else if (tone === 1) {
      grad.addColorStop(0, isMacro ? 'rgba(20, 52, 26, 0.11)' : 'rgba(18, 48, 24, 0.09)');
    } else {
      grad.addColorStop(0, isMacro ? 'rgba(84, 114, 52, 0.075)' : 'rgba(92, 118, 56, 0.065)');
    }
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Subtle match-wear zones: bowler run-up corridors & faint fielder ring patrol paths
  for (const dir of [-1, 1]) {
    const wy = cy + dir * 245;
    const wear = ctx.createRadialGradient(cx, wy, 10, cx, wy, 92);
    wear.addColorStop(0, 'rgba(108, 98, 54, 0.16)');
    wear.addColorStop(0.55, 'rgba(92, 96, 48, 0.07)');
    wear.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = wear;
    ctx.beginPath();
    ctx.ellipse(cx, wy, 44, 110, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.21, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(104, 100, 54, 0.055)';
  ctx.lineWidth = 34;
  ctx.stroke();

  // 6. Fine directional micro-blade grain across albedo, roughness & Sobel height
  for (let i = 0; i < 70000; i++) {
    const u = rand();
    const v = rand();
    const x = u * size;
    const y = v * size;
    const bright = rand() > 0.5;
    const len = 2 + rand() * 3.5;
    ctx.fillStyle = bright
      ? 'rgba(128, 174, 96, 0.08)'
      : 'rgba(14, 34, 16, 0.10)';
    ctx.fillRect(x, y, 1.3, len);

    if (i < 55000) {
      const dx = u * dataSize;
      const dy = v * dataSize;
      const rv = 199 + Math.floor(rand() * 41); // 0.78..0.94
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(dx, dy, 1.6, 2.2);

      const hv = bright ? 130 + Math.floor(rand() * 14) : 114 + Math.floor(rand() * 14);
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hctx.fillRect(dx, dy, 1.0, 1.2);
    }
  }

  // 7. Subtle outfield perimeter contact darkening & central square grounding AO
  const rimAO = actx.createRadialGradient(dcx, dcy, dataSize * 0.42, dcx, dcy, dataSize * 0.505);
  rimAO.addColorStop(0, 'rgba(255, 255, 255, 0)');
  rimAO.addColorStop(0.75, 'rgba(180, 180, 180, 0.35)');
  rimAO.addColorStop(1, 'rgba(92, 92, 92, 0.78)');
  actx.fillStyle = rimAO;
  actx.fillRect(0, 0, dataSize, dataSize);

  const rimTint = ctx.createRadialGradient(cx, cy, size * 0.41, cx, cy, size * 0.51);
  rimTint.addColorStop(0, 'rgba(0,0,0,0)');
  rimTint.addColorStop(1, 'rgba(10, 26, 14, 0.24)');
  ctx.fillStyle = rimTint;
  ctx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(heightCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 0.75, 1, 1, false);
  const aoMap = aoCanvasToTexture(aoCanvas, 1, 1, false);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Cohesive 11-pitch central square table (34.5m x 22.8m) PBR texture set.
 * Replaces flat untextured green strips with feathered turf borders, 10 mown practice
 * strips, subtle faded practice crease remnants, footmarks, thatch grain & normal map.
 */
export function createPitchSquarePBR(): PitchSquarePBR {
  const size = 512;
  const rand = makeSeededRand(9941);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  // Base square turf (slightly lighter & shorter-mown than outfield Bermuda)
  ctx.fillStyle = '#486e37';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(214, 214, 214)'; // ~0.84
  rctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(128, 128, 128)';
  hctx.fillRect(0, 0, size, size);

  // 11 parallel North-South strip lanes inside the 34.5m table
  const laneCount = 11;
  const laneW = (size * 0.96) / laneCount;
  const startX = size * 0.02;
  const stripTop = size * 0.06;
  const stripH = size * 0.88;

  for (let i = 0; i < laneCount; i++) {
    const x = startX + i * laneW;
    const isCenter = i === 5;
    const alt = i % 2 === 0;

    // Subtle rolled practice pitch base (slightly warmer clay-green)
    ctx.fillStyle = isCenter
      ? '#6b7e49'
      : alt
        ? '#52783e'
        : '#5e8446';
    ctx.fillRect(x + 6, stripTop, laneW - 12, stripH);

    // Subtle edge blend between each lane
    const eGrad = ctx.createLinearGradient(x, 0, x + laneW, 0);
    eGrad.addColorStop(0, 'rgba(38, 66, 28, 0.35)');
    eGrad.addColorStop(0.16, 'rgba(0, 0, 0, 0)');
    eGrad.addColorStop(0.84, 'rgba(0, 0, 0, 0)');
    eGrad.addColorStop(1, 'rgba(38, 66, 28, 0.35)');
    ctx.fillStyle = eGrad;
    ctx.fillRect(x, stripTop, laneW, stripH);

    // Compacted turf roughness on practice strips (0.78 center vs 0.88 edges)
    rctx.fillStyle = alt ? 'rgb(200, 200, 200)' : 'rgb(212, 212, 212)';
    rctx.fillRect(x + 8, stripTop, laneW - 16, stripH);

    // Subtle heavy-roller sheen lines
    hctx.fillStyle = 'rgb(118, 118, 118)';
    hctx.fillRect(x + 8, stripTop, laneW - 16, stripH);

    if (!isCenter) {
      // Faint dried clay patch & faded practice crease remnants at both ends
      for (const cyPos of [stripTop + 54, stripTop + stripH - 54]) {
        const wGrad = ctx.createRadialGradient(
          x + laneW * 0.5,
          cyPos,
          4,
          x + laneW * 0.5,
          cyPos,
          laneW * 0.48
        );
        wGrad.addColorStop(0, 'rgba(138, 122, 82, 0.30)');
        wGrad.addColorStop(1, 'rgba(138, 122, 82, 0)');
        ctx.fillStyle = wGrad;
        ctx.fillRect(x, cyPos - 44, laneW, 88);

        ctx.fillStyle = 'rgba(225, 224, 210, 0.16)';
        ctx.fillRect(x + 14, cyPos, laneW - 28, 3);

        rctx.fillStyle = 'rgb(232, 232, 232)';
        rctx.beginPath();
        rctx.arc(x + laneW * 0.5, cyPos, 18, 0, Math.PI * 2);
        rctx.fill();
      }
    }
  }

  // Clay-loam thatch & mown turf micro-grain
  for (let i = 0; i < 32000; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const light = rand() > 0.5;
    ctx.fillStyle = light
      ? 'rgba(164, 178, 118, 0.10)'
      : 'rgba(26, 44, 20, 0.12)';
    ctx.fillRect(gx, gy, 1.8, 3.5);

    const hv = light ? 140 + Math.floor(rand() * 34) : 92 + Math.floor(rand() * 30);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(gx, gy, 1.8, 3);

    if (i < 16000) {
      const rv = 198 + Math.floor(rand() * 34);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(gx, gy, 2, 2);
    }
  }

  // Softly feather the outer 36px alpha border so the square merges seamlessly into the outfield
  ctx.globalCompositeOperation = 'destination-in';
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;
  const feather = 36;
  for (let y = 0; y < size; y++) {
    const fy = Math.min(y, size - 1 - y);
    const ay = fy >= feather ? 1 : fy / feather;
    for (let x = 0; x < size; x++) {
      const fx = Math.min(x, size - 1 - x);
      const ax = fx >= feather ? 1 : fx / feather;
      const a = Math.min(ax, ay);
      d[(y * size + x) * 4 + 3] = Math.round(a * a * (3 - 2 * a) * 255);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.putImageData(imgData, 0, 0);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.0, 1, 1, false);

  return {
    map,
    roughnessMap,
    normalMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
    },
  };
}

export function createPrecastConcretePBR(withOverhangAO = false): ConcreteBowlPBR {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Architectural precast concrete base
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = 'rgb(128, 128, 128)';
  bctx.fillRect(0, 0, size, size);

  // Subtle formwork panel joints (vertical + horizontal)
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.lineWidth = 2;
  bctx.strokeStyle = 'rgb(88, 88, 88)';
  bctx.lineWidth = 2;
  for (let x = 0; x <= size; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(x, 0);
    bctx.lineTo(x, size);
    bctx.stroke();
  }

  // Horizontal stepped riser shadow crevices
  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = 'rgba(10, 15, 28, 0.36)';
    ctx.fillRect(0, y, size, 6);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.fillRect(0, y + 6, size, 2.5);

    bctx.fillStyle = 'rgb(76, 76, 76)';
    bctx.fillRect(0, y, size, 5);
    bctx.fillStyle = 'rgb(168, 168, 168)';
    bctx.fillRect(0, y + 5, size, 3);
  }

  // Fine aggregate concrete bump noise
  for (let i = 0; i < 6000; i++) {
    const x = Math.abs((Math.sin(i * 41.3) * 19283.7) % 1) * size;
    const y = Math.abs((Math.sin(i * 17.9) * 19283.7) % 1) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 2, 2);

    const bv = 104 + (i % 48);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  // Darkened ambient occlusion shading beneath the 76-box corporate overhang (upper rows of Lower Bowl)
  if (withOverhangAO) {
    const aoGrad = ctx.createLinearGradient(0, size * 0.58, 0, size);
    aoGrad.addColorStop(0, 'rgba(5, 10, 20, 0)');
    aoGrad.addColorStop(0.55, 'rgba(5, 10, 20, 0.34)');
    aoGrad.addColorStop(1, 'rgba(5, 10, 20, 0.56)');
    ctx.fillStyle = aoGrad;
    ctx.fillRect(0, size * 0.58, size, size * 0.42);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(24, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(24, 1);
  bumpMap.colorSpace = THREE.NoColorSpace;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = 'rgb(220, 220, 220)';
  rctx.fillRect(0, 0, size, size);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(24, 1);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(bumpCanvas, 2.2, 24, 1, true);

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const actx = aoCanvas.getContext('2d')!;
  actx.fillStyle = 'rgb(248, 248, 248)';
  actx.fillRect(0, 0, size, size);
  if (withOverhangAO) {
    const aoGrad = actx.createLinearGradient(0, size * 0.55, 0, size);
    aoGrad.addColorStop(0, 'rgb(248, 248, 248)');
    aoGrad.addColorStop(1, 'rgb(112, 112, 112)');
    actx.fillStyle = aoGrad;
    actx.fillRect(0, size * 0.55, size, size * 0.45);
  }
  const aoMap = aoCanvasToTexture(aoCanvas, 24, 1, true);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
      bumpMap.dispose();
    },
  };
}

export function createPtfeFabricPBR(): PtfeMembranePBR {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Warm ivory PTFE fiberglass membrane (#F8FAFC base)
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = 'rgb(128, 128, 128)';
  bctx.fillRect(0, 0, size, size);

  // Fine woven architectural PTFE crosshatch
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 1;
  bctx.strokeStyle = 'rgb(142, 142, 142)';
  bctx.lineWidth = 1;
  for (let i = 0; i < size; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(i, 0);
    bctx.lineTo(i, size);
    bctx.stroke();
  }

  // Heat-welded radial tension membrane panel seams
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.34)';
  ctx.lineWidth = 3;
  bctx.strokeStyle = 'rgb(84, 84, 84)';
  bctx.lineWidth = 4;
  for (let y = 0; y < size; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(size, y);
    bctx.stroke();
  }

  // Soft pleat-edge tension shading
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, 'rgba(148, 163, 184, 0.20)');
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.24)');
  grad.addColorStop(1, 'rgba(148, 163, 184, 0.20)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.colorSpace = THREE.NoColorSpace;

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Detailed rolled-clay central match pitch strip (20.12m x 3.05m) PBR set.
 * Includes heavy-roller compacted sheen in the center corridor (roughness ~0.65),
 * straw/thatch fibers, micro-desiccation hairline cracks, rough bowler delivery
 * footmark clusters (roughness ~0.93), dusty batting block-holes & Sobel normal map.
 */
export function createMatchPitchPBR(): MatchPitchPBR {
  const w = 512;
  const h = 1024;
  const rand = makeSeededRand(31337);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = w;
  heightCanvas.height = h;
  const hctx = heightCanvas.getContext('2d')!;

  // Base rolled clay corridor (slightly cooler/darker grassy-clay fringes, warm compacted center)
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, '#96875c');
  grad.addColorStop(0.10, '#b39b70');
  grad.addColorStop(0.5, '#cbb78f');
  grad.addColorStop(0.90, '#b39b70');
  grad.addColorStop(1.0, '#96875c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Heavy-roller sheen: center corridor smoother (~0.65), grassy fringes rougher (~0.88)
  const rGrad = rctx.createLinearGradient(0, 0, w, 0);
  rGrad.addColorStop(0.0, 'rgb(226, 226, 226)');
  rGrad.addColorStop(0.16, 'rgb(186, 186, 186)');
  rGrad.addColorStop(0.5, 'rgb(166, 166, 166)');
  rGrad.addColorStop(0.84, 'rgb(186, 186, 186)');
  rGrad.addColorStop(1.0, 'rgb(226, 226, 226)');
  rctx.fillStyle = rGrad;
  rctx.fillRect(0, 0, w, h);

  hctx.fillStyle = 'rgb(128, 128, 128)';
  hctx.fillRect(0, 0, w, h);

  // Subtle green grass-root tufts along pitch edges
  for (let i = 0; i < 1800; i++) {
    const side = i % 2 === 0 ? rand() * 52 : w - rand() * 52;
    const py = rand() * h;
    ctx.fillStyle = 'rgba(76, 108, 48, 0.24)';
    ctx.fillRect(side, py, 2.5, 5);
  }

  // Pressed straw/dead-grass thatch fibers & fine mineral loam speckle
  for (let i = 0; i < 12000; i++) {
    const rx = rand() * w;
    const ry = rand() * h;
    const light = rand() > 0.48;
    ctx.fillStyle = light
      ? 'rgba(244, 232, 200, 0.14)'
      : 'rgba(84, 66, 40, 0.13)';
    ctx.fillRect(rx, ry, 1.8, 5 + rand() * 5);

    const hv = light ? 138 + Math.floor(rand() * 24) : 102 + Math.floor(rand() * 22);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(rx, ry, 2, 4);
  }

  // Fine hairline desiccation micro-cracks across dried clay
  ctx.strokeStyle = 'rgba(82, 64, 38, 0.22)';
  hctx.strokeStyle = 'rgb(76, 76, 76)';
  ctx.lineWidth = 1.2;
  hctx.lineWidth = 1.5;
  for (let c = 0; c < 48; c++) {
    let cxp = 56 + rand() * (w - 112);
    let cyp = 40 + rand() * (h - 80);
    ctx.beginPath();
    hctx.beginPath();
    ctx.moveTo(cxp, cyp);
    hctx.moveTo(cxp, cyp);
    const segs = 3 + Math.floor(rand() * 4);
    for (let s = 0; s < segs; s++) {
      cxp += (rand() - 0.5) * 26;
      cyp += (rand() - 0.5) * 22;
      ctx.lineTo(cxp, cyp);
      hctx.lineTo(cxp, cyp);
    }
    ctx.stroke();
    hctx.stroke();
  }

  // Bowler delivery stride footmarks & dusty batting block-hole wear at both ends
  for (const dir of [-1, 1]) {
    const creaseY = dir === -1 ? 142 : h - 142;

    // Central batting crease dust/scuff
    const batWear = ctx.createRadialGradient(w * 0.5, creaseY + dir * 18, 6, w * 0.5, creaseY + dir * 18, 68);
    batWear.addColorStop(0, 'rgba(92, 70, 42, 0.42)');
    batWear.addColorStop(0.6, 'rgba(118, 92, 56, 0.18)');
    batWear.addColorStop(1, 'rgba(118, 92, 56, 0)');
    ctx.fillStyle = batWear;
    ctx.fillRect(w * 0.5 - 76, creaseY - 60, 152, 156);

    rctx.fillStyle = 'rgb(236, 236, 236)';
    rctx.beginPath();
    rctx.ellipse(w * 0.5, creaseY + dir * 18, 42, 34, 0, 0, Math.PI * 2);
    rctx.fill();

    hctx.fillStyle = 'rgb(88, 88, 88)';
    hctx.beginPath();
    hctx.ellipse(w * 0.5, creaseY + dir * 18, 36, 28, 0, 0, Math.PI * 2);
    hctx.fill();

    // Off-center rough bowler follow-through footmarks (left & right of stumps)
    for (const sideX of [w * 0.31, w * 0.69]) {
      const footY = creaseY - dir * 56;
      const fGrad = ctx.createRadialGradient(sideX, footY, 6, sideX, footY, 54);
      fGrad.addColorStop(0, 'rgba(84, 62, 36, 0.48)');
      fGrad.addColorStop(1, 'rgba(84, 62, 36, 0)');
      ctx.fillStyle = fGrad;
      ctx.fillRect(sideX - 60, footY - 60, 120, 120);

      for (let m = 0; m < 18; m++) {
        const mx = sideX + (rand() - 0.5) * 44;
        const my = footY + (rand() - 0.5) * 64;
        const mr = 3 + rand() * 6;
        hctx.fillStyle = 'rgb(64, 64, 64)';
        hctx.beginPath();
        hctx.arc(mx, my, mr, 0, Math.PI * 2);
        hctx.fill();
        rctx.fillStyle = 'rgb(240, 240, 240)';
        rctx.beginPath();
        rctx.arc(mx, my, mr + 2, 0, Math.PI * 2);
        rctx.fill();
      }
    }
  }

  // Softly feather left/right 12px edges into the surrounding central square
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const sideFeather = 12;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fx = Math.min(x, w - 1 - x);
      if (fx < sideFeather) {
        const t = fx / sideFeather;
        d[(y * w + x) * 4 + 3] = Math.round(t * t * (3 - 2 * t) * 255);
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.8, 1, 1, false);

  return {
    map,
    roughnessMap,
    normalMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
    },
  };
}

export function createMatchPitchTexture(): THREE.CanvasTexture {
  return createMatchPitchPBR().map;
}

/**
 * Dark forest needle-punch synthetic turf perimeter apron PBR (tileable 24x24).
 */
export function createSyntheticApronPBR(): SurfacePBR {
  const size = 512;
  const rand = makeSeededRand(5501);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  ctx.fillStyle = '#1a3826';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(232, 232, 232)';
  rctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(128, 128, 128)';
  hctx.fillRect(0, 0, size, size);

  // Fine woven synthetic turf tufts
  for (let i = 0; i < 18000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const light = rand() > 0.5;
    ctx.fillStyle = light ? 'rgba(54, 102, 68, 0.16)' : 'rgba(10, 22, 16, 0.2)';
    ctx.fillRect(x, y, 2, 2);
    const hv = light ? 148 + Math.floor(rand() * 34) : 92 + Math.floor(rand() * 28);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, 2, 2);
    const rv = 224 + Math.floor(rand() * 22);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);
  }

  // Subtle turf roll seam lines
  for (let y = 0; y < size; y += 128) {
    ctx.fillStyle = 'rgba(8, 18, 12, 0.28)';
    ctx.fillRect(0, y, size, 2);
    hctx.fillStyle = 'rgb(92, 92, 92)';
    hctx.fillRect(0, y, size, 2);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(24, 24);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(24, 24);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.0, 24, 24, true);

  return {
    map,
    roughnessMap,
    normalMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
    },
  };
}

/**
 * Precast concrete perimeter drainage gutter with recessed slotted steel grates (48x2).
 */
export function createDrainageGutterPBR(): SurfacePBR {
  const size = 256;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const actx = aoCanvas.getContext('2d')!;

  ctx.fillStyle = '#55606e';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(212, 212, 212)';
  rctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(148, 148, 148)';
  hctx.fillRect(0, 0, size, size);
  actx.fillStyle = 'rgb(240, 240, 240)';
  actx.fillRect(0, 0, size, size);

  // Slotted dark drainage steel grate down the center
  ctx.fillStyle = '#2c3542';
  ctx.fillRect(0, 72, size, 112);
  rctx.fillStyle = 'rgb(132, 132, 132)';
  rctx.fillRect(0, 72, size, 112);
  for (let x = 0; x < size; x += 16) {
    ctx.fillStyle = '#0d121a';
    ctx.fillRect(x + 4, 84, 8, 88);
    hctx.fillStyle = 'rgb(48, 48, 48)';
    hctx.fillRect(x + 4, 84, 8, 88);
    actx.fillStyle = 'rgb(96, 96, 96)';
    actx.fillRect(x + 4, 84, 8, 88);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(48, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(48, 2);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.8, 48, 2, true);
  const aoMap = aoCanvasToTexture(aoCanvas, 48, 2, true);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
    },
  };
}

/**
 * Matte vinyl/PVC Toblerone boundary sponsor cushion PBR (512x256, non-repeating).
 */
export function createBoundaryCushionPBR(): SurfacePBR {
  const w = 512;
  const h = 256;
  const rand = makeSeededRand(8123);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = w;
  heightCanvas.height = h;
  const hctx = heightCanvas.getContext('2d')!;

  // Crisp broadcast geometric sponsor graphic (neutral white tintable base + navy & crimson bands)
  ctx.fillStyle = '#dce3ec';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#162d59';
  ctx.fillRect(0, 0, w * 0.42, h);
  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.moveTo(w * 0.42, 0);
  ctx.lineTo(w * 0.49, 0);
  ctx.lineTo(w * 0.44, h);
  ctx.lineTo(w * 0.37, h);
  ctx.closePath();
  ctx.fill();

  // Subtle fabric/vinyl bottom ground-contact AO gradient
  const groundAO = ctx.createLinearGradient(0, h * 0.62, 0, h);
  groundAO.addColorStop(0, 'rgba(0,0,0,0)');
  groundAO.addColorStop(1, 'rgba(10,14,22,0.34)');
  ctx.fillStyle = groundAO;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);

  // Subtle stitched cushion panel seams
  rctx.fillStyle = 'rgb(154, 154, 154)'; // ~0.60 matte PVC
  rctx.fillRect(0, 0, w, h);
  hctx.fillStyle = 'rgb(128, 128, 128)';
  hctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  hctx.strokeStyle = 'rgb(88, 88, 88)';
  hctx.lineWidth = 4;
  hctx.strokeRect(8, 8, w - 16, h - 16);

  for (let i = 0; i < 4000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const rv = 136 + Math.floor(rand() * 38); // 0.53..0.68
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);
    const hv = 118 + Math.floor(rand() * 20);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.8, 1, 1, false);

  return {
    map,
    roughnessMap,
    normalMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
    },
  };
}

/**
 * Architectural matte charcoal horizontal louvered sight screen PBR (512x512, 2x2).
 */
export function createSightScreenPBR(): SurfacePBR {
  const size = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const actx = aoCanvas.getContext('2d')!;

  ctx.fillStyle = '#161b24';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(236, 236, 236)'; // ~0.93 matte anti-glare
  rctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(128, 128, 128)';
  hctx.fillRect(0, 0, size, size);
  actx.fillStyle = 'rgb(244, 244, 244)';
  actx.fillRect(0, 0, size, size);

  // Crisp horizontal anti-glare louver slats
  for (let y = 0; y < size; y += 16) {
    ctx.fillStyle = '#0c1017';
    ctx.fillRect(0, y, size, 4);
    ctx.fillStyle = '#1f2633';
    ctx.fillRect(0, y + 4, size, 5);

    hctx.fillStyle = 'rgb(54, 54, 54)';
    hctx.fillRect(0, y, size, 4);
    hctx.fillStyle = 'rgb(184, 184, 184)';
    hctx.fillRect(0, y + 4, size, 8);

    actx.fillStyle = 'rgb(112, 112, 112)';
    actx.fillRect(0, y, size, 5);
  }

  // Subtle vertical framing ribs
  for (let x = 0; x < size; x += 128) {
    ctx.fillStyle = '#0f131b';
    ctx.fillRect(x, 0, 5, size);
    actx.fillStyle = 'rgb(138, 138, 138)';
    actx.fillRect(x, 0, 6, size);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.8, 2, 2, true);
  const aoMap = aoCanvasToTexture(aoCanvas, 2, 2, true);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
    },
  };
}

/**
 * Fine injection-molded UV-stabilized polypropylene pebble micro-grain PBR
 * for stadium seat shells (diffuses floodlight glare naturally).
 */
export function createMoldedSeatPBR(): MoldedSeatPBR {
  const size = 256;
  const rand = makeSeededRand(4049);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  rctx.fillStyle = 'rgb(196, 196, 196)'; // ~0.77 multiplier
  rctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(128, 128, 128)';
  hctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rv = 178 + Math.floor(rand() * 38); // 0.70..0.85
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);

    const hv = 104 + Math.floor(rand() * 48);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, 1.5, 1.5);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.4, 3, 3, true);

  return {
    roughnessMap,
    normalMap,
    dispose: () => {
      roughnessMap.dispose();
      normalMap.dispose();
    },
  };
}

/**
 * Architectural granite/precast interlocking concourse paver PBR (512x512).
 * Replaces flat grey pavers and loud yellow stripes with understated real-world stone.
 */
export function createPavedFootpathPBR(): SurfacePBR {
  const size = 512;
  const rand = makeSeededRand(6221);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const actx = aoCanvas.getContext('2d')!;

  ctx.fillStyle = '#5c636c';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(214, 214, 214)';
  rctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(138, 138, 138)';
  hctx.fillRect(0, 0, size, size);
  actx.fillStyle = 'rgb(248, 248, 248)';
  actx.fillRect(0, 0, size, size);

  const paverW = 64;
  const paverH = 32;
  for (let y = 0; y < size; y += paverH) {
    const offset = ((y / paverH) % 2) * (paverW / 2);
    for (let x = -paverW; x < size + paverW; x += paverW) {
      const d = Math.round((rand() - 0.5) * 16);
      ctx.fillStyle = `rgb(${94 + d}, ${100 + d}, ${108 + d})`;
      ctx.fillRect(x + offset + 2, y + 2, paverW - 4, paverH - 4);
      const rv = 206 + Math.round((rand() - 0.5) * 26);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x + offset + 2, y + 2, paverW - 4, paverH - 4);
      hctx.fillStyle = 'rgb(154, 154, 154)';
      hctx.fillRect(x + offset + 2, y + 2, paverW - 4, paverH - 4);
      actx.strokeStyle = 'rgb(138, 138, 138)';
      actx.lineWidth = 3;
      actx.strokeRect(x + offset + 1, y + 1, paverW - 2, paverH - 2);
    }
  }

  // Subtle architectural stone grit
  for (let i = 0; i < 12000; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const light = rand() > 0.5;
    ctx.fillStyle = light ? 'rgba(220,226,234,0.05)' : 'rgba(18,22,28,0.07)';
    ctx.fillRect(gx, gy, 2, 2);
    const hv = light ? 162 : 112;
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(gx, gy, 1.5, 1.5);
  }

  // Understated muted stone/ochre tactile curb edging (no loud neon yellow stripe)
  ctx.fillStyle = 'rgba(196, 174, 128, 0.42)';
  ctx.fillRect(0, 6, size, 8);
  ctx.fillRect(0, size - 14, size, 8);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.2, 1, 1, true);
  const aoMap = aoCanvasToTexture(aoCanvas, 1, 1, true);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
    },
  };
}

/**
 * Brushed/galvanized structural steel PBR (roughnessMap + normalMap)
 * for Y-columns, trusses, piers, and floodlight masts.
 */
export function createStructuralSteelPBR(): MoldedSeatPBR {
  const size = 256;
  const rand = makeSeededRand(7177);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  rctx.fillStyle = 'rgb(112, 112, 112)';
  rctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(128, 128, 128)';
  hctx.fillRect(0, 0, size, size);

  // Brushed directional grain & panel weld seams
  for (let y = 0; y < size; y += 2) {
    const d = Math.round((rand() - 0.5) * 28);
    const rv = Math.max(76, Math.min(168, 112 + d));
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(0, y, size, 2);
    const hv = 128 + Math.round((rand() - 0.5) * 20);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(0, y, size, 1.5);
  }
  for (let y = 0; y < size; y += 64) {
    hctx.fillStyle = 'rgb(92, 92, 92)';
    hctx.fillRect(0, y, size, 3);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 4);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.6, 2, 4, true);

  return {
    roughnessMap,
    normalMap,
    dispose: () => {
      roughnessMap.dispose();
      normalMap.dispose();
    },
  };
}

/**
 * Full PBR roof membrane / corrugated aluminum-steel sheet set (512x512).
 */
export function createRoofCanopyPBR(isMetalRoof: boolean): SurfacePBR {
  const size = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const actx = aoCanvas.getContext('2d')!;

  if (isMetalRoof) {
    ctx.fillStyle = '#9aa5b1';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = 'rgb(138, 138, 138)';
    rctx.fillRect(0, 0, size, size);
    hctx.fillStyle = 'rgb(128, 128, 128)';
    hctx.fillRect(0, 0, size, size);
    actx.fillStyle = 'rgb(246, 246, 246)';
    actx.fillRect(0, 0, size, size);

    for (let x = 0; x < size; x += 16) {
      const high = x % 32 === 0;
      ctx.fillStyle = high ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)';
      ctx.fillRect(x, 0, 8, size);
      hctx.fillStyle = high ? 'rgb(184, 184, 184)' : 'rgb(84, 84, 84)';
      hctx.fillRect(x, 0, 8, size);
      if (!high) {
        actx.fillStyle = 'rgb(198, 198, 198)';
        actx.fillRect(x, 0, 8, size);
      }
    }
    for (let y = 0; y < size; y += 128) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(0, y, size, 4);
      hctx.fillStyle = 'rgb(62, 62, 62)';
      hctx.fillRect(0, y, size, 5);
      actx.fillStyle = 'rgb(142, 142, 142)';
      actx.fillRect(0, y, size, 8);
    }
  } else {
    // Satin architectural PTFE fiberglass tensioned membrane with radial cable seams
    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0.0, '#b7c2d0');
    grad.addColorStop(0.14, '#d1dae5');
    grad.addColorStop(0.5, '#dde5ee');
    grad.addColorStop(0.86, '#d1dae5');
    grad.addColorStop(1.0, '#b7c2d0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    rctx.fillStyle = 'rgb(168, 168, 168)'; // ~0.66 satin woven PTFE
    rctx.fillRect(0, 0, size, size);
    hctx.fillStyle = 'rgb(128, 128, 128)';
    hctx.fillRect(0, 0, size, size);
    actx.fillStyle = 'rgb(248, 248, 248)';
    actx.fillRect(0, 0, size, size);

    // Fine fiberglass weave
    for (let i = 0; i < size; i += 8) {
      hctx.fillStyle = i % 16 === 0 ? 'rgb(138, 138, 138)' : 'rgb(118, 118, 118)';
      hctx.fillRect(i, 0, 2, size);
      hctx.fillRect(0, i, size, 2);
    }

    // Valley edge AO & steel ridge cables
    const vAO = actx.createLinearGradient(0, 0, size, 0);
    vAO.addColorStop(0.0, 'rgb(148, 148, 148)');
    vAO.addColorStop(0.12, 'rgb(248, 248, 248)');
    vAO.addColorStop(0.88, 'rgb(248, 248, 248)');
    vAO.addColorStop(1.0, 'rgb(148, 148, 148)');
    actx.fillStyle = vAO;
    actx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(42, 56, 76, 0.34)';
    ctx.fillRect(0, 0, 8, size);
    ctx.fillRect(size - 8, 0, 8, size);
    hctx.fillStyle = 'rgb(64, 64, 64)';
    hctx.fillRect(0, 0, 8, size);
    hctx.fillRect(size - 8, 0, 8, size);

    // Heat-welded radial purlin seams
    for (let y = 0; y < size; y += 64) {
      ctx.fillStyle = 'rgba(30, 42, 60, 0.14)';
      ctx.fillRect(0, y, size, 3);
      hctx.fillStyle = 'rgb(96, 96, 96)';
      hctx.fillRect(0, y, size, 3);
      rctx.fillStyle = 'rgb(136, 136, 136)';
      rctx.fillRect(0, y, size, 4);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, 2);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.2, 1, 2, true);
  const aoMap = aoCanvasToTexture(aoCanvas, 1, 2, true);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
    },
  };
}

export function createLedRibbonTexture(
  variant: 'perimeter' | 'midtier',
  venue: VenueConfig,
  activeMatch?: IplMatchFixture | null
): THREE.CanvasTexture {
  const width = 1024;
  const height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const homeTeam = activeMatch ? IPL_2027_TEAMS[activeMatch.homeTeam] : null;
  const awayTeam = activeMatch ? IPL_2027_TEAMS[activeMatch.awayTeam] : null;

  const grad = ctx.createLinearGradient(0, 0, width, 0);
  if (homeTeam && awayTeam) {
    grad.addColorStop(0, homeTeam.primaryColor3D);
    grad.addColorStop(0.28, '#0b1224');
    grad.addColorStop(0.55, awayTeam.primaryColor3D);
    grad.addColorStop(0.82, '#0b1224');
    grad.addColorStop(1, homeTeam.primaryColor3D);
  } else if (variant === 'perimeter') {
    grad.addColorStop(0, '#04122b');
    grad.addColorStop(0.2, '#0d3b9e');
    grad.addColorStop(0.45, '#076158');
    grad.addColorStop(0.7, '#1d2d80');
    grad.addColorStop(1, '#04122b');
  } else {
    grad.addColorStop(0, '#091124');
    grad.addColorStop(0.28, '#1e3a8a');
    grad.addColorStop(0.55, '#c2410c');
    grad.addColorStop(0.8, '#0f766e');
    grad.addColorStop(1, '#091124');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  for (let y = 0; y < height; y += 4) {
    ctx.fillRect(0, y, width, 1.5);
  }

  ctx.fillStyle = homeTeam ? homeTeam.accentColor3D : variant === 'perimeter' ? '#38bdf8' : '#fbbf24';
  ctx.fillRect(0, 0, width, 6);
  ctx.fillStyle = awayTeam ? awayTeam.accentColor3D : variant === 'perimeter' ? '#10b981' : '#38bdf8';
  ctx.fillRect(0, height - 6, width, 6);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 20px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'middle';

  const venueTitle = venue.name.toUpperCase();
  const cityUpper = venue.city.toUpperCase();
  const capStr = venue.totalCapacityBenchmark.toLocaleString('en-IN');
  const northEnd = venue.ends.north.toUpperCase();
  const southEnd = venue.ends.south.toUpperCase();

  const phrase = activeMatch && homeTeam && awayTeam
    ? variant === 'perimeter'
      ? `IPL 2027   |   ${homeTeam.code} VS ${awayTeam.code}   |   ${venueTitle}   |   ${activeMatch.stageLabel.toUpperCase()}   |   `
      : `${homeTeam.shortName.toUpperCase()} VS ${awayTeam.shortName.toUpperCase()}   |   ${northEnd}   |   ${southEnd}   |   `
    : variant === 'perimeter'
      ? `PICKMYVIEW   |   ${venueTitle}   |   ${cityUpper}   |   ${capStr} CAPACITY   |   `
      : `${northEnd}   |   ${southEnd}   |   ${venue.match.title.toUpperCase()}   |   ${cityUpper}   |   `;

  ctx.fillText(phrase, 16, height / 2 + 1);
  ctx.fillText(phrase, 528, height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(variant === 'perimeter' ? 5 : 7, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createCorporateInteriorTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Warm 3000K walnut & amber hospitality lounge interior depth gradient
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#2b1406');
  bg.addColorStop(0.24, '#6b3410');
  bg.addColorStop(0.58, '#3f2210');
  bg.addColorStop(0.84, '#1c1917');
  bg.addColorStop(1.0, '#0e0c0b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle recessed linear cove ceiling strips & warm pendant pools across 4 executive suites
  for (let s = 0; s < 4; s++) {
    const sx = s * 256;
    ctx.fillStyle = 'rgba(255, 240, 198, 0.88)';
    ctx.fillRect(sx + 28, 16, 200, 8);
    const cove = ctx.createLinearGradient(0, 16, 0, 118);
    cove.addColorStop(0.0, 'rgba(255, 232, 168, 0.62)');
    cove.addColorStop(0.45, 'rgba(245, 166, 35, 0.24)');
    cove.addColorStop(1.0, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = cove;
    ctx.fillRect(sx + 16, 16, 224, 102);

    // 2 pendant light glow pools per suite
    for (let p = 0; p < 2; p++) {
      const lx = sx + 74 + p * 108;
      const glow = ctx.createRadialGradient(lx, 36, 4, lx, 44, 68);
      glow.addColorStop(0.0, 'rgba(255, 236, 179, 0.95)');
      glow.addColorStop(0.38, 'rgba(245, 158, 11, 0.42)');
      glow.addColorStop(1.0, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(lx - 72, 0, 144, 130);
    }

    // Subtle wall-mounted broadcast TV & timber slat back panel
    ctx.fillStyle = '#0d1420';
    ctx.fillRect(sx + 92, 88, 72, 42);
    ctx.fillStyle = '#1b5e38';
    ctx.fillRect(sx + 96, 92, 64, 34);

    // Dark leather lounge seating & bar counter silhouettes
    ctx.fillStyle = 'rgba(12, 10, 9, 0.82)';
    ctx.fillRect(sx + 18, 178, 86, 56);
    ctx.fillRect(sx + 152, 180, 86, 54);
    ctx.fillRect(sx + 112, 198, 32, 36);
  }

  // Crisp dark anodized aluminum curtain-wall mullions every 64px
  ctx.fillStyle = '#161b24';
  for (let x = 0; x <= w; x += 64) {
    const isSuiteDivider = x % 256 === 0;
    const mw = isSuiteDivider ? 12 : 4;
    ctx.fillRect(x - mw / 2, 0, mw, h);
  }
  // Horizontal transom bar
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 12, w, 12);
  ctx.fillStyle = 'rgba(18, 22, 30, 0.72)';
  ctx.fillRect(0, 166, w, 4);

  // Subtle diagonal glass specular reflection streak
  const spec = ctx.createLinearGradient(0, 0, w * 0.5, h);
  spec.addColorStop(0.2, 'rgba(255,255,255,0)');
  spec.addColorStop(0.45, 'rgba(196,226,255,0.14)');
  spec.addColorStop(0.55, 'rgba(255,255,255,0)');
  ctx.fillStyle = spec;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(16, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createBroadcastInteriorTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#082f49');
  bg.addColorStop(0.5, '#0f172a');
  bg.addColorStop(1, '#020617');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 6; i++) {
    const x = 60 + i * 165;
    const g = ctx.createRadialGradient(x + 40, 22, 6, x + 40, 22, 95);
    g.addColorStop(0, 'rgba(224, 242, 254, 0.95)');
    g.addColorStop(0.4, 'rgba(56, 189, 248, 0.42)');
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 60, 0, 200, 150);
  }

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(80, 165, w - 160, 70);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(130 + i * 105, 130, 54, 34);
  }

  ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
  for (let x = 0; x <= w; x += 128) {
    ctx.fillRect(x - 4, 0, 8, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createScoreboardTexture(
  venue: VenueConfig,
  activeMatch?: IplMatchFixture | null
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const homeTeam = activeMatch ? IPL_2027_TEAMS[activeMatch.homeTeam] : null;
  const awayTeam = activeMatch ? IPL_2027_TEAMS[activeMatch.awayTeam] : null;

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#050b18');
  bg.addColorStop(0.5, '#0b1933');
  bg.addColorStop(1, '#040914');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Header strip with club-specific architectural rule
  ctx.fillStyle = homeTeam ? homeTeam.primaryColor3D : '#162d59';
  ctx.fillRect(0, 0, w, 74);
  ctx.fillStyle = homeTeam ? homeTeam.accentColor3D : '#f5c842';
  ctx.fillRect(0, 72, w, 4);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    activeMatch
      ? `IPL 2027  •  ${activeMatch.stageLabel.toUpperCase()}  •  ${venue.city.toUpperCase()}`
      : `${venue.name.toUpperCase()}  •  ${venue.city.toUpperCase()}`,
    w / 2,
    37
  );

  const rawMatch = activeMatch
    ? `${homeTeam!.shortName} vs ${awayTeam!.shortName}`
    : venue.match.title.split(':')[0]?.trim() || venue.match.title;
  const homeCode = homeTeam
    ? homeTeam.code
    : (rawMatch.split(/vs/i)[0]?.trim() || 'HOM').toUpperCase().slice(0, 4);

  ctx.textAlign = 'left';
  ctx.fillStyle = homeTeam ? homeTeam.accentColor3D : '#38bdf8';
  ctx.font = '800 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(rawMatch.toUpperCase().slice(0, 28), 52, 134);

  // Main live broadcast score readout
  ctx.fillStyle = '#94a3b8';
  ctx.font = '800 38px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(homeCode, 52, 224);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 104px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(activeMatch ? '194 / 4' : '286 / 3', 164, 228);

  ctx.fillStyle = '#f5c842';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(activeMatch ? '18.2 OVERS   •   RR 10.58' : '44.2 OVERS   •   CRR 6.47', 54, 304);

  // Vertical divider
  ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.fillRect(580, 118, 2, 200);

  // Right panel: Dynamic IPL 2027 captain matchup & venue ends
  const homeLast = homeTeam
    ? (homeTeam.captainName.split(/\s+/).pop() || homeTeam.code).toUpperCase().slice(0, 10)
    : 'GILL';
  const awayLast = awayTeam
    ? (awayTeam.captainName.split(/\s+/).pop() || awayTeam.code).toUpperCase().slice(0, 10)
    : 'KOHLI';

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 29px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(activeMatch ? `${homeLast}*  84 (49)` : 'GILL*     114 (96)', 612, 166);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(activeMatch ? `BOWL: ${awayLast}` : 'KOHLI      82 (74)', 612, 214);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`NORTH: ${venue.ends.north.toUpperCase().slice(0, 20)}`, 612, 272);
  ctx.fillStyle = '#7ef2b8';
  ctx.fillText(`SOUTH: ${venue.ends.south.toUpperCase().slice(0, 20)}`, 612, 306);

  // Horizontal rule & stats band
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(48, 348, w - 96, 2);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `LAST 5 OV: 42/0  •  PARTNERSHIP: 138 (112)`,
    54,
    396
  );

  // Bottom ticker bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 444, w, 68);
  ctx.fillStyle = '#7ef2b8';
  ctx.font = '700 25px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `PICKMYVIEW 3D  •  ${venue.match.seriesLabel.toUpperCase()}  •  ${venue.totalCapacityBenchmark.toLocaleString('en-IN')} SEATS`,
    w / 2,
    478
  );

  // Fine 4px LED diode pixel matrix grid overlay
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 6) {
    ctx.fillRect(x, 0, 1, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createEndSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
  grad.addColorStop(0, '#070f20');
  grad.addColorStop(0.5, '#122952');
  grad.addColorStop(1, '#070f20');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 58px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, canvas.width / 2, 76);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFloodlightGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    2,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(224, 242, 254, 0.58)');
  grad.addColorStop(0.55, 'rgba(186, 230, 253, 0.14)');
  grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Bush-hammered architectural granite & precast concrete radial stair-tread PBR
 * with machined carborundum anti-slip grip grooves, quartz mineral speckle, and step-edge AO.
 */
export function createStairTreadPBR(): SurfacePBR {
  const size = 256;
  const rand = makeSeededRand(91423);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aoctx = aoCanvas.getContext('2d')!;

  // Base honed light architectural granite slab
  actx.fillStyle = '#8b939e';
  actx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(218,218,218)';
  rctx.fillRect(0, 0, size, size);
  hctx.fillStyle = 'rgb(138,138,138)';
  hctx.fillRect(0, 0, size, size);
  aoctx.fillStyle = 'rgb(242,242,242)';
  aoctx.fillRect(0, 0, size, size);

  // Fine granite mineral aggregate speckle (feldspar + dark biotite + quartz)
  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const w = 1 + Math.floor(rand() * 2);
    const tone = rand();
    if (tone > 0.62) {
      actx.fillStyle = 'rgba(226, 232, 240, 0.28)';
      hctx.fillStyle = 'rgba(175, 175, 175, 0.35)';
    } else if (tone < 0.28) {
      actx.fillStyle = 'rgba(51, 65, 85, 0.26)';
      hctx.fillStyle = 'rgba(96, 96, 96, 0.35)';
    } else {
      actx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      hctx.fillStyle = 'rgba(148, 148, 148, 0.25)';
    }
    actx.fillRect(x, y, w, w);
    hctx.fillRect(x, y, w, w);
  }

  // Subtle center foot-traffic polish band
  const wearGrad = rctx.createLinearGradient(0, 0, size, 0);
  wearGrad.addColorStop(0, 'rgba(232,232,232,0.5)');
  wearGrad.addColorStop(0.5, 'rgba(182,182,182,0.55)');
  wearGrad.addColorStop(1, 'rgba(232,232,232,0.5)');
  rctx.fillStyle = wearGrad;
  rctx.fillRect(0, 0, size, size);

  // 4 machined carborundum anti-slip grip channels along the leading step edge (bottom of UV)
  for (let g = 0; g < 4; g++) {
    const gy = size - 36 + g * 8;
    actx.fillStyle = '#3b424d';
    actx.fillRect(6, gy, size - 12, 4);
    rctx.fillStyle = 'rgb(244,244,244)';
    rctx.fillRect(6, gy, size - 12, 4);
    hctx.fillStyle = 'rgb(64,64,64)';
    hctx.fillRect(6, gy, size - 12, 4);
    aoctx.fillStyle = 'rgb(168,168,168)';
    aoctx.fillRect(6, gy, size - 12, 4);
  }

  // Precast joint seam & riser back-corner contact AO
  aoctx.fillStyle = 'rgb(165,165,165)';
  aoctx.fillRect(0, 0, size, 7);
  actx.fillStyle = 'rgba(55, 65, 81, 0.35)';
  actx.fillRect(0, 0, size, 4);
  actx.fillRect(size / 2 - 1, 0, 2, size);
  hctx.fillStyle = 'rgb(88,88,88)';
  hctx.fillRect(size / 2 - 1, 0, 2, size);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.9, 1, 1, true);
  const aoMap = aoCanvasToTexture(aoCanvas, 1, 1, false);

  return {
    map,
    roughnessMap,
    normalMap,
    aoMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
    },
  };
}

/**
 * Woven stadium players' walk-out carpet runner PBR (albedo with subtle border trim,
 * ribbed pile normal map, and soft velvet-pile roughness map).
 */
export function createRibbedCarpetPBR(): MoldedSeatPBR {
  const size = 256;
  const rand = makeSeededRand(55217);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = 'rgb(228,228,228)';
  rctx.fillRect(0, 0, size, size);

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;
  hctx.fillStyle = 'rgb(128,128,128)';
  hctx.fillRect(0, 0, size, size);

  // Tight woven horizontal carpet ribs + tufted fiber micro-grain
  for (let y = 0; y < size; y += 4) {
    hctx.fillStyle = y % 8 === 0 ? 'rgb(166,166,166)' : 'rgb(96,96,96)';
    hctx.fillRect(0, y, size, 2);
    rctx.fillStyle = y % 8 === 0 ? 'rgb(216,216,216)' : 'rgb(240,240,240)';
    rctx.fillRect(0, y, size, 2);
  }
  for (let i = 0; i < 3200; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const v = Math.round(110 + rand() * 44);
    hctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    hctx.fillRect(x, y, 2, 1);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 6);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.8, 2, 6, true);

  return {
    roughnessMap,
    normalMap,
    dispose: () => {
      roughnessMap.dispose();
      normalMap.dispose();
    },
  };
}

/**
 * Diamond-quilted & perforated pro-sports leather upholstery PBR for the 22-seat IPL team dugouts.
 */
export function createQuiltedDugoutLeatherPBR(): MoldedSeatPBR {
  const size = 256;
  const rand = makeSeededRand(67421);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = 'rgb(118,118,118)';
  rctx.fillRect(0, 0, size, size);

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;
  hctx.fillStyle = 'rgb(154,154,154)';
  hctx.fillRect(0, 0, size, size);

  // Subtle leather pebble grain
  for (let i = 0; i < 3000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const v = Math.round(136 + rand() * 32);
    hctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    hctx.fillRect(x, y, 2, 2);
  }

  // Quilted diamond stitching channels
  hctx.strokeStyle = 'rgb(64,64,64)';
  hctx.lineWidth = 3;
  rctx.strokeStyle = 'rgb(198,198,198)';
  rctx.lineWidth = 3;
  const step = 32;
  for (let offset = -size; offset <= size * 2; offset += step) {
    hctx.beginPath();
    hctx.moveTo(offset, 0);
    hctx.lineTo(offset + size, size);
    hctx.stroke();

    hctx.beginPath();
    hctx.moveTo(offset, size);
    hctx.lineTo(offset + size, 0);
    hctx.stroke();

    rctx.beginPath();
    rctx.moveTo(offset, 0);
    rctx.lineTo(offset + size, size);
    rctx.stroke();

    rctx.beginPath();
    rctx.moveTo(offset, size);
    rctx.lineTo(offset + size, 0);
    rctx.stroke();
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.0, 2, 2, true);

  return {
    roughnessMap,
    normalMap,
    dispose: () => {
      roughnessMap.dispose();
      normalMap.dispose();
    },
  };
}
