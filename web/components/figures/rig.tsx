"use client";

import { useFrame } from "@react-three/fiber";
import { createContext, type ReactNode, useContext, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export const INK = "#17121c";
export const PAPER = "#fffdf7";
export const MOUTH = "#6b1022";
export type V3 = [number, number, number];

/** What a figure feels right now. Every part of its body reads from this. */
export type Mood = {
  /** Where it looks, from its own position: -1 to 1. */
  x: number; y: number;
  /** 0 resting, 1 wide awake because someone is close. */
  wake: number;
  /** 0 calm, 1 delighted. */
  joy: number;
  /** Seconds since the last tap. */
  since: number;
  /** Upward speed and turning speed of the body, for parts that lag behind it. */
  vy: number; turn: number;
  t: number;
};
export const freshMood = (): Mood => ({ x: 0, y: 0, wake: 0, joy: 0, since: 99, vy: 0, turn: 0, t: 0 });

export const MoodContext = createContext<{ current: Mood }>({ current: freshMood() });
export const useMood = () => useContext(MoodContext);

export const shade = (hex: string, amount: number) => `#${new THREE.Color(hex).multiplyScalar(amount).getHexString()}`;
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A damped spring stepped once a frame. */
export function useSpring(stiffness = 160, damping = 11, start = 0) {
  return useMemo(() => {
    const spring = { value: start, speed: 0, step(target: number, dt: number) { spring.speed += (-stiffness * (spring.value - target) - damping * spring.speed) * dt; spring.value += spring.speed * dt; return spring.value; } };
    return spring;
  }, [stiffness, damping, start]);
}
export const tick = (delta: number) => Math.min(delta, 1 / 30);

export function Vinyl({ color, rough = 0.34, glow = 0 }: { color: string; rough?: number; glow?: number }) {
  return <meshPhysicalMaterial color={color} roughness={rough} clearcoat={0.6} clearcoatRoughness={0.25} emissive={color} emissiveIntensity={glow} />;
}

type Place = { position?: V3; rotation?: V3 };
export function Box({ size, r = 0.14, color, map, ...rest }: Place & { size: V3; r?: number; color: string; map?: THREE.Texture }) {
  const [w, h, d] = size;
  const geometry = useMemo(() => new RoundedBoxGeometry(w, h, d, 6, r), [w, h, d, r]);
  return <mesh geometry={geometry} castShadow receiveShadow {...rest}>{map ? <meshPhysicalMaterial map={map} roughness={0.35} clearcoat={0.6} /> : <Vinyl color={color} />}</mesh>;
}

export function Pill({ from, to, r, color }: { from: V3; to: V3; r: number; color: string }) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), way = b.clone().sub(a);
    return { position: a.clone().add(b).multiplyScalar(0.5), length: way.length(), quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <mesh position={position} quaternion={quaternion} castShadow><capsuleGeometry args={[r, length, 8, 18]} /><Vinyl color={color} /></mesh>;
}

/** Something loosely attached: it swings behind whatever the body does. */
export function Loose({ at, give = 1, stiffness = 90, damping = 5, children }: { at: V3; give?: number; stiffness?: number; damping?: number; children: ReactNode }) {
  const mood = useMood();
  const group = useRef<THREE.Group>(null);
  const tip = useSpring(stiffness, damping), side = useSpring(stiffness, damping);
  useFrame((_, delta) => {
    const node = group.current, m = mood.current, dt = tick(delta);
    if (!node) return;
    node.rotation.x = tip.step((m.vy * 0.09 - m.joy * 0.05) * give, dt);
    node.rotation.z = side.step((m.turn * -0.12 + Math.sin(m.t * 1.7) * 0.05 + Math.sin(m.t * 13) * 0.16 * m.joy) * give, dt);
  });
  return <group position={at}><group ref={group}>{children}</group></group>;
}

/** Big wet eyes. Lids lift when someone comes near; the lower lids push up in a real smile. */
export function Eyes({ at, gap, r, lid = 0.1, skin, sizes = [1, 1] }: { at: V3; gap: number; r: number; lid?: number; skin: string; sizes?: [number, number] }) {
  const mood = useMood();
  const pupils = useRef<(THREE.Group | null)[]>([]);
  const upper = useRef<(THREE.Mesh | null)[]>([]);
  const lower = useRef<(THREE.Mesh | null)[]>([]);
  const next = useRef(1.5 + Math.random() * 3);
  const rest = useSpring(120, 14, lid);
  useFrame((_, delta) => {
    const m = mood.current;
    if (m.t > next.current + 0.17) next.current = m.t + (Math.random() < 0.2 ? 0.12 : 1.6 + Math.random() * 3.4);
    const into = m.t - next.current;
    const blink = into > 0 ? Math.sin(Math.min(1, into / 0.17) * Math.PI) : 0;
    const open = rest.step(mix(lid, -0.12, Math.max(m.wake, m.joy)), tick(delta));
    pupils.current.forEach((node) => {
      if (!node) return;
      node.rotation.y += (m.x * 0.62 - node.rotation.y) * 0.22;
      node.rotation.x += (-m.y * 0.46 - node.rotation.x) * 0.22;
      node.children[0].scale.setScalar(1 + m.wake * 0.16 + m.joy * 0.1);
    });
    upper.current.forEach((node) => { if (node) node.rotation.x = (Math.max(open, blink) - 0.5) * Math.PI; });
    lower.current.forEach((node) => { if (node) node.rotation.x = Math.PI + (0.56 - Math.max(m.joy * 0.4, m.wake * 0.12)) * Math.PI; });
  });
  return (
    <group position={at}>
      {[-1, 1].map((side, index) => (
        <group key={side} position={[side * gap, 0, 0]} scale={sizes[index]}>
          <mesh castShadow><sphereGeometry args={[r, 36, 36]} /><meshPhysicalMaterial color={PAPER} roughness={0.12} clearcoat={1} /></mesh>
          <group ref={(node) => { pupils.current[index] = node; }}>
            <group>
              <mesh rotation={[Math.PI / 2, 0, 0]}><sphereGeometry args={[r * 1.012, 32, 16, 0, Math.PI * 2, 0, 0.66]} /><meshPhysicalMaterial color={INK} roughness={0.08} clearcoat={1} /></mesh>
              <mesh rotation={[Math.PI / 2 - 0.27, 0.25, 0]}><sphereGeometry args={[r * 1.024, 16, 8, 0, Math.PI * 2, 0, 0.19]} /><meshBasicMaterial color={PAPER} /></mesh>
              <mesh rotation={[Math.PI / 2 + 0.27, -0.24, 0]}><sphereGeometry args={[r * 1.024, 12, 8, 0, Math.PI * 2, 0, 0.09]} /><meshBasicMaterial color={PAPER} /></mesh>
            </group>
          </group>
          {[upper, lower].map((list, which) => <mesh key={which} ref={(node) => { list.current[index] = node; }}><sphereGeometry args={[r * (which ? 1.05 : 1.07), 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshPhysicalMaterial color={skin} roughness={0.4} side={THREE.DoubleSide} /></mesh>)}
        </group>
      ))}
    </group>
  );
}

/** Goes from its resting shape to a wide open laugh. */
export function Mouth({ at, w = 0.26, curve = 0.7, open = 0, chatter = 0, tilt = 0 }: { at: V3; w?: number; curve?: number; open?: number; chatter?: number; tilt?: number }) {
  const mood = useMood();
  const line = useRef<THREE.Mesh>(null), flat = useRef<THREE.Mesh>(null);
  const hole = useRef<THREE.Group>(null);
  const wide = useSpring(190, 12, open);
  useFrame((_, delta) => {
    const m = mood.current;
    const talk = chatter * (0.35 + 0.65 * Math.abs(Math.sin(m.t * 9))) * (Math.sin(m.t * 1.1) > -0.2 ? 1 : 0.1);
    const value = wide.step(Math.max(open, m.wake * 0.5, m.joy, talk), tick(delta));
    const smile = mix(curve, 1, Math.max(m.wake, m.joy));
    if (line.current) { line.current.visible = value < 0.2 && smile >= 0.3; line.current.scale.set(1, smile, 1); }
    if (flat.current) flat.current.visible = value < 0.2 && smile < 0.3;
    if (hole.current) { hole.current.visible = value >= 0.2; hole.current.scale.set(mix(0.82, 1.08, Math.min(1, value)), Math.max(0.2, value), 1); }
  });
  return (
    <group position={at} rotation={[0, 0, tilt]}>
      <mesh ref={line} rotation={[0, 0, Math.PI]}><torusGeometry args={[w * 0.8, 0.042, 14, 32, Math.PI]} /><Vinyl color={INK} /></mesh>
      <mesh ref={flat} rotation={[0, 0, Math.PI / 2]}><capsuleGeometry args={[0.048, w * 1.3, 8, 16]} /><Vinyl color={INK} /></mesh>
      <group ref={hole}>
        <mesh scale={[1, 1.15, 0.42]}><sphereGeometry args={[w, 32, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} /><meshStandardMaterial color={MOUTH} roughness={0.7} side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, -0.012, 0]} scale={[1, 1, 0.42]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[w, 32]} /><meshStandardMaterial color={MOUTH} /></mesh>
        <mesh position={[0, -w * 0.13, w * 0.2]} scale={[1, 0.3, 0.42]}><sphereGeometry args={[w * 0.72, 24, 12]} /><Vinyl color={PAPER} /></mesh>
        <mesh position={[0, -w * 0.82, w * 0.14]} scale={[1, 0.62, 0.55]}><sphereGeometry args={[w * 0.5, 24, 16]} /><Vinyl color="#ff6b88" /></mesh>
      </group>
    </group>
  );
}

export function Cheeks({ at, gap, r = 0.15, shy = false }: { at: V3; gap: number; r?: number; shy?: boolean }) {
  const mood = useMood();
  const group = useRef<THREE.Group>(null);
  useFrame(() => { const m = mood.current; group.current?.children.forEach((node) => { const s = (shy ? 0 : 0.8) + Math.max(m.wake * 0.35, m.joy * 0.5) + (shy ? m.wake * 0.5 : 0); node.scale.set(s * 1.15 + 0.001, s * 0.8 + 0.001, 0.32); }); });
  return <group ref={group} position={at}>{[-gap, gap].map((x) => <mesh key={x} position={[x, 0, 0]} rotation={[0, x * 0.7, 0]}><sphereGeometry args={[r, 24, 16]} /><meshStandardMaterial color="#ff4d78" roughness={0.6} transparent opacity={0.62} depthWrite={false} /></mesh>)}</group>;
}

export function Brow({ at, w = 0.2, angle, color = INK }: { at: V3; w?: number; angle: number; color?: string }) {
  const mood = useMood();
  const group = useRef<THREE.Group>(null);
  useFrame(() => { const m = mood.current, node = group.current; if (!node) return; node.position.y += (at[1] + m.wake * 0.12 + m.joy * 0.05 - node.position.y) * 0.25; node.rotation.z += (angle * (1 - m.wake * 0.9) - node.rotation.z) * 0.2; });
  return <group ref={group} position={at}><mesh rotation={[0, 0, Math.PI / 2]} castShadow><capsuleGeometry args={[0.055, w, 6, 14]} /><Vinyl color={color} /></mesh></group>;
}

/** Little boots that keep still while the body bounces, and dangle when it jumps. */
export function Feet({ x = 0.36, top = 0.45, color = INK }: { x?: number; top?: number; color?: string }) {
  const mood = useMood();
  const feet = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => { const m = mood.current; feet.current.forEach((node, index) => { if (node) { const side = index ? 1 : -1; node.rotation.x = Math.max(-0.7, Math.min(0.7, m.vy * -0.12)) + Math.max(0, Math.sin(m.t * 9 + index * Math.PI)) * 0.34 * m.wake * (Math.abs(m.vy) < 0.2 ? 1 : 0); node.rotation.z = side * m.joy * 0.18; } }); });
  return <>{[-x, x].map((side, index) => (
    <group key={side} ref={(node) => { feet.current[index] = node; }} position={[side, top, 0]}>
      <Pill from={[0, 0.16 - top, 0]} to={[0, 0, 0]} r={0.09} color={color} />
      <mesh position={[0, 0.12 - top, 0.11]} scale={[1, 0.68, 1.45]} castShadow><sphereGeometry args={[0.2, 24, 24]} /><Vinyl color={color} /></mesh>
    </group>
  ))}</>;
}

/** Floating mitts: they rest, wave hello, and go up in the air when it's fun. */
export function Hands({ x, y, z = 0.3, color, busy = false }: { x: number; y: number; z?: number; color: string; busy?: boolean }) {
  const mood = useMood();
  const refs = useRef<(THREE.Group | null)[]>([]);
  const spots = useMemo(() => [-1, 1].map((side) => ({ side, at: new THREE.Vector3(side * x, y, z), speed: new THREE.Vector3() })), [x, y, z]);
  const goal = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    const m = mood.current, dt = tick(delta);
    spots.forEach((spot, index) => {
      const node = refs.current[index];
      if (!node) return;
      const waving = spot.side === 1 && !busy ? m.wake : m.wake * 0.35;
      goal.set(spot.side * (x + waving * 0.16 + m.joy * 0.1), y + Math.sin(m.t * 2.1 + index * 1.4) * 0.05 + waving * 0.75 + m.joy * (0.95 - waving * 0.6) - m.vy * 0.05, z + waving * 0.1);
      goal.x += Math.sin(m.t * 11) * 0.17 * waving * (spot.side === 1 ? 1 : 0.3) + Math.sin(m.t * 17 + index) * 0.07 * m.joy;
      spot.speed.addScaledVector(goal.sub(spot.at), 170 * dt).multiplyScalar(Math.exp(-13 * dt));
      spot.at.addScaledVector(spot.speed, dt);
      node.position.copy(spot.at);
      node.rotation.z = -spot.side * (0.35 + waving * 0.2) + Math.sin(m.t * 11) * 0.5 * waving * (spot.side === 1 ? 1 : 0);
    });
  });
  return <>{spots.map(({ side }, index) => (
    <group key={side} ref={(node) => { refs.current[index] = node; }} position={[side * x, y, z]}>
      <mesh scale={[1, 1.12, 0.8]} castShadow><sphereGeometry args={[0.2, 28, 28]} /><Vinyl color={color} /></mesh>
      <mesh position={[-side * 0.17, 0.05, 0.05]} rotation={[0, 0, side * 0.8]} castShadow><capsuleGeometry args={[0.068, 0.1, 6, 14]} /><Vinyl color={color} /></mesh>
    </group>
  ))}</>;
}
