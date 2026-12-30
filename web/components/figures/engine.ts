import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * One WebGL renderer draws every figure on the page, and each figure's canvas gets a copy of its picture.
 * A renderer per canvas meant compiling the same shaders again for each one. On Windows, where every shader
 * is first translated to Direct3D, that froze slower laptops for seconds.
 */
let renderer: THREE.WebGLRenderer | null = null, broken: unknown = null;
let room: THREE.WebGLRenderTarget | null = null;
const lit = new Set<THREE.Scene>();

function engine() {
  if (broken) throw broken;
  if (renderer) return renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  } catch (reason) { broken = reason; throw reason; }
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setScissorTest(true);
  // Asking for the error log makes the page wait for the compiler. Only worth it while developing.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  // The light of the room lives on the graphics card, so it has to be made again after the card resets.
  renderer.domElement.addEventListener("webglcontextrestored", () => { room = null; lit.forEach((scene) => { scene.environment = roomLight(); }); });
  return renderer;
}

function roomLight() {
  if (!room) { const maker = new THREE.PMREMGenerator(engine()), walls = new RoomEnvironment(); room = maker.fromScene(walls, 0.04); maker.dispose(); walls.dispose(); }
  return room.texture;
}

/**
 * Making the light takes a handful of shaders, and drawing with one that isn't ready stops the whole page.
 * So the first run is a rehearsal: every draw only asks for its shader, which then compiles in the background.
 */
let rehearsal: Promise<void> | null = null;
function rehearse() {
  return (rehearsal ??= (async () => {
    const shared = engine(), waiting: Promise<unknown>[] = [];
    const draw = (scene: THREE.Scene, camera: THREE.Camera) => { waiting.push(shared.compileAsync(scene, camera)); };
    const stand = new Proxy(shared, { get: (real, key) => (key === "render" ? draw : Reflect.get(real, key, real)), set: (real, key, value) => Reflect.set(real, key, value, real) });
    const maker = new THREE.PMREMGenerator(stand), walls = new RoomEnvironment(), unused = maker.fromScene(walls, 0.04);
    await Promise.all(waiting);
    roomLight();
    unused.dispose(); maker.dispose(); walls.dispose();
  })());
}

/** What React Three Fiber sees as the renderer of one canvas. Size and lifetime are the canvas's own, the rest is shared. */
export function rendererFor(canvas: HTMLCanvasElement) {
  const nothing = () => {};
  const own: Record<PropertyKey, unknown> = {
    domElement: canvas, setPixelRatio: nothing, dispose: nothing, forceContextLoss: nothing, renderLists: { dispose: nothing },
    setSize: (width: number, height: number) => { canvas.style.width = `${width}px`; canvas.style.height = `${height}px`; },
  };
  return new Proxy(engine(), {
    get: (shared, key) => (key in own ? own[key] : Reflect.get(shared, key, shared)),
    // Every canvas wants the same look, which is set once above. Changing it back and forth would compile everything again.
    set: () => true,
  });
}

/** Lights a scene with the shared room and gets its shaders ready, without holding up the page. */
export async function prepare(scene: THREE.Scene, camera: THREE.Camera) {
  await rehearse();
  scene.environment = roomLight(); scene.environmentIntensity = 0.52; lit.add(scene);
  await engine().compileAsync(scene, camera);
}
export const retire = (scene: THREE.Scene) => { lit.delete(scene); };

export function paint(canvas: HTMLCanvasElement, scene: THREE.Scene, camera: THREE.Camera, size: { width: number; height: number }, ratio: number) {
  const shared = engine(), board = shared.domElement, width = Math.floor(size.width * ratio), height = Math.floor(size.height * ratio);
  const picture = canvas.getContext("2d");
  if (!picture || !width || !height) return;
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  // The board only grows, because resizing it for every figure would cost more than drawing them.
  if (board.width < width || board.height < height) shared.setSize(Math.max(board.width, width), Math.max(board.height, height), false);
  shared.setViewport(0, 0, width, height); shared.setScissor(0, 0, width, height);
  shared.render(scene, camera);
  picture.globalCompositeOperation = "copy";
  picture.drawImage(board, 0, board.height - height, width, height, 0, 0, width, height);
}
