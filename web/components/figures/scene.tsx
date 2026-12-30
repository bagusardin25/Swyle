"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { scroll } from "@/lib/scroll";
import type { TeammateId } from "@/lib/types";
import { FIGURES, makeHeart, makeStar, TEMPER } from "./cast";
import { paint, prepare, rendererFor, retire } from "./engine";
import { ANTIC, ARRIVE, type Move, type Pose, REST } from "./moves";
import { pointer } from "./pointer";
import { freshMood, mix, MoodContext, tick, useSpring } from "./rig";
import { type Feel, type Touch, VIEW } from "./size";

/** Steps back until everyone fits, and keeps their feet near the bottom edge. */
function Frame({ zoom, need, bleed, sky }: { zoom: number; need: number; bleed: number; sky: number }) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => {
    const high = Math.max(1, size.height - sky), wide = Math.max(1, size.width - bleed * 2);
    const tall = Math.max(VIEW / zoom, need / (wide / high)) * (size.height / high), middle = tall / 2 - 0.42;
    camera.position.set(0, middle + 0.38, (tall / VIEW) * 8.4); camera.lookAt(0, middle, 0); camera.updateProjectionMatrix(); invalidate();
  }, [camera, size, zoom, need, bleed, sky, invalidate]);
  return null;
}

function Studio({ shadow }: { shadow: number }) {
  return (
    <>
      <directionalLight position={[-2.4, 8, 5.4]} intensity={2.1} castShadow shadow-mapSize={[1024, 1024]} shadow-radius={7} shadow-bias={-0.0004} shadow-normalBias={0.03}><orthographicCamera attach="shadow-camera" args={[-9, 9, 6, -4, 0.1, 30]} /></directionalLight>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[40, 20]} /><shadowMaterial transparent opacity={shadow} /></mesh>
    </>
  );
}

/** A small burst of whatever that figure is made of. */
function Burst({ id, fire }: { id: TeammateId; fire: RefObject<number> }) {
  const { burst, colors } = TEMPER[id];
  const mesh = useRef<THREE.InstancedMesh>(null), seen = useRef(0), age = useRef(9);
  const geometry = useMemo(() => (burst === "heart" ? makeHeart() : burst === "star" ? makeStar() : burst === "chip" ? new THREE.BoxGeometry(1.5, 1.05, 0.2) : new THREE.SphereGeometry(0.75, 20, 16)), [burst]);
  const bits = useMemo(() => Array.from({ length: 18 }, () => ({ v: new THREE.Vector3(), spin: 0, size: 0 })), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => { bits.forEach((_, index) => mesh.current?.setColorAt(index, new THREE.Color(colors[index % colors.length]))); if (mesh.current?.instanceColor) mesh.current.instanceColor.needsUpdate = true; }, [bits, colors]);
  useFrame((_, delta) => {
    const node = mesh.current;
    if (!node) return;
    if (seen.current !== fire.current) { seen.current = fire.current; age.current = 0; bits.forEach((bit, index) => { const a = (index / bits.length) * Math.PI * 2 + Math.random() * 0.4, power = 2.2 + Math.random() * 1.9; bit.v.set(Math.cos(a) * power, Math.sin(a) * power * 0.72 + 2.5, 0.5 + Math.random() * 1.2); bit.spin = (Math.random() - 0.5) * 16; bit.size = 0.09 + Math.random() * 0.09; }); }
    age.current += tick(delta);
    const t = age.current;
    node.visible = t < 1.25;
    if (!node.visible) return;
    bits.forEach((bit, index) => { dummy.position.set(bit.v.x * t, 1.4 + bit.v.y * t - 4.3 * t * t, 0.9 + bit.v.z * t); dummy.rotation.set(bit.spin * t * 0.6, bit.spin * t * 0.4, bit.spin * t); dummy.scale.setScalar(bit.size * Math.min(1, t * 14) * Math.max(0, 1 - (t / 1.25) ** 3)); dummy.updateMatrix(); node.setMatrixAt(index, dummy.matrix); });
    node.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[geometry, undefined, 18]} frustumCulled={false} visible={false}><meshPhysicalMaterial roughness={0.4} clearcoat={0.4} /></instancedMesh>;
}

function Actor({ id, x, order, on, still, touch, progress, cue, feel }: { id: TeammateId; x: number; order: number; on: boolean; still: boolean; touch: Touch; progress?: RefObject<number>; cue?: string | number; feel?: Feel }) {
  const { gl, camera } = useThree();
  const body = useRef<THREE.Group>(null), mood = useRef(freshMood()), fire = useRef(0);
  const temper = TEMPER[id], Figure = FIGURES[id];
  const squash = useSpring(230, 11), lean = useSpring(90, 10), nod = useSpring(90, 10), side = useSpring(90, 10), drag = useSpring(70, 9);
  const s = useRef({ y: 0, vy: 0, yaw: 0, spin: 0, taps: 0, over: false, wait: 0, leap: 0, joyFor: 0, antic: 2.5 + Math.random() * temper.restless, hello: 0, lastCue: cue, here: still && on, coming: null as null | { t: number; wait: number; leaving: boolean }, move: null as null | { move: Move; t: number }, face: 0 }).current;
  const pose = useRef<Pose>({ ...REST }).current;
  useMemo(() => { if (still) mood.current.wake = 0.55; }, [still]);

  useFrame((_, delta) => {
    const node = body.current, m = mood.current, dt = tick(delta);
    if (!node) return;
    if (still) { node.visible = on; return; }

    // Come in or leave, each in their own way.
    if (on && !s.here && (!s.coming || s.coming.leaving)) { s.coming = { t: s.coming ? 1 - s.coming.t : 0, wait: s.coming ? 0 : 0.12 + order * 0.16, leaving: false }; s.joyFor = 0; }
    if (!on && (s.here || (s.coming && !s.coming.leaving))) { s.coming = { t: s.here ? 0 : 1 - (s.coming?.t ?? 0), wait: 0, leaving: true }; s.here = false; s.move = null; }
    Object.assign(pose, REST);
    if (s.coming) {
      const c = s.coming, move = ARRIVE[id];
      if (c.wait > 0) c.wait -= dt; else c.t += dt / (c.leaving ? Math.min(0.5, move.lasts * 0.45) : move.lasts);
      if (c.t >= 1) {
        s.coming = null;
        if (!c.leaving) { s.here = true; squash.speed -= id === "idris" || id === "theo" ? 7 : 4; if (feel !== "puzzled") s.hello = 1.8; if (feel === "happy") { s.joyFor = 1.8; s.wait = 0.3; s.leap = 3.6; } }
      } else Object.assign(pose, move.at(c.leaving ? 1 - c.t : c.t));
    }
    node.visible = s.here || (s.coming !== null && (s.coming.leaving || s.coming.wait <= 0));
    if (!node.visible) return;

    m.t += dt; m.since += dt;
    const box = gl.domElement.getBoundingClientRect(), unit = box.height / (VIEW * (camera.position.z / 8.4));
    const now = performance.now() / 1000, idle = now - pointer.moved > 3.5;

    // Look at the pointer from where this figure stands. With nobody around, look at the reader, then wander.
    const dx = pointer.x - (box.left + box.width / 2 + x * unit), dy = box.top + box.height * 0.5 - pointer.y;
    const far = Math.hypot(dx, dy), near = idle ? 0 : Math.max(0, 1 - far / Math.max(320, box.height * 0.95));
    const tx = idle ? Math.sin(m.t * 0.7) * 0.4 * Math.max(0, Math.sin(m.t * 0.31)) : Math.max(-1, Math.min(1, dx / 380)), ty = idle ? 0.05 : Math.max(-1, Math.min(1, dy / 320));
    m.x += (tx - m.x) * 0.14; m.y += (ty - m.y) * 0.14;

    const jump = (power: number, wait = 0.11) => { s.wait = wait; s.leap = power; squash.speed -= power * 0.85; };
    if (touch.over && !s.over && s.here) jump(3);
    s.over = touch.over;
    if (cue !== s.lastCue) { s.lastCue = cue; if (feel === "puzzled") { s.joyFor = 0; s.hello = 0; m.wake = 0.45; side.speed += (Math.random() < 0.5 ? 1 : -1) * 6.5; squash.speed -= 4; } else { s.joyFor = 0.9; jump(3.4); } }
    if (touch.taps !== s.taps) {
      // Never quite the same twice, and one in three is their own trick.
      s.taps = touch.taps; m.since = 0; fire.current++; s.joyFor = 1.7;
      const pick = Math.random();
      if (pick < 0.3) { jump(5.2); s.spin += Math.PI * 2 * (Math.random() < 0.5 ? 1 : -1); } else if (pick < 0.5) jump(6.2, 0.15); else if (pick < 0.68) { squash.speed -= 9; side.speed += (Math.random() < 0.5 ? 1 : -1) * 7; jump(3.4, 0.24); } else s.move = { move: ANTIC[id], t: 0 };
    }
    touch.rub = Math.max(0, touch.rub - dt * 900);
    const tickled = touch.over && touch.rub > 900;
    if (tickled) s.joyFor = Math.max(s.joyFor, 0.35);
    s.joyFor -= dt; s.hello -= dt;
    if (s.here) s.antic -= dt;
    if (s.antic < 0 && !s.move) { s.antic = temper.restless * (0.7 + Math.random() * 0.8); s.move = { move: ANTIC[id], t: 0 }; if (id !== "sam" && Math.random() < 0.4) s.hello = 1.6; }
    if (s.move) { s.move.t += dt / s.move.move.lasts; if (s.move.t >= 1) s.move = null; else { const extra = s.move.move.at(s.move.t); for (const key in extra) if (key !== "size") pose[key as keyof Pose] += extra[key as keyof Pose]!; } }
    const wake = touch.over || s.hello > 0 ? 1 : Math.max(near > 0.25 ? near * 0.85 : 0, feel === "happy" ? 0.75 : 0), joy = s.joyFor > 0 ? 1 : 0;
    m.wake += (wake - m.wake) * (wake > m.wake ? 0.16 : 0.035); m.joy += (joy - m.joy) * (joy ? 0.25 : 0.07);

    // Crouch, leap, land, wobble.
    if (s.wait > 0) { s.wait -= dt; if (s.wait <= 0 && s.y <= 0.02) { s.vy = s.leap; squash.speed += s.leap * 1.5; } }
    if (s.y > 0 || s.vy > 0) { s.vy -= 19 * dt; s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; squash.speed += Math.max(-9, s.vy * 1.15); s.vy = s.vy < -5.5 ? -s.vy * 0.3 : 0; } }
    // Scrolling tugs at them, so page and figures feel like one thing.
    const tug = drag.step(Math.max(-1, Math.min(1, scroll.speed / 46)), dt);
    m.vy = s.vy + tug * 5 + (s.coming ? 2 : 0);
    const spinStep = s.spin * Math.min(1, dt * 6.5); s.spin -= spinStep; s.yaw += spinStep;
    if (Math.abs(s.spin) < 0.01) { s.spin = 0; s.yaw = Math.round(s.yaw / (Math.PI * 2)) * Math.PI * 2 === 0 ? s.yaw : 0; }
    const before = node.rotation.y;
    s.face = mix(s.face, m.x * 0.42 + (progress?.current ?? 0) * 0.8, 0.12);
    node.rotation.y = s.face + s.yaw + pose.ry;
    m.turn = mix(m.turn, Math.max(-6, Math.min(6, (node.rotation.y - before) / dt)), 0.3);
    const q = Math.max(-0.4, Math.min(0.3, squash.step(0, dt) + pose.sy + tug * 0.1)) + Math.sin(m.t * temper.pace) * temper.breathe * (1 + m.wake * 0.5) + (tickled ? Math.sin(m.t * 42) * 0.035 : 0);
    const wide = 1 / Math.sqrt(1 + q);
    node.scale.set(wide * pose.size, (1 + q) * pose.size, wide * pose.size);
    node.rotation.x = nod.step(-m.y * 0.1 + m.wake * 0.09, dt) + pose.rx + tug * 0.1;
    node.rotation.z = side.step(-m.x * 0.1 * m.wake + Math.sin(m.t * temper.pace * 0.5) * temper.sway, dt) + (tickled ? Math.sin(m.t * 38) * 0.05 : 0) + Math.sin(m.t * 12) * 0.045 * m.joy + pose.rz;
    // Floating ones turn around their middle, the rest around their feet.
    const spinAbout = temper.float && s.move ? 1.62 : 0;
    node.position.x = x + lean.step(m.x * 0.13 * (0.4 + m.wake), dt) + pose.x + Math.sin(pose.rz) * spinAbout;
    node.position.y = s.y + (temper.float ? 0.14 + Math.sin(m.t * 1.5) * 0.11 : 0) + pose.y + (1 - Math.cos(pose.rz)) * spinAbout;
  });
  return <MoodContext.Provider value={mood}><group ref={body} position={[x, 0, 0]} visible={still && on}><Figure /></group><group position={[x, 0, 0]}><Burst id={id} fire={fire} /></group></MoodContext.Provider>;
}

/** Draws this canvas with the shared renderer. The first picture waits until its shaders are ready. */
function Painter({ crowd, warm, onWarm }: { crowd: number; warm: boolean; onWarm: () => void }) {
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    let gone = false;
    const done = () => { if (!gone) { onWarm(); invalidate(); } };
    prepare(scene, camera).then(done, done);
    return () => { gone = true; };
  }, [scene, camera, crowd, onWarm, invalidate]);
  useEffect(() => () => retire(scene), [scene]);
  useFrame(({ size, viewport }) => { if (warm) paint(gl.domElement, scene, camera, size, viewport.dpr); }, 1);
  return null;
}

/** Everything that needs three.js. It loads on its own, so the words and buttons never wait for it. */
export default function Scene({ ids, ready, active, arrived, visible, reduced, touches, place, zoom, need, bleed, sky, shadow, progress, cue, feel }: {
  ids: TeammateId[]; ready: TeammateId[]; active?: TeammateId; arrived: boolean; visible: boolean; reduced: boolean; touches: Record<TeammateId, Touch>; place: (index: number) => number;
  zoom: number; need: number; bleed: number; sky: number; shadow: number; progress?: RefObject<number>; cue?: string | number; feel?: Feel;
}) {
  const [warm, setWarm] = useState(false), warmed = useCallback(() => setWarm(true), []);
  return (
    <Canvas shadows={{ type: THREE.PCFShadowMap }} dpr={[1, 1.6]} frameloop={visible && !reduced ? "always" : "demand"} gl={({ canvas }) => rendererFor(canvas as HTMLCanvasElement)} camera={{ fov: 26, position: [0, 1.9, 8.4 / zoom], near: 0.1, far: 60 }} style={{ pointerEvents: "none", position: "absolute", top: -sky, left: -bleed, width: `calc(100% + ${bleed * 2}px)`, height: `calc(100% + ${sky}px)` }}>
      <Frame zoom={zoom} need={need} bleed={bleed} sky={sky} />
      <Studio shadow={shadow} />
      {ids.map((id, index) => ready.includes(id) && <Actor key={id} id={id} order={active ? 0 : index} x={place(index)} on={warm && arrived && (!active || active === id)} still={reduced} touch={touches[id]} progress={progress} cue={cue} feel={feel} />)}
      <Painter crowd={ready.length} warm={warm} onWarm={warmed} />
    </Canvas>
  );
}
