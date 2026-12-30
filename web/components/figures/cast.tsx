"use client";

import { useFrame } from "@react-three/fiber";
import { type ReactNode, useMemo, useRef } from "react";
import * as THREE from "three";
import { TEAM } from "@/lib/team";
import type { TeammateId } from "@/lib/types";
import { Box, Brow, Cheeks, Eyes, Feet, Hands, INK, Loose, mix, Mouth, MOUTH, PAPER, Pill, shade, tick, useMood, useSpring, type V3, Vinyl } from "./rig";

/** Draws a small repeating picture for tape marks and clapper stripes. */
function usePicture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  return useMemo(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    draw(canvas.getContext("2d")!);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
    return texture;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

const heartShape = () => { const s = new THREE.Shape(); s.moveTo(0, -0.9); s.bezierCurveTo(-1.5, 0.1, -0.9, 1.15, 0, 0.5); s.bezierCurveTo(0.9, 1.15, 1.5, 0.1, 0, -0.9); return s; };
const starShape = () => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.48 : 1; s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; };
const puffy = (shape: THREE.Shape) => new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.16, bevelSegments: 5, curveSegments: 16 }).center();
export const makeHeart = () => puffy(heartShape());
export const makeStar = () => puffy(starShape());

/** Sam is an emoji that hasn't picked an expression yet. Waking him up is the whole job. */
function Sam() {
  const c = TEAM.sam.color;
  return (
    <>
      <Feet />
      <mesh position={[0, 1.35, 0]} castShadow><sphereGeometry args={[1, 64, 64]} /><Vinyl color={c} /></mesh>
      <Loose at={[0, 2.3, 0]} give={3} stiffness={70} damping={4}>
        <Pill from={[0, 0, 0]} to={[-0.13, 0.32, 0]} r={0.042} color={INK} /><Pill from={[0.02, 0, 0]} to={[0.14, 0.25, 0]} r={0.042} color={INK} />
      </Loose>
      <Eyes at={[0, 1.56, 0.78]} gap={0.36} r={0.33} lid={0.44} skin={shade(c, 0.9)} />
      <Cheeks at={[0, 1.2, 0.87]} gap={0.56} shy />
      <Mouth at={[0, 1.08, 0.955]} w={0.3} curve={0.03} />
      <Hands x={1.2} y={0.95} color={c} />
    </>
  );
}

/** Mara is the headphones: she hears what you didn't quite say. */
function Mara() {
  const c = TEAM.mara.color, mood = useMood();
  const cups = useRef<THREE.Group>(null), glasses = useRef<THREE.Group>(null);
  const reach = useSpring(210, 9);
  useFrame((_, delta) => {
    const m = mood.current;
    const beat = Math.max(0, Math.sin(m.t * 5.4)) ** 4;
    cups.current?.children.forEach((node) => node.scale.setScalar(1 + beat * (0.05 + m.wake * 0.1 + m.joy * 0.12)));
    if (glasses.current) { const z = reach.step(m.wake * 0.35 + (m.since < 0.55 ? 1.5 : 0), tick(delta)); glasses.current.scale.set(1 + z * 0.06, 1 + z * 0.06, 1 + z * 1.6); }
  });
  return (
    <>
      <Feet />
      <mesh position={[0, 1.38, 0]} scale={[0.96, 1.04, 0.9]} castShadow><sphereGeometry args={[1, 64, 64]} /><Vinyl color={c} /></mesh>
      <mesh position={[0, 1.5, 0]} castShadow><torusGeometry args={[1.06, 0.1, 20, 64, Math.PI]} /><Vinyl color={INK} rough={0.2} /></mesh>
      <mesh position={[0, 2.5, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><capsuleGeometry args={[0.17, 0.5, 8, 24]} /><Vinyl color="#ff7ab8" /></mesh>
      <group ref={cups}>{[-1, 1].map((side) => (
        <group key={side} position={[side * 1.0, 1.42, 0]} rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow><cylinderGeometry args={[0.43, 0.43, 0.26, 40]} /><Vinyl color={PAPER} /></mesh>
          <mesh position={[0, -side * 0.17, 0]} castShadow><cylinderGeometry args={[0.36, 0.41, 0.2, 40]} /><Vinyl color="#ff7ab8" /></mesh>
        </group>))}</group>
      <Eyes at={[0, 1.58, 0.68]} gap={0.4} r={0.33} lid={0.05} skin={shade(c, 0.85)} />
      <group ref={glasses} position={[0, 1.58, 0.86]}>
        {[-0.4, 0.4].map((x) => <mesh key={x} position={[x, 0, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><latheGeometry args={[[[0.37, -0.05], [0.45, -0.06], [0.47, 0], [0.45, 0.06], [0.37, 0.05], [0.37, -0.05]].map(([a, b]) => new THREE.Vector2(a, b)), 48]} /><meshPhysicalMaterial color={INK} roughness={0.18} clearcoat={1} side={THREE.DoubleSide} /></mesh>)}
      </group>
      <Cheeks at={[0, 1.12, 0.78]} gap={0.52} r={0.14} />
      <Mouth at={[0, 1.02, 0.83]} w={0.22} curve={0.8} />
      <Hands x={1.12} y={0.86} color={c} />
    </>
  );
}

/** Idris is the clapperboard: clap, and it's decided. */
function Idris() {
  const c = TEAM.idris.color, mood = useMood();
  const arm = useRef<THREE.Group>(null);
  const hinge = useSpring(420, 17, 0.3);
  const stripes = usePicture(512, 64, (ctx) => { ctx.fillStyle = PAPER; ctx.fillRect(0, 0, 512, 64); ctx.fillStyle = INK; for (let x = -64; x < 560; x += 128) { ctx.beginPath(); ctx.moveTo(x, 64); ctx.lineTo(x + 64, 64); ctx.lineTo(x + 112, 0); ctx.lineTo(x + 48, 0); ctx.fill(); } });
  useFrame((_, delta) => {
    const m = mood.current, own = m.t % 5.2;
    const shut = m.since < 0.24 || (m.since > 0.5 && m.since < 0.68) || own < 0.16;
    if (arm.current) arm.current.rotation.z = Math.max(0, hinge.step(shut ? 0 : 0.26 + m.wake * 0.36, tick(delta)));
  });
  return (
    <>
      <Feet x={0.46} top={0.42} />
      <Box size={[2.1, 1.5, 0.86]} r={0.36} position={[0, 1.14, 0]} color={c} />
      <Box size={[2.14, 0.32, 0.8]} r={0.1} position={[0, 1.98, 0]} color={PAPER} map={stripes} />
      <group ref={arm} position={[-1.0, 2.16, 0]}><Box size={[2.14, 0.32, 0.8]} r={0.1} position={[1.0, 0.16, 0]} color={PAPER} map={stripes} /><mesh rotation={[Math.PI / 2, 0, 0]} position={[0.08, 0, 0]}><cylinderGeometry args={[0.11, 0.11, 0.92, 24]} /><Vinyl color="#ffc91f" /></mesh></group>
      <Eyes at={[0, 1.36, 0.32]} gap={0.38} r={0.31} lid={0.24} skin={shade(c, 0.86)} />
      <Brow at={[-0.4, 1.72, 0.52]} w={0.26} angle={-0.3} /><Brow at={[0.4, 1.72, 0.52]} w={0.26} angle={0.3} />
      <Cheeks at={[0, 0.98, 0.43]} gap={0.68} r={0.14} />
      <Mouth at={[0.05, 0.86, 0.42]} w={0.25} curve={0.55} tilt={0.13} />
      <Hands x={1.32} y={0.9} color={c} />
    </>
  );
}

/** Juno is the scissors: all mouth, and what she eats is filler. Her tongue is a strip of film. */
function Juno() {
  const c = TEAM.juno.color, mood = useMood();
  const jaw = useRef<THREE.Group>(null);
  const bite = useSpring(330, 15, 0.45);
  const film = usePicture(96, 384, (ctx) => { ctx.fillStyle = INK; ctx.fillRect(0, 0, 96, 384); for (let y = 6; y < 384; y += 64) { ctx.fillStyle = PAPER; ctx.beginPath(); ctx.roundRect(22, y, 52, 50, 8); ctx.fill(); for (const x of [6, 80]) for (const o of [4, 32]) { ctx.beginPath(); ctx.roundRect(x, y + o, 10, 14, 3); ctx.fill(); } } });
  const tongue = useMemo(() => { const curve = new THREE.CatmullRomCurve3([[0, 0.06, 0.2], [0, 0.14, 0.75], [0, 0.02, 1.12], [0, -0.35, 1.26], [0, -0.62, 1.4]].map((p) => new THREE.Vector3(...(p as V3)))); const n = 30, at: number[] = [], uv: number[] = [], index: number[] = []; for (let i = 0; i <= n; i++) { const p = curve.getPoint(i / n); for (const s of [-1, 1]) { at.push(s * 0.3, p.y, p.z); uv.push((s + 1) / 2, i / n); } if (i < n) { const a = i * 2; index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals(); return g; }, []);
  useFrame((_, delta) => {
    const m = mood.current;
    const beat = m.wake > 0.35 ? (Math.sin(m.t * 15) > 0 ? 0.62 : 0.16) : (m.t * 1.25) % 2 < 0.22 ? 0.1 : 0.46;
    const target = m.since < 0.32 ? 0.98 : m.since < 0.55 ? 0 : beat;
    if (jaw.current) jaw.current.rotation.x = -Math.max(0.03, bite.step(target, tick(delta)));
  });
  const teeth = Array.from({ length: 6 }, (_, index) => -0.95 + index * 0.38);
  const row = (up: boolean) => teeth.map((a, index) => <mesh key={a} position={[Math.sin(a) * 0.87, up ? 0.06 : -0.06, Math.cos(a) * 0.87]} rotation={[0, a, 0]} scale={[1, index % 2 ? 1 : 1.25, 0.7]} castShadow><capsuleGeometry args={[0.12, 0.09, 8, 18]} /><Vinyl color={PAPER} rough={0.2} /></mesh>);
  return (
    <>
      <Feet />
      <group position={[0, 1.22, 0]}>
        <mesh castShadow><sphereGeometry args={[1, 56, 28, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} /><Vinyl color={c} /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.985, 48]} /><meshStandardMaterial color={MOUTH} roughness={0.6} /></mesh>
        {row(true)}
        <Loose at={[0, 0, 0]} give={0.8} stiffness={60} damping={4}><mesh geometry={tongue} castShadow><meshPhysicalMaterial map={film} roughness={0.35} clearcoat={0.5} side={THREE.DoubleSide} /></mesh></Loose>
        <group ref={jaw} position={[0, 0.02, -0.74]}>
          <group position={[0, 0, 0.74]}>
            <mesh castShadow><sphereGeometry args={[1, 56, 28, 0, Math.PI * 2, 0, Math.PI / 2]} /><Vinyl color={c} /></mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}><circleGeometry args={[0.985, 48]} /><meshStandardMaterial color={MOUTH} roughness={0.6} /></mesh>
            {row(false)}
            <Eyes at={[0, 0.9, 0.4]} gap={0.36} r={0.35} lid={0.12} skin={shade(c, 0.9)} />
            <Cheeks at={[0, 0.34, 0.8]} gap={0.55} r={0.14} />
          </group>
        </group>
      </group>
      <Hands x={1.22} y={0.8} color={c} />
    </>
  );
}

/** Vera is the magnifying glass: she goes looking for the minute you really said it. */
function Vera() {
  const c = TEAM.vera.color, mood = useMood();
  const glass = useRef<THREE.Group>(null), big = useRef<THREE.Group>(null);
  const grow = useSpring(170, 9);
  useFrame((_, delta) => {
    const m = mood.current, g = grow.step(m.wake * 0.16 + (m.since < 0.7 ? 0.42 : 0), tick(delta));
    big.current?.scale.setScalar(1 + g);
    if (glass.current) { glass.current.position.x += (0.36 + m.x * 0.1 - glass.current.position.x) * 0.16; glass.current.position.y += (1.62 + m.y * 0.09 + Math.sin(m.t * 1.6) * 0.03 - glass.current.position.y) * 0.16; glass.current.rotation.z = m.x * -0.14 + Math.sin(m.t * 12) * 0.08 * m.joy; glass.current.scale.setScalar(1 + g * 0.5); }
  });
  return (
    <>
      <Feet x={0.32} />
      <mesh position={[0, 1.36, 0]} castShadow><capsuleGeometry args={[0.86, 0.6, 20, 56]} /><Vinyl color={c} /></mesh>
      <Loose at={[-0.1, 2.36, 0]} give={0.9} stiffness={70}>
        <mesh scale={[1, 0.72, 1]} castShadow><sphereGeometry args={[0.66, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} /><Vinyl color="#ffc91f" /></mesh>
        <mesh position={[0, 0.03, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[0.62, 0.075, 16, 48]} /><Vinyl color={INK} /></mesh>
        <mesh position={[0, -0.02, 0.62]} rotation={[0.24, 0, 0]} scale={[1, 0.14, 0.72]} castShadow><sphereGeometry args={[0.52, 32, 16]} /><Vinyl color="#ffc91f" /></mesh>
        <mesh position={[0, 0.48, 0]} castShadow><sphereGeometry args={[0.1, 20, 20]} /><Vinyl color={INK} /></mesh>
      </Loose>
      <Eyes at={[-0.37, 1.66, 0.72]} gap={0} r={0.13} lid={0.1} skin={shade(c, 0.85)} sizes={[1.9, 0.001]} />
      <group ref={big} position={[0.34, 1.64, 0.68]}><Eyes at={[0, 0, 0]} gap={0} r={0.2} lid={0.04} skin={shade(c, 0.85)} sizes={[1.95, 0.001]} /></group>
      <group ref={glass} position={[0.36, 1.62, 1.12]}>
        <mesh castShadow><torusGeometry args={[0.52, 0.085, 22, 60]} /><Vinyl color="#ffc91f" /></mesh>
        <mesh><circleGeometry args={[0.5, 40]} /><meshBasicMaterial color={PAPER} transparent opacity={0.13} depthWrite={false} /></mesh>
        <mesh position={[-0.2, 0.22, 0.01]} rotation={[0, 0, 0.75]}><capsuleGeometry args={[0.035, 0.16, 6, 12]} /><meshBasicMaterial color={PAPER} transparent opacity={0.85} /></mesh>
        <Pill from={[0.4, -0.4, 0]} to={[0.72, -0.76, 0]} r={0.1} color={INK} />
        <mesh position={[0.74, -0.74, 0.06]} scale={[1, 1.1, 0.85]} castShadow><sphereGeometry args={[0.21, 28, 28]} /><Vinyl color={c} /></mesh>
      </group>
      <Cheeks at={[0, 1.18, 0.78]} gap={0.48} r={0.13} />
      <Mouth at={[-0.12, 1.12, 0.84]} w={0.21} curve={0.6} />
      <Hand x={-1.06} y={0.98} color={c} />
    </>
  );
}

/** One free hand, for whoever is already holding something. */
function Hand({ x, y, color }: { x: number; y: number; color: string }) {
  const mood = useMood(), ref = useRef<THREE.Group>(null), up = useSpring(150, 10);
  useFrame((_, delta) => { const m = mood.current; if (ref.current) { const u = up.step(Math.max(m.wake * 0.8, m.joy), tick(delta)); ref.current.position.set(x * (1 + u * 0.12) + Math.sin(m.t * 11) * 0.14 * u, y + u * 0.8 + Math.sin(m.t * 2) * 0.05, 0.3); } });
  return <group ref={ref} position={[x, y, 0.3]}><mesh scale={[1, 1.12, 0.8]} castShadow><sphereGeometry args={[0.2, 28, 28]} /><Vinyl color={color} /></mesh></group>;
}

/** Odette is the thread: one line that runs through everything you've made. */
function Odette() {
  const c = TEAM.odette.color, mood = useMood();
  const tail = useRef<THREE.Group>(null);
  const thread = useMemo(() => new THREE.CatmullRomCurve3([[0, 0, 0], [0.42, -0.12, 0.05], [0.72, -0.5, 0], [0.62, -0.86, 0.2], [0.95, -0.98, 0.5], [1.32, -0.86, 0.3], [1.2, -0.62, 0.1], [0.98, -0.8, 0.25], [1.5, -1.0, 0.55]].map((p) => new THREE.Vector3(...(p as V3)))), []);
  useFrame(() => { const m = mood.current; if (tail.current) { tail.current.rotation.y = Math.sin(m.t * (2 + m.wake * 6)) * (0.1 + m.wake * 0.3 + m.joy * 0.3); tail.current.rotation.z = m.wake * 0.28 + m.joy * 0.5 + Math.sin(m.t * 7) * 0.12 * m.joy; } });
  return (
    <>
      <Feet x={0.42} top={0.3} />
      {[0.44, 2.2].map((y, index) => <group key={y} position={[0, y, 0]}><mesh castShadow receiveShadow><cylinderGeometry args={[0.98, 0.98, 0.1, 64]} /><Vinyl color={PAPER} /></mesh><mesh rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[0.96, 0.15, 24, 72]} /><Vinyl color={PAPER} /></mesh>{index === 1 && <mesh position={[0, 0.1, 0]} castShadow><sphereGeometry args={[0.32, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><Vinyl color="#ffc91f" /></mesh>}</group>)}
      <Loose at={[0.52, 2.3, 0.1]} give={1.8} stiffness={75} damping={4}><group rotation={[0, 0, -0.42]}><mesh position={[0, 0.34, 0]} castShadow><cylinderGeometry args={[0.045, 0.02, 0.9, 16]} /><meshPhysicalMaterial color="#dfe3ee" metalness={0.75} roughness={0.2} /></mesh><mesh position={[0, 0.84, 0]} scale={[0.6, 1, 0.6]} castShadow><torusGeometry args={[0.1, 0.035, 12, 24]} /><meshPhysicalMaterial color="#dfe3ee" metalness={0.75} roughness={0.2} /></mesh></group></Loose>
      {Array.from({ length: 8 }, (_, index) => { const k = (index - 3.5) / 3.5; return <mesh key={index} position={[0, 0.7 + index * 0.178, 0]} rotation={[Math.PI / 2 + 0.03, 0, 0]} castShadow><torusGeometry args={[0.82 - k * k * 0.1, 0.125, 18, 64]} /><Vinyl color={c} /></mesh>; })}
      <mesh position={[0, 1.32, 0]}><cylinderGeometry args={[0.76, 0.76, 1.3, 40]} /><Vinyl color={shade(c, 0.8)} /></mesh>
      <group ref={tail} position={[0.82, 1.0, 0.1]}><mesh castShadow><tubeGeometry args={[thread, 100, 0.06, 12]} /><Vinyl color={c} /></mesh></group>
      <Eyes at={[0, 1.5, 0.76]} gap={0.36} r={0.32} lid={0.14} skin={shade(c, 0.9)} />
      <Cheeks at={[0, 1.13, 0.9]} gap={0.5} r={0.15} />
      <Mouth at={[0, 1.06, 0.95]} w={0.2} curve={0.95} />
      <Hands x={1.2} y={0.98} color={c} />
    </>
  );
}

/** Nadia is the tape measure: she doesn't guess, she stretches out and checks. */
function Nadia() {
  const c = TEAM.nadia.color, mood = useMood();
  const swing = useRef<THREE.Group>(null), tape = useRef<THREE.Mesh>(null), end = useRef<THREE.Group>(null);
  const out = useSpring(260, 13, 0.25), aim = useSpring(110, 12);
  const marks = usePicture(1024, 96, (ctx) => { ctx.fillStyle = "#ffc91f"; ctx.fillRect(0, 0, 1024, 96); ctx.fillStyle = INK; ctx.font = "800 44px sans-serif"; for (let i = 0; i <= 32; i++) ctx.fillRect(i * 32, 0, 5, i % 4 ? 26 : 46); for (let i = 1; i < 8; i++) ctx.fillText(String(i), i * 128 - 34, 86); });
  useFrame((_, delta) => {
    const m = mood.current, dt = tick(delta);
    const shot = m.since < 0.42 ? 1.75 : m.since < 0.7 ? 0.05 : 0.22 + m.wake * 0.72 + Math.sin(m.t * 7) * 0.07 * m.wake;
    const length = Math.max(0.04, out.step(shot, dt));
    if (tape.current) { tape.current.scale.x = length; tape.current.position.x = length / 2; (tape.current.material as THREE.MeshPhysicalMaterial).map!.repeat.x = length / 1.8; }
    if (end.current) end.current.position.x = length;
    if (swing.current) swing.current.rotation.z = aim.step(Math.max(-0.5, Math.min(0.75, m.y * 0.7)), dt);
  });
  useMemo(() => { marks.wrapS = THREE.RepeatWrapping; }, [marks]);
  return (
    <group position={[-0.12, 0, 0]}>
      <Feet x={0.42} top={0.4} />
      <Box size={[1.95, 1.95, 1.0]} r={0.48} position={[0, 1.28, 0]} color={c} />
      <mesh position={[0, 1.28, 0.34]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.84, 0.88, 0.36, 64]} /><Vinyl color="#6f8dff" /></mesh>
      <Loose at={[0.15, 2.24, 0]} give={0.7}><Box size={[0.62, 0.24, 0.5]} r={0.1} position={[0, 0.06, 0]} color="#ffc91f" /></Loose>
      <group ref={swing} position={[0.82, 0.78, 0.1]}>
        <mesh ref={tape} castShadow><boxGeometry args={[1, 0.3, 0.05]} /><meshPhysicalMaterial map={marks} roughness={0.35} clearcoat={0.5} /></mesh>
        <group ref={end}><Box size={[0.12, 0.42, 0.2]} r={0.05} color="#dfe3ee" /></group>
      </group>
      <Eyes at={[0, 1.5, 0.42]} gap={0.35} r={0.31} lid={0.3} skin="#6280f5" />
      <Brow at={[0.36, 1.92, 0.6]} w={0.22} angle={0.22} />
      <Cheeks at={[0, 1.1, 0.5]} gap={0.55} r={0.13} />
      <Mouth at={[0, 1.0, 0.5]} w={0.2} curve={0.45} tilt={0.12} />
      <Hand x={-1.3} y={0.95} color={c} />
    </group>
  );
}

/** Kiki is the spring toy: the first second has to jump. */
function Kiki() {
  const c = TEAM.kiki.color, mood = useMood();
  const coil = useRef<THREE.Group>(null), head = useRef<THREE.Group>(null);
  const stretch = useSpring(150, 5.5, 1);
  const helix = useMemo(() => new THREE.CatmullRomCurve3(Array.from({ length: 150 }, (_, index) => { const t = index / 149, a = t * Math.PI * 9; return new THREE.Vector3(Math.cos(a) * 0.5, t, Math.sin(a) * 0.5); })), []);
  useFrame((_, delta) => {
    const m = mood.current;
    const length = Math.max(0.28, stretch.step(0.86 + Math.sin(m.t * (4.6 + m.wake * 4.6)) * (0.13 + m.wake * 0.16) + (m.since < 0.14 ? -0.95 : m.since < 0.42 ? 1.05 : 0), tick(delta)));
    if (coil.current) coil.current.scale.y = length;
    if (head.current) { head.current.position.y = 0.22 + length + 0.66; head.current.position.x = m.x * 0.16; head.current.rotation.z = -m.x * 0.16; }
  });
  return (
    <>
      <Feet x={0.42} top={0.26} color="#ff7ab8" />
      <group ref={coil} position={[0, 0.22, 0]}><mesh castShadow><tubeGeometry args={[helix, 260, 0.09, 12]} /><Vinyl color="#ff7ab8" /></mesh></group>
      <group ref={head} position={[0, 1.74, 0]}>
        <mesh castShadow><sphereGeometry args={[0.84, 56, 56]} /><Vinyl color={c} /></mesh>
        <Loose at={[0, 0.76, 0]} give={2.4} stiffness={80} damping={4}>{([[-0.26, 0.42, 0.5], [0, 0.6, 0], [0.26, 0.42, -0.5]] as V3[]).map(([x, h, a]) => <mesh key={x} position={[x, h * 0.42, 0]} rotation={[0, 0, a]} scale={[1, h * 2.6, 1]} castShadow><sphereGeometry args={[0.17, 24, 24]} /><Vinyl color={x ? "#ffc91f" : "#ff7ab8"} /></mesh>)}</Loose>
        <Eyes at={[0, 0.14, 0.58]} gap={0.33} r={0.33} lid={-0.05} skin={shade(c, 0.9)} />
        <Cheeks at={[0, -0.22, 0.72]} gap={0.5} r={0.14} />
        <Mouth at={[0, -0.24, 0.76]} w={0.25} curve={1} open={0.62} />
        <Hands x={1.05} y={-0.3} color={c} />
      </group>
    </>
  );
}

/** Lune is the night light: the mood you'd want to send to someone. */
function Lune() {
  const c = TEAM.lune.color, mood = useMood();
  const body = useRef<THREE.MeshPhysicalMaterial>(null), halo = useRef<THREE.Mesh>(null);
  const glow = useSpring(60, 9);
  const star = useMemo(makeStar, []);
  const geometry = useMemo(() => { const s = new THREE.Shape(); s.absarc(0, 0, 1.16, 0.72, Math.PI * 2 - 0.72, false); s.absarc(0.72, 0, 0.78, Math.PI * 2 - 1.36, 1.36, true); return new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: true, bevelSize: 0.17, bevelThickness: 0.24, bevelSegments: 12, curveSegments: 72 }).translate(0, 0, -0.25); }, []);
  useFrame((_, delta) => { const m = mood.current, g = glow.step(0.1 + m.wake * 0.42 + m.joy * 0.4, tick(delta)); if (body.current) body.current.emissiveIntensity = Math.max(0, g); if (halo.current) { halo.current.scale.setScalar(1 + g * 0.32 + Math.sin(m.t * 2) * 0.02); (halo.current.material as THREE.MeshBasicMaterial).opacity = g * 0.42; } });
  return (
    <group position={[0.16, 1.62, 0]}>
      <mesh ref={halo} position={[0, 0, -0.6]}><circleGeometry args={[1.5, 64]} /><meshBasicMaterial color="#fff1b8" transparent opacity={0} depthWrite={false} /></mesh>
      <group rotation={[0, 0.12, -0.14]}>
        <mesh geometry={geometry} castShadow><meshPhysicalMaterial ref={body} color={c} emissive="#c58cff" emissiveIntensity={0.1} roughness={0.36} clearcoat={0.6} /></mesh>
        {[-1, 1].map((side) => <mesh key={side} position={[0.86, side * 0.8, 0]} scale={[1, 1, 1.45]} castShadow><sphereGeometry args={[0.27, 32, 32]} /><Vinyl color={c} /></mesh>)}
        <Eyes at={[-0.5, 0.2, 0.4]} gap={0.29} r={0.27} lid={0.34} skin={shade(c, 0.9)} />
        <Cheeks at={[-0.5, -0.14, 0.5]} gap={0.4} r={0.13} />
        <Mouth at={[-0.48, -0.16, 0.5]} w={0.16} curve={1} />
        <Loose at={[0.68, 0.92, 0.05]} give={2.6} stiffness={34} damping={1.6}><Pill from={[0, 0, 0]} to={[0, -0.62, 0]} r={0.016} color={PAPER} /><mesh geometry={star} position={[0, -0.86, 0]} scale={0.25} castShadow><Vinyl color="#ffc91f" glow={0.25} /></mesh></Loose>
        <Hands x={1.42} y={-0.42} z={0.25} color={c} />
      </group>
    </group>
  );
}

/** Theo is the old television: what the title promised is what's on. */
function Theo() {
  const c = TEAM.theo.color, mood = useMood();
  const screen = useRef<THREE.MeshPhysicalMaterial>(null), knob = useRef<THREE.Group>(null);
  const glass = useMemo(() => { const w = 0.8, h = 0.54, k = 0.4, q = new THREE.Shape(); q.moveTo(-w + k, -h); q.lineTo(w - k, -h); q.quadraticCurveTo(w, -h, w, -h + k); q.lineTo(w, h - k); q.quadraticCurveTo(w, h, w - k, h); q.lineTo(-w + k, h); q.quadraticCurveTo(-w, h, -w, h - k); q.lineTo(-w, -h + k); q.quadraticCurveTo(-w, -h, -w + k, -h); return new THREE.ExtrudeGeometry(q, { depth: 0.06, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.07, bevelSegments: 8, curveSegments: 24 }); }, []);
  const [off, on] = useMemo(() => [new THREE.Color("#d8f3ee"), new THREE.Color("#fff3c4")], []);
  useFrame(() => { const m = mood.current; if (screen.current) { screen.current.color.lerpColors(off, on, m.wake); screen.current.emissive.copy(screen.current.color); screen.current.emissiveIntensity = m.wake * 0.35 + (m.since < 0.5 ? Math.abs(Math.sin(m.since * 34)) * 0.5 : 0); } if (knob.current) knob.current.rotation.z = m.t * (0.2 + m.wake * 5); });
  return (
    <>
      <Feet x={0.55} top={0.42} />
      <Box size={[2.4, 1.72, 1.05]} r={0.46} position={[0, 1.24, 0]} color={c} />
      <group position={[-0.16, 1.25, 0.48]}><mesh scale={[1, 1, 1]} castShadow><primitive object={glass} attach="geometry" /><meshPhysicalMaterial ref={screen} color="#d8f3ee" roughness={0.2} clearcoat={1} /></mesh></group>
      <Eyes at={[-0.16, 1.4, 0.44]} gap={0.34} r={0.28} lid={0.1} skin="#bfe4dd" />
      <Cheeks at={[-0.16, 1.05, 0.62]} gap={0.5} r={0.12} />
      <Mouth at={[-0.16, 1.02, 0.62]} w={0.2} curve={0.85} />
      <group ref={knob} position={[0.94, 1.5, 0.52]}><mesh rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.13, 0.15, 0.14, 28]} /><Vinyl color="#ffc91f" /></mesh><mesh position={[0, 0.05, 0.08]}><boxGeometry args={[0.035, 0.12, 0.03]} /><Vinyl color={INK} /></mesh></group>
      <mesh position={[0.94, 1.08, 0.52]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.1, 0.12, 0.12, 28]} /><Vinyl color={PAPER} /></mesh>
      {[-1, 1].map((side) => <Loose key={side} at={[side * 0.14, 2.05, 0]} give={2.2} stiffness={70} damping={3}><Pill from={[0, 0, 0]} to={[side * 0.42, 0.52, 0]} r={0.042} color={INK} /><mesh position={[side * 0.45, 0.57, 0]} castShadow><sphereGeometry args={[0.14, 24, 24]} /><Vinyl color={side > 0 ? "#ffc91f" : "#ff7ab8"} /></mesh></Loose>)}
      <Hands x={1.46} y={0.86} color={c} />
    </>
  );
}

/** Priya is the morning coffee: something you can use before nine. */
function Priya() {
  const c = TEAM.priya.color, mood = useMood();
  const coffee = useRef<THREE.Mesh>(null), steam = useRef<THREE.Group>(null);
  const slosh = useSpring(90, 3.2);
  const heart = useMemo(makeHeart, []);
  const cup = useMemo(() => new THREE.SplineCurve([[0.001, 0.36], [0.55, 0.36], [0.82, 0.46], [0.94, 0.72], [0.98, 1.2], [1.0, 1.98], [0.97, 2.05], [0.9, 2.03], [0.88, 1.9]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(64), []);
  useFrame((_, delta) => {
    const m = mood.current;
    if (coffee.current) { coffee.current.rotation.x = -Math.PI / 2 + slosh.step(m.vy * 0.05 + m.x * 0.05, tick(delta)); coffee.current.rotation.y = Math.sin(m.t * 6) * 0.1 * (m.wake + m.joy); }
    steam.current?.children.forEach((node, index) => { const p = (m.t * (0.26 + m.wake * 0.16) + index / 4) % 1; node.position.set(Math.sin(p * 6 + index * 2) * 0.18 + (index - 1.5) * 0.2, 2.1 + p * 0.95, 0); node.scale.setScalar(Math.sin(p * Math.PI) * (0.1 + m.wake * 0.06 + m.joy * 0.06) + 0.0001); node.rotation.z = Math.sin(m.t * 2 + index) * 0.3; });
  });
  return (
    <>
      <Feet x={0.38} top={0.42} />
      <mesh castShadow><latheGeometry args={[cup, 72]} /><meshPhysicalMaterial color={c} roughness={0.3} clearcoat={0.7} side={THREE.DoubleSide} /></mesh>
      <mesh ref={coffee} position={[0, 1.93, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.89, 48]} /><meshPhysicalMaterial color="#6a3517" roughness={0.12} clearcoat={1} /></mesh>
      <mesh position={[-1.0, 1.28, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><torusGeometry args={[0.38, 0.13, 20, 48, Math.PI]} /><Vinyl color={c} /></mesh>
      <group ref={steam}>{[0, 1, 2, 3].map((key) => <mesh key={key} geometry={heart}><meshStandardMaterial color={PAPER} roughness={0.7} transparent opacity={0.92} /></mesh>)}</group>
      <Loose at={[0.88, 1.98, 0.42]} give={1.6} stiffness={50} damping={3}><Pill from={[0, 0, 0]} to={[0.05, -0.4, 0.06]} r={0.02} color={INK} /><group position={[0.06, -0.6, 0.1]} rotation={[0, 0.85, 0]}><Box size={[0.42, 0.32, 0.06]} r={0.03} color={PAPER} /><mesh position={[0, 0.0, 0.05]} geometry={heart} scale={0.07}><Vinyl color="#d1281e" /></mesh></group></Loose>
      <Eyes at={[-0.08, 1.38, 0.76]} gap={0.35} r={0.32} lid={0.1} skin={shade(c, 0.92)} />
      <Cheeks at={[-0.08, 1.0, 0.88]} gap={0.52} r={0.15} />
      <Mouth at={[-0.08, 0.95, 0.92]} w={0.23} curve={0.9} />
      <Hand x={1.22} y={0.9} color={c} />
    </>
  );
}

/** Dex is the speech bubble: he's only happy once somebody answers. */
function Dex() {
  const c = TEAM.dex.color, mood = useMood();
  const reply = useRef<THREE.Group>(null), dots = useRef<THREE.Group>(null);
  const pop = useSpring(240, 10);
  useFrame((_, delta) => { const m = mood.current; if (reply.current) { reply.current.scale.setScalar(Math.max(0.001, pop.step(m.wake > 0.35 || m.since < 1.6 ? 1 : 0, tick(delta)))); reply.current.position.y = 2.62 + Math.sin(m.t * 3) * 0.05; } dots.current?.children.forEach((node, index) => { node.position.y = Math.max(0, Math.sin(m.t * 8 - index * 0.9)) * 0.09; }); });
  return (
    <>
      <Feet x={0.36} />
      <Box size={[2.3, 1.6, 1.12]} r={0.54} position={[0, 1.34, 0]} color={c} />
      <Loose at={[-0.66, 0.74, 0.1]} give={0.9}><mesh rotation={[0, 0, 2.55]} position={[-0.2, -0.16, 0]} castShadow><coneGeometry args={[0.34, 0.74, 40]} /><Vinyl color={c} /></mesh></Loose>
      <Eyes at={[0, 1.58, 0.44]} gap={0.38} r={0.33} lid={0.08} skin={shade(c, 0.9)} />
      <Brow at={[-0.42, 2.0, 0.62]} w={0.22} angle={0.1} /><Brow at={[0.42, 2.1, 0.62]} w={0.22} angle={-0.35} />
      <Cheeks at={[0, 1.14, 0.56]} gap={0.66} r={0.14} />
      <Mouth at={[0, 1.12, 0.55]} w={0.27} curve={0.9} open={0.3} chatter={0.7} />
      <group ref={reply} position={[1.12, 2.62, 0.2]} scale={0.001}><Box size={[0.82, 0.52, 0.34]} r={0.17} color={INK} /><mesh position={[-0.2, -0.3, 0]} rotation={[0, 0, 2.7]}><coneGeometry args={[0.13, 0.28, 24]} /><Vinyl color={INK} /></mesh><group ref={dots}>{[-0.2, 0, 0.2].map((x) => <mesh key={x} position={[x, 0, 0.19]}><sphereGeometry args={[0.065, 16, 16]} /><Vinyl color={PAPER} /></mesh>)}</group></group>
      <Hands x={1.42} y={0.92} color={c} />
    </>
  );
}

export const FIGURES: Record<TeammateId, () => ReactNode> = { mara: Mara, idris: Idris, juno: Juno, sam: Sam, vera: Vera, odette: Odette, nadia: Nadia, kiki: Kiki, lune: Lune, theo: Theo, priya: Priya, dex: Dex };

/** How each one carries itself: breathing, sway, how often it acts up, and whether it floats. */
export const TEMPER: Record<TeammateId, { breathe: number; pace: number; sway: number; restless: number; float?: boolean; burst: "star" | "heart" | "chip" | "dot"; colors: string[] }> = {
  sam: { breathe: 0.022, pace: 1.5, sway: 0.02, restless: 11, burst: "star", colors: ["#ff7ab8", "#fffdf7", "#2f5bff"] },
  mara: { breathe: 0.03, pace: 5.4, sway: 0.035, restless: 7, burst: "dot", colors: ["#ff7ab8", "#ffc91f", "#fffdf7"] },
  idris: { breathe: 0.018, pace: 1.8, sway: 0.015, restless: 9, burst: "star", colors: ["#ffc91f", "#fffdf7", "#17121c"] },
  juno: { breathe: 0.034, pace: 3.9, sway: 0.03, restless: 5, burst: "chip", colors: ["#17121c", "#fffdf7", "#ffc91f"] },
  vera: { breathe: 0.022, pace: 2, sway: 0.03, restless: 7, burst: "dot", colors: ["#ffc91f", "#b4e02b", "#fffdf7"] },
  odette: { breathe: 0.025, pace: 2.1, sway: 0.05, restless: 8, burst: "heart", colors: ["#ff7ab8", "#fffdf7", "#ffc91f"] },
  nadia: { breathe: 0.02, pace: 2.4, sway: 0.015, restless: 8, burst: "chip", colors: ["#ffc91f", "#fffdf7", "#8fa8ff"] },
  kiki: { breathe: 0.03, pace: 4.6, sway: 0.05, restless: 3.6, burst: "star", colors: ["#ff7ab8", "#ffc91f", "#fffdf7"] },
  lune: { breathe: 0.022, pace: 1.3, sway: 0.05, restless: 10, float: true, burst: "star", colors: ["#ffc91f", "#fff1b8", "#fffdf7"] },
  theo: { breathe: 0.024, pace: 2.2, sway: 0.045, restless: 8, burst: "heart", colors: ["#ffc91f", "#ff7ab8", "#fffdf7"] },
  priya: { breathe: 0.024, pace: 2, sway: 0.03, restless: 8, burst: "heart", colors: ["#fffdf7", "#d1281e", "#ff7ab8"] },
  dex: { breathe: 0.03, pace: 3.4, sway: 0.035, restless: 5, burst: "chip", colors: ["#17121c", "#fffdf7", "#ff7ab8"] },
};
export { mix };
