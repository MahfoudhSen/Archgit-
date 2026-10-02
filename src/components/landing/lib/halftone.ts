import * as THREE from "three";

/*
 * Block-halftone post pass: render the 3D scene offscreen, then sample one
 * pixel per 7px cell, quantise luminance to 5 levels and draw a centred square
 * sized by level. Blue objects keep the accent colour.
 */
const FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse; uniform vec2 res; uniform float cell;
uniform vec3 fg; uniform vec3 bg; uniform vec3 accent; uniform float invert;
void main(){
  vec2 px = gl_FragCoord.xy;
  vec2 c = (floor(px / cell) + .5) * cell;
  vec4 s = texture2D(tDiffuse, c / res);
  float l = dot(s.rgb, vec3(.299, .587, .114));
  l = clamp((l - .30) / (.72 - .30), 0., 1.);
  if (invert > .5) l = 1. - l;
  float lv = floor(l * 4.999) / 4.;
  float half_ = l < .03 ? 0. : mix(.06, .36, lv);
  vec2 d = abs(px - c) / cell;
  bool isBlue = s.b > s.r + .22 && s.b > .35;
  float inside = step(max(d.x, d.y), isBlue ? max(half_, .3) : half_);
  gl_FragColor = vec4(mix(bg, isBlue ? accent : fg, inside), 1.);
}`;

const VERTEX = "void main(){gl_Position=vec4(position.xy,0.,1.);}";

export const TONES = {
  ink: 0x0b1014,
  dot: 0xd2d6e1,
  blue: 0x2c63ff,
  white: 0xffffff,
} as const;

export type HalftoneOptions = { fg: number; bg: number; invert?: boolean; cell?: number };

export class HalftoneRenderer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);
  private renderer: THREE.WebGLRenderer;
  private target: THREE.WebGLRenderTarget;
  private post = new THREE.Scene();
  private postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material: THREE.ShaderMaterial;
  private dpr: number;
  private size = { w: 0, h: 0 };
  private lost = false;

  constructor(private canvas: HTMLCanvasElement, opts: HalftoneOptions) {
    // The shader thresholds are tuned for linear output, so keep colour management out of the way.
    THREE.ColorManagement.enabled = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(this.dpr);
    this.target = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        tDiffuse: { value: this.target.texture },
        res: { value: new THREE.Vector2() },
        cell: { value: (opts.cell ?? 7) * this.dpr },
        fg: { value: new THREE.Color(opts.fg) },
        bg: { value: new THREE.Color(opts.bg) },
        accent: { value: new THREE.Color(TONES.blue) },
        invert: { value: opts.invert ? 1 : 0 },
      },
    });
    this.post.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material));
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
  }

  get width() {
    return this.size.w;
  }
  get height() {
    return this.size.h;
  }

  /** Matches the drawing buffer to the canvas' CSS size; cheap when nothing changed. */
  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h || (w === this.size.w && h === this.size.h)) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.target.setSize(w * this.dpr, h * this.dpr);
    this.material.uniforms.res.value.set(w * this.dpr, h * this.dpr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render() {
    if (this.lost) return;
    this.resize();
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.post, this.postCamera);
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => m.dispose());
      }
    });
    this.material.dispose();
    this.target.dispose();
    this.renderer.dispose();
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };
  private onRestored = () => {
    this.lost = false;
  };
}

/** Key + fill + ambient. Intensities are ×π because three's lights are physically based now. */
export function addStudioLights(scene: THREE.Scene, k = 1) {
  scene.add(new THREE.AmbientLight(0xffffff, 0.22 * k * Math.PI));
  const key = new THREE.DirectionalLight(0xffffff, 1.1 * k * Math.PI);
  key.position.set(4, 9, 6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35 * k * Math.PI);
  fill.position.set(-6, 3, -4);
  scene.add(fill);
}

export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
