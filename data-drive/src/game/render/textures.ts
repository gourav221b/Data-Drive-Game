/** Every texture is painted on a canvas at load time, so the game needs no asset files. */
import * as THREE from 'three';
import { mulberry32 } from '../util';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function texture(c: HTMLCanvasElement, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, count: number, shades: string[], size: number, seed: number) {
  const rand = mulberry32(seed);
  for (let i = 0; i < count; i++) {
    g.fillStyle = shades[Math.floor(rand() * shades.length)];
    const s = 1 + rand() * size;
    g.fillRect(rand() * w, rand() * h, s, s);
  }
}

/** 12 m wide, 24 m long. */
export function asphaltTexture() {
  const W = 512;
  const H = 1024;
  const [c, g] = canvas(W, H);
  const m = W / 12;
  g.fillStyle = '#4a494f';
  g.fillRect(0, 0, W, H);
  speckle(g, W, H, 26000, ['#3a3a40', '#57565c', '#444349', '#626067', '#343339'], 2.2, 1);

  // Darker rubber laid down where tyres run.
  for (const lane of [-3, 3]) {
    for (const wheel of [-0.85, 0.85]) {
      const x = W / 2 + (lane + wheel) * m;
      const grad = g.createLinearGradient(x - 0.6 * m, 0, x + 0.6 * m, 0);
      grad.addColorStop(0, 'rgba(20,18,22,0)');
      grad.addColorStop(0.5, 'rgba(20,18,22,0.26)');
      grad.addColorStop(1, 'rgba(20,18,22,0)');
      g.fillStyle = grad;
      g.fillRect(x - 0.6 * m, 0, 1.2 * m, H);
    }
  }
  const rand = mulberry32(5);
  g.strokeStyle = 'rgba(22,20,24,0.5)';
  g.lineWidth = 1.4;
  for (let i = 0; i < 9; i++) {
    let x = rand() * W;
    let y = rand() * H;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 7; k++) {
      x += (rand() - 0.5) * 26;
      y += rand() * 24;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // Edge lines.
  g.fillStyle = 'rgba(232,226,212,0.92)';
  g.fillRect(0.28 * m, 0, 0.18 * m, H);
  g.fillRect(W - 0.46 * m, 0, 0.18 * m, H);
  // Centre dashes: 3 m on, 3 m off.
  g.fillStyle = '#f0b948';
  const metre = H / 24;
  for (let y = 0; y < 24; y += 6) g.fillRect(W / 2 - 0.09 * m, y * metre, 0.18 * m, 3 * metre);
  speckle(g, W, H, 5000, ['rgba(60,58,62,0.55)'], 2, 9);
  return texture(c);
}

export function gravelTexture() {
  const [c, g] = canvas(128, 512);
  g.fillStyle = '#93826c';
  g.fillRect(0, 0, 128, 512);
  speckle(g, 128, 512, 7000, ['#6f6152', '#b5a48b', '#857563', '#a2917b', '#5c5047'], 3, 3);
  return texture(c);
}

export function detailTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 5200, ['#ffffff', '#bdbdbd', '#efefef', '#a9a9a9', '#cccccc'], 4, 4);
  const t = texture(c);
  return t;
}

export function curbTexture() {
  const [c, g] = canvas(16, 128);
  g.fillStyle = '#d9382b';
  g.fillRect(0, 0, 16, 64);
  g.fillStyle = '#efe9dd';
  g.fillRect(0, 64, 16, 64);
  return texture(c);
}

export function checkerTexture() {
  const [c, g] = canvas(384, 64);
  for (let x = 0; x < 12; x++) {
    for (let y = 0; y < 2; y++) {
      g.fillStyle = (x + y) % 2 ? '#141414' : '#f2f2f2';
      g.fillRect(x * 32, y * 32, 32, 32);
    }
  }
  const t = texture(c, false);
  t.magFilter = THREE.NearestFilter;
  return t;
}

export function chevronTexture(pointLeft: boolean) {
  const [c, g] = canvas(512, 160);
  g.fillStyle = '#f7b531';
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#17141a';
  g.lineWidth = 12;
  g.strokeRect(6, 6, 500, 148);
  g.fillStyle = '#17141a';
  for (let i = 0; i < 3; i++) {
    const x = 70 + i * 140;
    g.beginPath();
    const pts: [number, number][] = [
      [0, 28],
      [46, 28],
      [96, 80],
      [46, 132],
      [0, 132],
      [50, 80],
    ];
    pts.forEach(([px, py], k) => {
      const xx = pointLeft ? x + 96 - px : x + px;
      if (k) g.lineTo(xx, py);
      else g.moveTo(xx, py);
    });
    g.closePath();
    g.fill();
  }
  return texture(c, false);
}

export function distanceTexture(label: string) {
  const [c, g] = canvas(128, 160);
  g.fillStyle = '#f1ece0';
  g.fillRect(0, 0, 128, 160);
  g.fillStyle = '#c93226';
  g.fillRect(0, 0, 128, 22);
  g.fillRect(0, 138, 128, 22);
  g.fillStyle = '#17141a';
  g.font = 'italic 900 62px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 64, 82);
  return texture(c, false);
}

export function bannerTexture(title: string, sub: string) {
  const [c, g] = canvas(1024, 144);
  const grad = g.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, '#17131f');
  grad.addColorStop(0.5, '#262036');
  grad.addColorStop(1, '#17131f');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 144);
  g.fillStyle = '#ff6a2b';
  g.fillRect(0, 0, 1024, 10);
  g.fillRect(0, 134, 1024, 10);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = 'italic 900 76px system-ui, sans-serif';
  g.fillText(title, 512, 66);
  g.fillStyle = '#ffb27a';
  g.font = '700 24px system-ui, sans-serif';
  g.fillText(sub, 512, 116);
  return texture(c, false);
}
