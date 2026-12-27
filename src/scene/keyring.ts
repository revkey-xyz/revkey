import * as THREE from "three";
import { KEYS } from "./keyring-info";

/*
 * The key ring: seven keys on a steel ring, built from primitives. Keys hang and swing like pendulums; the pointer pushes them,
 * scrolling moves the camera from chapter to chapter and takes keys off the ring.
 */
export type Pose = { x: number; y: number; size: number; tilt: number; turn: number; roll: number; glow: number };
export type SceneOptions = { canvas: HTMLCanvasElement; still: boolean; poses: { wide: Pose[]; tall: Pose[] }; loose?: number };

const TAU = Math.PI * 2;
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Same scatter on every visit. */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** Studio light for the metal: a few soft panels in the dark. */
function studio(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color("#05010c");
  const panel = (color: string, power: number, w: number, h: number, at: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  panel("#f6e2ff", 8, 5, 1.6, [2, 7, 4]);
  panel("#9a3dff", 7, 3, 8, [-7, 1, 3]);
  panel("#e06bff", 5, 2, 6, [7, -1, 3]);
  panel("#6a2bff", 5, 8, 3, [0, -7, 2]);
  panel("#c69bff", 3, 6, 3, [0, 2, -8]);
  panel("#ffffff", 7, 0.7, 6, [-3, 0, 8]);
  panel("#8a2be8", 4, 3.5, 2.6, [3.5, 2.5, 7]);
  panel("#b45cff", 3.5, 2.6, 1.6, [1, -3, 8]);
  panel("#5b1fd0", 4, 4, 5, [-4, -4, 5]);
  const maker = new THREE.PMREMGenerator(renderer);
  const map = maker.fromScene(room, 0.025).texture;
  maker.dispose();
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) (o.geometry.dispose(), (o.material as THREE.Material).dispose());
  });
  return map;
}

/** One key, hanging down from its eye at the origin. `n` picks the teeth, so no two keys are the same. */
function keyParts(n: number): THREE.BufferGeometry[] {
  const bow = new THREE.Shape();
  const r = 0.44;
  const round = 0.17;
  // A diamond with soft corners.
  const c: [number, number][] = [[0, r], [r, 0], [0, -r], [-r, 0]];
  c.forEach((p, i) => {
    const before = c[(i + 3) % 4];
    const after = c[(i + 1) % 4];
    const cut = (a: [number, number], b: [number, number]): [number, number] => [a[0] + (b[0] - a[0]) * round * 1.6, a[1] + (b[1] - a[1]) * round * 1.6];
    const a = cut(p, before);
    const b = cut(p, after);
    if (i === 0) bow.moveTo(...a);
    else bow.lineTo(...a);
    bow.quadraticCurveTo(p[0], p[1], b[0], b[1]);
  });
  bow.closePath();
  const eye = new THREE.Path();
  eye.absellipse(0, 0.12, 0.2, 0.2, 0, TAU, true);
  const slot = new THREE.Path();
  slot.absellipse(0, -0.2, 0.09, 0.09, 0, TAU, true);
  bow.holes.push(eye, slot);
  const bevel = { bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.06, bevelSegments: 10, curveSegments: 28 };
  const head = new THREE.ExtrudeGeometry(bow, { depth: 0.02, ...bevel }).translate(0, -0.12, -0.01);
  const line = [[0, 0], [0.085, 0], [0.1, 0.03], [0.1, 0.1], [0.07, 0.13], [0.07, 0.2], [0.09, 0.22], [0.09, 0.26], [0.06, 0.29], [0.055, 1.22], [0.075, 1.25], [0.06, 1.31], [0, 1.34]];
  const stem = new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), 28).rotateX(Math.PI).translate(0, -0.5, 0);
  const teeth: THREE.BufferGeometry[] = [];
  const count = 2 + (n % 3);
  for (let i = 0; i < count; i++) {
    const long = 0.16 + 0.16 * noise(n * 7 + i);
    const side = n % 2 && i === count - 1 ? -1 : 1;
    const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(long, 0), new THREE.Vector2(long, 0.075), new THREE.Vector2(0, 0.075)]);
    teeth.push(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 2 }).translate(0.03, -1.7 + i * 0.155, -0.025).scale(side, 1, 1));
  }
  return [head, stem, ...teeth];
}

type Key = { arm: THREE.Group; body: THREE.Group; at: number; swing: number; speed: number; twist: number; away: number };

export class KeyRing {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  private readonly root = new THREE.Group();
  private readonly hoop: THREE.Group;
  private readonly keys: Key[] = [];
  private readonly strays: { g: THREE.Group; home: THREE.Vector3; push: THREE.Vector3; spin: number }[] = [];
  private readonly rain: THREE.LineSegments;
  private readonly halo: THREE.Mesh;
  private readonly lamp = new THREE.PointLight("#e7c6ff", 14, 12, 1.6);
  private readonly pointer = { x: 0, y: 0, vx: 0, on: 0 };
  private readonly look = { x: 0, y: 0 };
  private chapter = 0;
  private shown = 0;
  /** Keys that should be on the ring, 0 to 7; may be between two numbers while one comes off. */
  private held = KEYS;
  private frame = 0;
  private last = 0;
  private running = false;
  private wide = true;
  private readonly trash: { dispose: () => void }[] = [];

  constructor(private readonly o: SceneOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    const map = studio(this.renderer);
    this.scene.environment = map;
    this.trash.push(map);
    this.camera.position.set(0, 0, 11);

    const metal = new THREE.MeshPhysicalMaterial({ color: "#a855ff", metalness: 1, roughness: 0.19, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6 });
    const pale = new THREE.MeshPhysicalMaterial({ color: "#cdb4ff", metalness: 1, roughness: 0.2, clearcoat: 0.6, envMapIntensity: 1.5 });
    this.trash.push(metal, pale);

    this.hoop = new THREE.Group();
    const steel = new THREE.TorusGeometry(1.25, 0.075, 28, 160);
    const wire = new THREE.TorusGeometry(1.25, 0.03, 12, 160);
    this.trash.push(steel, wire);
    const second = new THREE.Mesh(wire, pale);
    second.position.z = 0.1;
    this.hoop.add(new THREE.Mesh(steel, metal), second);
    this.root.add(this.hoop);

    for (let i = 0; i < KEYS; i++) {
      const arm = new THREE.Group();
      const body = new THREE.Group();
      for (const g of keyParts(i)) {
        this.trash.push(g);
        body.add(new THREE.Mesh(g, i % 3 === 1 ? pale : metal));
      }
      arm.add(body);
      this.root.add(arm);
      this.keys.push({ arm, body, at: -Math.PI / 2 + (i - (KEYS - 1) / 2) * 0.36, swing: 0, speed: 0, twist: noise(i + 3) * 0.5 - 0.25, away: 0 });
    }
    this.scene.add(this.root);

    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      for (const part of keyParts(i + 11)) {
        this.trash.push(part);
        g.add(new THREE.Mesh(part, i % 2 ? pale : metal));
      }
      const side = i % 2 ? 1 : -1;
      const home = new THREE.Vector3(side * (2.6 + noise(i) * 3.2), (noise(i + 20) - 0.5) * 6, -2 - noise(i + 40) * 5);
      g.scale.setScalar(0.22 + noise(i + 60) * 0.2);
      g.rotation.set(noise(i) * TAU, noise(i + 5) * TAU, noise(i + 9) * TAU);
      this.scene.add(g);
      this.strays.push({ g, home, push: new THREE.Vector3(), spin: 0.1 + noise(i + 70) * 0.25 });
    }

    const drops = 420;
    const at = new Float32Array(drops * 6);
    for (let i = 0; i < drops; i++) {
      const x = (noise(i + 100) - 0.5) * 16;
      const y = (noise(i + 300) - 0.5) * 11;
      const z = -7 + noise(i + 500) * 7;
      const long = 0.08 + noise(i + 700) * 0.4;
      at.set([x, y, z, x, y + long, z], i * 6);
    }
    const lines = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3));
    const ink = new THREE.LineBasicMaterial({ color: "#9d86d8", transparent: true, opacity: 0.4 });
    this.rain = new THREE.LineSegments(lines, ink);
    this.scene.add(this.rain);

    const glow = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { power: { value: 0 } },
      vertexShader: "varying vec2 v; void main(){ v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec2 v; uniform float power; void main(){ float d = clamp(1.0 - length(v), 0.0, 1.0); gl_FragColor = vec4(0.52, 0.25, 0.98, pow(d, 2.2) * power); }",
    });
    const disc = new THREE.PlaneGeometry(9, 9);
    this.halo = new THREE.Mesh(disc, glow);
    this.halo.position.z = -2.4;
    this.scene.add(this.halo, this.lamp);
    this.trash.push(lines, ink, glow, disc);
    if (o.loose !== undefined) this.held = KEYS - o.loose;
    this.resize();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.o.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.wide = w / h > 0.85;
    this.camera.updateProjectionMatrix();
    if (!this.running) this.draw(0);
  }

  /** Chapter as a number: 1.5 is halfway between the second and the third. */
  go(chapter: number) {
    this.chapter = chapter;
    if (this.o.still) (this.shown = chapter), this.draw(0);
  }
  hold(keys: number) {
    this.held = keys;
    if (this.o.still) this.draw(0);
  }
  /** Pointer in -1..1 on both axes. */
  point(x: number, y: number) {
    this.pointer.vx += (x - this.pointer.x) * 2.4;
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.on = 1;
  }
  leave() {
    this.pointer.on = 0;
  }

  play() {
    if (this.running || this.o.still) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.frame = requestAnimationFrame(loop);
      this.draw(Math.min(0.05, (now - this.last) / 1000), now / 1000);
      this.last = now;
    };
    this.frame = requestAnimationFrame(loop);
  }
  pause() {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  private pose(): Pose {
    const list = this.wide ? this.o.poses.wide : this.o.poses.tall;
    const c = clamp(this.shown, 0, list.length - 1);
    const i = Math.min(list.length - 1, Math.floor(c));
    const a = list[i];
    const b = list[Math.min(list.length - 1, i + 1)];
    const t = ease(c - i);
    return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), size: mix(a.size, b.size, t), tilt: mix(a.tilt, b.tilt, t), turn: mix(a.turn, b.turn, t), roll: mix(a.roll, b.roll, t), glow: mix(a.glow, b.glow, t) };
  }

  private draw(dt: number, time = 0) {
    this.shown += (this.chapter - this.shown) * (dt ? 1 - Math.exp(-dt * 7) : 1);
    const p = this.pose();
    const half = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.z;
    const reach = half * this.camera.aspect;
    const pull = dt ? 1 - Math.exp(-dt * 6) : 0;
    this.look.x += (this.pointer.x * this.pointer.on - this.look.x) * pull;
    this.look.y += (this.pointer.y * this.pointer.on - this.look.y) * pull;

    this.root.position.set(p.x * reach + this.look.x * 0.22, p.y * half + this.look.y * 0.14 + Math.sin(time * 0.7) * 0.05, 0);
    this.root.scale.setScalar(p.size);
    this.root.rotation.set(p.tilt - this.look.y * 0.28, p.turn + this.look.x * 0.5 + Math.sin(time * 0.35) * 0.09, p.roll);
    this.lamp.position.set(this.look.x * reach, this.look.y * half, 2.6);

    const push = this.pointer.vx;
    this.pointer.vx *= dt ? Math.exp(-dt * 9) : 0;
    this.keys.forEach((k, i) => {
      // Keys leave from the outside in, one after the other.
      const order = i % 2 ? KEYS - 1 - (i >> 1) : i >> 1;
      const goal = clamp(KEYS - this.held - order);
      k.away += (goal - k.away) * (dt ? 1 - Math.exp(-dt * 5) : 1);
      const x = Math.cos(k.at) * 1.25;
      const y = Math.sin(k.at) * 1.25;
      const near = this.pointer.on ? Math.exp(-(((this.root.position.x + x * p.size) / reach - this.look.x) ** 2) * 5) : 0;
      k.speed += (-k.swing * 16 - k.speed * 1.5 + push * (0.6 + near * 5.5) + Math.sin(time * 1.1 + i) * 0.12) * dt;
      k.swing = clamp(k.swing + k.speed * dt, -1.2, 1.2);
      const fall = ease(k.away);
      k.arm.visible = fall < 0.995;
      k.arm.position.set(x + (i - 3) * fall * 0.9, y - fall * fall * 6.5, fall * 2.2);
      k.arm.rotation.set(fall * (1.5 + i * 0.4), 0, (k.at + Math.PI / 2) * 0.82 - p.roll + k.swing + fall * (i % 2 ? 2.2 : -2.2));
      k.body.rotation.y = k.twist * 2 + k.swing * 0.9 + 0.55;
    });

    this.strays.forEach((s, i) => {
      const scatter = this.pointer.on ? Math.max(0, 1.7 - Math.hypot(s.home.x - this.look.x * reach * 1.4, s.home.y - this.look.y * half * 1.4)) : 0;
      const dir = Math.sign(s.home.x - this.look.x * reach || 1);
      s.push.x += (dir * scatter * 1.5 - s.push.x) * pull;
      s.push.y += (scatter * 0.7 - s.push.y) * pull;
      s.g.position.set(s.home.x * (this.wide ? 1 : 0.42) + s.push.x, s.home.y + s.push.y + Math.sin(time * 0.4 + i * 2) * 0.24 + ((this.shown * 0.7 * (1 + (i % 3))) % 1.4), s.home.z);
      s.g.rotation.x += s.spin * dt * (1 + scatter * 5);
      s.g.rotation.z += s.spin * dt * 0.6;
    });
    this.rain.position.y = ((time * 0.9 + this.shown * 2) % 5.5) - 2.75;
    this.rain.rotation.z = this.look.x * 0.05;
    this.halo.position.x = this.root.position.x;
    this.halo.position.y = this.root.position.y;
    (this.halo.material as THREE.ShaderMaterial).uniforms.power.value = p.glow;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.pause();
    for (const t of this.trash) t.dispose();
    this.renderer.dispose();
  }
}
