// The HD-2D finish: bloom on light sources, a tilt-shift depth of field that keeps a band
// around the Fool sharp and blurs near and far, then a warm/cool grade, vignette and grain.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const TiltShift = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    dir: { value: new THREE.Vector2(1, 0) },
    res: { value: new THREE.Vector2(1, 1) },
    focus: { value: 0.5 },
    band: { value: 0.12 },
    maxBlur: { value: 7.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 dir, res;
    uniform float focus, band, maxBlur;
    varying vec2 vUv;
    void main() {
      float d = abs(vUv.y - focus);
      // The top of the screen is farther away than the bottom, so it blurs a bit more.
      float farBias = vUv.y > focus ? 1.0 : 0.8;
      float amt = smoothstep(band, band + 0.32, d) * maxBlur * farBias;
      if (amt < 0.05) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
      vec4 sum = vec4(0.0);
      float wsum = 0.0;
      for (int i = -7; i <= 7; i++) {
        float fi = float(i);
        float w = exp(-fi * fi / 24.0);
        sum += texture2D(tDiffuse, vUv + dir * fi * (amt / 7.0) / res) * w;
        wsum += w;
      }
      gl_FragColor = sum / wsum;
    }`,
};

const Grade = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    time: { value: 0 },
    vignette: { value: 1.0 },
    tint: { value: new THREE.Vector3(1, 1, 1) },
    flash: { value: 0 },
  },
  vertexShader: TiltShift.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, vignette, flash;
    uniform vec3 tint;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      // Split tone: shadows go teal-violet, highlights go warm.
      vec3 shadowTone = vec3(0.78, 0.86, 1.18);
      vec3 highTone = vec3(1.12, 1.0, 0.84);
      c.rgb *= mix(shadowTone, highTone, smoothstep(0.02, 0.6, l));
      c.rgb *= tint;
      // Vignette.
      vec2 q = vUv - 0.5;
      q.x *= 1.25;
      float v = smoothstep(0.85, 0.2, length(q));
      c.rgb *= mix(1.0, v, 0.75 * vignette);
      // Grain.
      c.rgb += (hash(vUv * 913.0 + time) - 0.5) * 0.018;
      c.rgb += flash;
      gl_FragColor = c;
    }`,
};

export class Post {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  private tiltH: ShaderPass;
  private tiltV: ShaderPass;
  readonly grade: ShaderPass;

  constructor(readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.6, 0.5, 0.92);
    this.composer.addPass(this.bloom);
    this.tiltH = new ShaderPass(TiltShift);
    this.tiltV = new ShaderPass(TiltShift);
    this.tiltV.uniforms.dir.value.set(0, 1);
    this.composer.addPass(this.tiltH);
    this.composer.addPass(this.tiltV);
    this.grade = new ShaderPass(Grade);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  setSize(w: number, h: number): void {
    this.composer.setSize(w, h);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    for (const p of [this.tiltH, this.tiltV]) p.uniforms.res.value.copy(size);
  }

  /** Screen-space y (0 bottom, 1 top) of the sharp band. */
  setFocus(y: number): void {
    for (const p of [this.tiltH, this.tiltV]) p.uniforms.focus.value = y;
  }

  render(dt: number): void {
    this.grade.uniforms.time.value += dt;
    this.composer.render(dt);
  }
}
