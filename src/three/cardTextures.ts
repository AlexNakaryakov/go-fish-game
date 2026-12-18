import * as THREE from 'three';
import { RANK_LABELS, SUIT_SYMBOLS, suitIsRed } from '../game/labels';
import type { Rank, Suit } from '../game/types';

/**
 * Текстуры карт генерируются на Canvas 2D и кешируются — никаких внешних
 * файлов/CDN (в духе проекта). Лицо карты: фон, ранг в углах, крупная масть
 * в центре; рубашка: тёмный фон с золотой рамкой и диагональным узором.
 */

const FACE_W = 256;
const FACE_H = 368;

const faceCache = new Map<string, THREE.CanvasTexture>();
let backTexture: THREE.CanvasTexture | null = null;

function makeCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas');
  canvas.width = FACE_W;
  canvas.height = FACE_H;
  return [canvas, canvas.getContext('2d')];
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Лицо карты: ранг в двух углах + крупный символ масти по центру. */
export function getCardFaceTexture(suit: Suit, rank: Rank): THREE.CanvasTexture {
  const key = `${suit}-${rank}`;
  const cached = faceCache.get(key);
  if (cached !== undefined) return cached;

  const [canvas, ctx] = makeCanvas();
  if (ctx !== null) {
    ctx.fillStyle = '#f7f3e9';
    roundRect(ctx, 0, 0, FACE_W, FACE_H, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.lineWidth = 5;
    roundRect(ctx, 3, 3, FACE_W - 6, FACE_H - 6, 15);
    ctx.stroke();

    const red = suitIsRed(suit);
    ctx.fillStyle = red ? '#c0392b' : '#20243c';

    // Крупная масть по центру.
    ctx.font = 'bold 130px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(SUIT_SYMBOLS[suit], FACE_W / 2, FACE_H / 2 + 6);

    // Ранг в левом верхнем углу.
    ctx.font = 'bold 52px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(RANK_LABELS[rank], 18, 16);

    // Ранг в правом нижнем углу (перевёрнутый).
    ctx.save();
    ctx.translate(FACE_W - 18, FACE_H - 16);
    ctx.rotate(Math.PI);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(RANK_LABELS[rank], 0, 0);
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  faceCache.set(key, texture);
  return texture;
}

/** Рубашка карты: тёмно-синий фон, золотая рамка, диагональная сетка. */
export function getCardBackTexture(): THREE.CanvasTexture {
  if (backTexture !== null) return backTexture;

  const [canvas, ctx] = makeCanvas();
  if (ctx !== null) {
    ctx.fillStyle = '#1e3a5f';
    roundRect(ctx, 0, 0, FACE_W, FACE_H, 18);
    ctx.fill();

    ctx.strokeStyle = '#e0b458';
    ctx.lineWidth = 8;
    roundRect(ctx, 10, 10, FACE_W - 20, FACE_H - 20, 12);
    ctx.stroke();

    ctx.save();
    roundRect(ctx, 14, 14, FACE_W - 28, FACE_H - 28, 10);
    ctx.clip();
    ctx.strokeStyle = 'rgba(224, 180, 88, 0.35)';
    ctx.lineWidth = 2;
    for (let i = -FACE_H; i < FACE_W + FACE_H; i += 22) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + FACE_H, FACE_H);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + FACE_H, 0);
      ctx.lineTo(i, FACE_H);
      ctx.stroke();
    }
    ctx.restore();
  }

  backTexture = new THREE.CanvasTexture(canvas);
  backTexture.anisotropy = 4;
  backTexture.colorSpace = THREE.SRGBColorSpace;
  return backTexture;
}
