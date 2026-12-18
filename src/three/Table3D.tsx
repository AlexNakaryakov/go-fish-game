import { useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import type { Card as CardModel, Player, Rank } from '../game/types';
import { useGameStore } from '../store/gameStore';
import { isAudioBusy, whenAudioIdle } from '../utils/clip';
import { CARD_H, CARD_T, CARD_W, Card3D } from './Card3D';
import { FlightLayer } from './FlightLayer';

/**
 * 3D-стол игры: сукно, колода в центре, веера карт всех игроков и стопки
 * сундучков. Рука игрока — лицом вверх и кликабельна (выбор достоинства для
 * вопроса); руки соперников — рубашкой вверх. Сцена читает состояние напрямую
 * из стора, все действия — через dispatch.
 */

/** Камера накрывает весь стол и смотрит в его центр. */
function CameraRig() {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    camera.lookAt(0, 0, 0.35);
  }, [camera]);
  return null;
}

/** Есть ли WebGL: на старых устройствах и в тестах (jsdom) покажем запасной блок. */
function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return canvas.getContext('webgl2') !== null || canvas.getContext('webgl') !== null;
  } catch {
    return false;
  }
}

/** Веер рубашек соперника: n карт вдоль направления dir от якоря anchor. */
function OpponentFan({
  player,
  anchor,
  angle,
}: {
  player: Player;
  anchor: [number, number, number];
  /** Угол поворота веера вокруг Y (rad): куда «смотрит» ряд карт. */
  angle: number;
}) {
  const count = player.hand.length;
  const spacing = 0.34;
  const dir: [number, number] = [Math.cos(angle), Math.sin(angle)];
  return (
    <group>
      {player.hand.map((card, k) => {
        const off = (k - (count - 1) / 2) * spacing;
        return (
          <Card3D
            key={card.id}
            card={card}
            faceUp={false}
            position={[anchor[0] + dir[0] * off, 0, anchor[2] + dir[1] * off]}
            rotation={[0, -angle + Math.PI / 2, 0]}
          />
        );
      })}
    </group>
  );
}

/** Шаг стека: толщина карты + зазор, чтобы лица не пересекались со стопкой выше. */
const STACK_STEP = CARD_T + 0.005;

/**
 * Стопка сундучков игрока: каждый сундучок — полная стопка из 4 карт одного
 * достоинства с лёгким разбросом, как у карт, брошенных на стол.
 */
function ChestPiles({ player, base }: { player: Player; base: [number, number, number] }) {
  return (
    <group>
      {player.chests.map((chest, ci) => (
        <group
          key={chest.rank}
          position={[base[0] + ci * 0.6, 0, base[2]]}
          rotation={[0, 0.12 * ((ci % 3) - 1), 0]}
        >
          {chest.cards.map((card, i) => (
            <Card3D
              key={card.id}
              card={card}
              faceUp
              position={[i * 0.016, CARD_T / 2 + 0.002 + i * STACK_STEP, i * 0.011]}
              rotation={[0, (((i * 47) % 9) - 4) * 0.014, 0]}
            />
          ))}
        </group>
      ))}
    </group>
  );
}

/**
 * Стопка карт одного достоинства в руке игрока: карты лежат друг на друге с
 * лёгким разбросом. Наведение приподнимает всю стопку, клик — вопрос об этом
 * достоинстве (события всплывают от карт к группе стопки).
 */
function CardPile({
  rank,
  cards,
  canAsk,
  onAsk,
  position,
  rotationY = 0,
}: {
  rank: Rank;
  cards: readonly CardModel[];
  canAsk: boolean;
  onAsk: (rank: Rank) => void;
  position: [number, number, number];
  rotationY?: number;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      onPointerOver={
        canAsk
          ? (event) => {
              event.stopPropagation();
              setHovered(true);
            }
          : undefined
      }
      onPointerOut={canAsk ? () => setHovered(false) : undefined}
      onClick={
        canAsk
          ? (event) => {
              event.stopPropagation();
              onAsk(rank);
            }
          : undefined
      }
    >
      {cards.map((card, i) => (
        <Card3D
          key={card.id}
          card={card}
          faceUp
          lifted={canAsk && hovered}
          position={[i * 0.02, CARD_T / 2 + 0.002 + i * STACK_STEP, i * 0.014]}
          rotation={[0, (((i * 53) % 9) - 4) * 0.016, 0]}
        />
      ))}
    </group>
  );
}

/** Колода: стопка рубашек в центре стола (показываем до 8 «слоёв»). */
function DeckPile({ size }: { size: number }) {
  const layers = Math.min(size, 8);
  return (
    <group position={[-1.9, 0, -0.9]}>
      {Array.from({ length: layers }, (_, i) => (
        <mesh
          key={i}
          position={[0, CARD_T * (i + 0.5), 0]}
          rotation={[-Math.PI / 2, 0, 0.06 * (i % 2 === 0 ? 1 : -1)]}
          castShadow
          receiveShadow
        >
          <planeGeometry args={[CARD_W, CARD_H]} />
          <meshStandardMaterial color={i === layers - 1 ? '#24466e' : '#1e3a5f'} />
        </mesh>
      ))}
    </group>
  );
}

function Scene() {
  const game = useGameStore((s) => s.game);
  const dispatch = useGameStore((s) => s.dispatch);

  const canAsk = game.phase === 'choose-rank' && game.active === 0;
  const human = game.players[0];
  const opponents = game.players.filter((p) => !p.isHuman);

  // Рука игрока: карты одного достоинства собраны в стопки (в порядке появления).
  const piles = useMemo(() => {
    const byRank = new Map<Rank, CardModel[]>();
    for (const card of human.hand) {
      const list = byRank.get(card.rank);
      if (list === undefined) byRank.set(card.rank, [card]);
      else list.push(card);
    }
    return [...byRank.entries()].map(([rank, cards]) => ({ rank, cards }));
  }, [human.hand]);

  const pileSpacing = Math.min(0.78, 5.8 / Math.max(piles.length, 1));

  return (
    <>
      <color attach="background" args={['#0a1420']} />
      <fog attach="fog" args={['#0a1420', 13, 24]} />
      <CameraRig />

      <ambientLight intensity={0.65} />
      <directionalLight
        position={[5, 9, 4]}
        intensity={1.25}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
      />
      <pointLight position={[0, 5, 0]} intensity={0.35} color="#ffe9b8" />

      {/* Сукно */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[26, 26]} />
        <meshStandardMaterial color="#173f2e" roughness={0.95} />
      </mesh>
      {/* Золотой кант стола */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}>
        <ringGeometry args={[6.4, 6.7, 64]} />
        <meshStandardMaterial color="#e0b458" roughness={0.5} metalness={0.4} />
      </mesh>

      <DeckPile size={game.deck.length} />

      {/* Соперник (партия 1×1): сидит напротив, рубашки вверх. */}
      {opponents.map((player) => (
        <OpponentFan key={player.id} player={player} anchor={[0, 0, -2.8]} angle={0} />
      ))}

      {/* Сундучки: у каждого игрока — стопка карт-лиц рядом с его местом. */}
      <ChestPiles player={human} base={[-3.1, 0, 2.5]} />
      {opponents.map((player) => (
        <ChestPiles key={player.id} player={player} base={[1.9, 0, -3.4]} />
      ))}

      {/* Рука игрока: стопки одного достоинства дугой у нижнего края. */}
      {piles.map((pile, pi) => {
        const off = (pi - (piles.length - 1) / 2) * pileSpacing;
        const arc = -0.16 * Math.cos((off / 3) * (Math.PI / 2));
        return (
          <CardPile
            key={pile.rank}
            rank={pile.rank}
            cards={pile.cards}
            canAsk={canAsk}
            onAsk={(rank) => {
              // Быстрый путь: эфир свободен — вопрос уходит сразу.
              if (!isAudioBusy()) {
                dispatch({ type: 'ASK_PRESENCE', rank });
                return;
              }
              // Иначе вопрос ждёт окончания озвучки — игра не убегает вперёд.
              void whenAudioIdle().then(() => dispatch({ type: 'ASK_PRESENCE', rank }));
            }}
            position={[off, 0, 2.55 + Math.abs(off) * 0.12]}
            rotationY={arc}
          />
        );
      })}

      {/* Полёты карт: захваты, доборы и сборка сундучков видны как перелёты. */}
      <FlightLayer />
    </>
  );
}

/**
 * Точка входа 3D-режима: сам Canvas с теневою сценой. Если WebGL недоступен
 * (старое устройство, тестовая среда), показываем текстовую заглушку.
 */
export function Table3D() {
  const supported = useMemo(hasWebGL, []);
  if (!supported) {
    return (
      <div className="table3d-fallback" role="img" aria-label="3D-стол недоступен">
        🂠 3D-стол недоступен: браузер не поддерживает WebGL.
      </div>
    );
  }
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [0, 6.9, 5.7], fov: 44, near: 0.1, far: 60 }}
      style={{ width: '100%', height: '100%' }}
    >
      <Scene />
    </Canvas>
  );
}
