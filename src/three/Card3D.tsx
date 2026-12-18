import { useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import type * as THREE from 'three';
import type { Card as CardModel } from '../game/types';
import { getCardBackTexture, getCardFaceTexture } from './cardTextures';

/** Габариты карты в 3D (ширина, толщина, глубина) — масштаб сцены. */
export const CARD_W = 0.62;
export const CARD_H = 0.9;
export const CARD_T = 0.024;

export interface Card3DProps {
  /** Карта для лица; не нужна, когда карта рубашкой вверх. */
  card?: CardModel;
  faceUp?: boolean;
  position?: [number, number, number];
  rotation?: [number, number, number];
  /** Клик по карте (выбор достоинства вопросом). */
  onClick?: () => void;
  /** Подниматься ли при наведении (рука игрока). */
  hoverLift?: boolean;
  /** Подсветка (активный игрок / выбранная карта). */
  highlighted?: boolean;
  /** Внешний принудительный подъём (например, при наведении на всю стопку). */
  lifted?: boolean;
}

/**
 * Объёмная карта: тонкий box-торец + плоскости лица и рубашки с канвас-текстурами.
 * При наведении карта плавно приподнимается (lerp в useFrame). Клик — через
 * raycast R3F (события всплывают от меша к группе).
 */
export function Card3D({
  card,
  faceUp = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  onClick,
  hoverLift = false,
  highlighted = false,
  lifted = false,
}: Card3DProps) {
  const liftRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  const faceTexture = useMemo(
    () => (card !== undefined ? getCardFaceTexture(card.suit, card.rank) : null),
    [card],
  );
  const backTexture = useMemo(() => getCardBackTexture(), []);

  const liftTarget = (hoverLift && (hovered || highlighted)) || lifted ? 0.14 : 0;
  useFrame((_, delta) => {
    const lift = liftRef.current;
    if (lift === null) return;
    lift.position.y += (liftTarget - lift.position.y) * Math.min(1, delta * 12);
  });

  const glow = hovered || highlighted ? 0.35 : 0;

  const handleClick = (event: ThreeEvent<MouseEvent>): void => {
    event.stopPropagation();
    onClick?.();
  };
  const handleOver = (event: ThreeEvent<PointerEvent>): void => {
    event.stopPropagation();
    setHovered(true);
  };
  const handleOut = (): void => setHovered(false);

  return (
    <group
      position={position}
      rotation={rotation}
      onClick={onClick !== undefined ? handleClick : undefined}
      onPointerOver={hoverLift ? handleOver : undefined}
      onPointerOut={hoverLift ? handleOut : undefined}
    >
      <group ref={liftRef}>
        {/* Переворот: рубашкой вверх — разворачиваем на 180° вокруг X. */}
        <group rotation={faceUp ? [0, 0, 0] : [Math.PI, 0, 0]}>
          {/* Торец карты. */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[CARD_W, CARD_T, CARD_H]} />
            <meshStandardMaterial
              color="#efe9da"
              emissive="#e0b458"
              emissiveIntensity={glow}
            />
          </mesh>
          {/* Лицо (верх, смотрит вверх +Y). */}
          {faceTexture !== null && (
            <mesh position={[0, CARD_T / 2 + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[CARD_W, CARD_H]} />
              <meshStandardMaterial
                map={faceTexture}
              />
            </mesh>
          )}
          {/* Рубашка (низ, смотрит вниз -Y). */}
          <mesh position={[0, -CARD_T / 2 - 0.002, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <planeGeometry args={[CARD_W, CARD_H]} />
            <meshStandardMaterial
              map={backTexture}
            />
          </mesh>
        </group>
      </group>
    </group>
  );
}
