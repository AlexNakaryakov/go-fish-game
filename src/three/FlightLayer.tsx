import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Card as CardModel, GameState } from '../game/types';
import { useGameStore } from '../store/gameStore';
import { CARD_H, CARD_T, CARD_W } from './Card3D';
import { getCardBackTexture, getCardFaceTexture } from './cardTextures';

/**
 * Полёты карт в 3D-сцене: при переходе состояния находим переехавшие карты
 * (захват, добор из колоды, сборка сундучка) и запускаем призрачные карты,
 * летящие по дуге (квадратичная кривая Безье) из зоны-источника в
 * зону-приёмник. Якоря зон совпадают с раскладкой сцены в Table3D.
 */

type Vec3 = [number, number, number];

interface Flight3D {
  readonly id: string;
  readonly card: CardModel;
  readonly faceUp: boolean;
  readonly from: Vec3;
  readonly to: Vec3;
  readonly delay: number;
  readonly spin: number;
}

const DURATION = 0.95;
/** Высота дуги над точкой старта/прилёта. */
const ARC = 1.5;
const STAGGER = 0.16;

// Якоря зон стола (совпадают с раскладкой Scene в Table3D).
const HUMAN_HAND: Vec3 = [0, 0.3, 2.55];
const OPP_HAND: Vec3 = [0, 0.3, -2.8];
const DECK_POS: Vec3 = [-1.9, 0.25, -0.9];
const humanChestAt = (index: number): Vec3 => [-3.1 + index * 0.6, 0.3, 2.5];
const oppChestAt = (index: number): Vec3 => [1.9 + index * 0.6, 0.3, -3.4];

let flightSeq = 0;

/** Собирает полёты-призраки для перехода prev -> next. */
function computeFlights(prev: GameState, next: GameState): Flight3D[] {
  if (next.seed !== prev.seed) return [];
  const specs: Flight3D[] = [];
  const used = new Set<string>();

  const push = (card: CardModel, faceUp: boolean, from: Vec3, to: Vec3): void => {
    if (used.has(card.id)) return;
    used.add(card.id);
    flightSeq += 1;
    specs.push({
      id: `f3d-${flightSeq}`,
      card,
      faceUp,
      from,
      to,
      delay: (specs.length % 4) * STAGGER,
      spin: flightSeq % 2 === 0 ? 1 : -1,
    });
  };

  // 1) Забор: карты летят от отдавшего к забирающему (или сразу в сундучок).
  if (next.lastCapture !== null && next.lastCapture !== prev.lastCapture) {
    const { from, rank, cardIds } = next.lastCapture;
    const asker = (from + 1) % next.players.length;
    const cards = prev.players[from].hand.filter((card) => cardIds.includes(card.id));
    const askerChests = next.players[asker].chests;
    const chestGrew =
      askerChests.length > prev.players[asker].chests.length &&
      askerChests[askerChests.length - 1].rank === rank;
    const src = from === 0 ? HUMAN_HAND : OPP_HAND;
    const dst = chestGrew
      ? asker === 0
        ? humanChestAt(askerChests.length - 1)
        : oppChestAt(askerChests.length - 1)
      : asker === 0
        ? HUMAN_HAND
        : OPP_HAND;
    // Забор публичен (журнал перечисляет карты) — показываем лица.
    for (const card of cards) push(card, true, src, dst);
  }

  // 2) Добор из колоды: верхняя карта летит к добравшему.
  if (next.deck.length < prev.deck.length && prev.deck.length > 0) {
    const drawn = prev.deck[0];
    const holder = next.players.findIndex(
      (player) =>
        player.hand.some((card) => card.id === drawn.id) ||
        player.chests.some((chest) => chest.cards.some((card) => card.id === drawn.id)),
    );
    if (holder >= 0) {
      const chestFormed = next.players[holder].chests.some((chest) =>
        chest.cards.some((card) => card.id === drawn.id),
      );
      const dst = chestFormed
        ? holder === 0
          ? humanChestAt(next.players[holder].chests.length - 1)
          : oppChestAt(next.players[holder].chests.length - 1)
        : holder === 0
          ? HUMAN_HAND
          : OPP_HAND;
      // добор соперника не раскрывается — лицо скрыто.
      push(drawn, holder === 0, DECK_POS, dst);
    }
  }

  // 3) Подстраховка: сундучки, не покрытые пунктами 1–2.
  for (let pi = 0; pi < next.players.length; pi += 1) {
    const newChests = next.players[pi].chests.slice(prev.players[pi].chests.length);
    for (const chest of newChests) {
      for (const card of chest.cards) {
        const fromDeck = prev.deck.some((deckCard) => deckCard.id === card.id);
        const src = fromDeck ? DECK_POS : pi === 0 ? HUMAN_HAND : OPP_HAND;
        const dst =
          pi === 0
            ? humanChestAt(next.players[pi].chests.length - 1)
            : oppChestAt(next.players[pi].chests.length - 1);
        // Сундучок соперника раскрывает только ранг (журнал) — лица скрыты.
        push(card, pi === 0, src, dst);
      }
    }
  }

  return specs;
}

/** Призрачная карта, летящая по дуге; по завершении сообщает слой об этом. */
function FlyingCard3D({ flight, onDone }: { flight: Flight3D; onDone: (id: string) => void }) {
  const groupRef = useRef<THREE.Group>(null);
  const startRef = useRef<number | null>(null);
  const doneRef = useRef(false);

  const faceTexture =
    flight.card !== undefined ? getCardFaceTexture(flight.card.suit, flight.card.rank) : null;
  const backTexture = getCardBackTexture();

  const from = useMemo(() => new THREE.Vector3(...flight.from), [flight]);
  const to = useMemo(() => new THREE.Vector3(...flight.to), [flight]);
  const ctrl = useMemo(
    () =>
      from
        .clone()
        .add(to)
        .multiplyScalar(0.5)
        .setY(Math.max(from.y, to.y) + ARC),
    [from, to],
  );
  const pos = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const group = groupRef.current;
    if (group === null) return;
    if (startRef.current === null) startRef.current = state.clock.elapsedTime;
    const t = (state.clock.elapsedTime - startRef.current - flight.delay) / DURATION;
    if (t <= 0) {
      group.visible = false;
      return;
    }
    group.visible = true;
    const k = Math.min(t, 1);
    // Квадратичная кривая Безье: from -> ctrl (вершина дуги) -> to.
    const a = (1 - k) * (1 - k);
    const b = 2 * (1 - k) * k;
    const c = k * k;
    pos.set(
      a * from.x + b * ctrl.x + c * to.x,
      a * from.y + b * ctrl.y + c * to.y,
      a * from.z + b * ctrl.z + c * to.z,
    );
    group.position.copy(pos);
    // Лёгкий кувырок в полёте и «подскок» масштаба.
    group.rotation.set(
      Math.sin(k * Math.PI) * 0.45 * flight.spin,
      k * Math.PI * 1.5 * flight.spin,
      0,
    );
    group.scale.setScalar(0.75 + 0.35 * Math.sin(k * Math.PI));
    if (t >= 1 && !doneRef.current) {
      doneRef.current = true;
      onDone(flight.id);
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <group rotation={flight.faceUp ? [0, 0, 0] : [Math.PI, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[CARD_W, CARD_T, CARD_H]} />
          <meshStandardMaterial color="#efe9da" />
        </mesh>
        {faceTexture !== null && (
          <mesh position={[0, CARD_T / 2 + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[CARD_W, CARD_H]} />
            <meshStandardMaterial map={faceTexture} />
          </mesh>
        )}
        <mesh position={[0, -CARD_T / 2 - 0.002, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[CARD_W, CARD_H]} />
          <meshStandardMaterial map={backTexture} />
        </mesh>
      </group>
    </group>
  );
}

/** Слой полётов: вставляется внутрь Canvas (в Scene). */
export function FlightLayer() {
  const game = useGameStore((s) => s.game);
  const reduced = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const prevRef = useRef<GameState | null>(null);
  const [flights, setFlights] = useState<readonly Flight3D[]>([]);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = game;
    if (prev === null || reduced) return;
    const specs = computeFlights(prev, game);
    // Потолок списка: даже если onDone не сработал, призраки не накопятся.
    if (specs.length > 0) setFlights((old) => [...old.slice(-12), ...specs]);
  }, [game, reduced]);

  const onDone = (id: string): void => {
    setFlights((old) => old.filter((flight) => flight.id !== id));
  };

  return (
    <>
      {flights.map((flight) => (
        <FlyingCard3D key={flight.id} flight={flight} onDone={onDone} />
      ))}
    </>
  );
}
