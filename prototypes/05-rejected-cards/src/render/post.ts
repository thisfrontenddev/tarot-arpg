// Finish: bloom on flames and spells, then a grade with warm highlights, cold shadows,
// a heavy vignette (the dark closes in at the edges), grain, and hit flashes.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const Grade = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    time: { value: 0 },
    vignette: { value: 1.0 },
    tint: { value: new THREE.Vector3(1, 1, 1) },
    flash: { value: 0 },
    hurt: { value: 0 },
    fade: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, vignette, flash, hurt, fade;
    uniform vec3 tint;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      vec3 shadowTone = vec3(0.74, 0.82, 1.2);
      vec3 highTone = vec3(1.12, 0.98, 0.82);
      c.rgb *= mix(shadowTone, highTone, smoothstep(0.02, 0.5, l));
      c.rgb *= tint;
      vec2 q = vUv - 0.5;
      q.x *= 1.3;
      float r = length(q);
      float v = smoothstep(0.8, 0.18, r);
      c.rgb *= mix(1.0, v, 0.85 * vignette);
      // Blood at the edges when hurt.
      c.rgb = mix(c.rgb, vec3(0.5, 0.02, 0.02), hurt * smoothstep(0.25, 0.75, r) * 0.8);
      c.rgb += (hash(vUv * 913.0 + time) - 0.5) * 0.02;
      c.rgb += flash;
      c.rgb *= 1.0 - fade;
      gl_FragColor = c;
    }`,
};

export class Post {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly grade: ShaderPass;

  constructor(readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.75, 0.55, 0.88);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(Grade);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  setSize(w: number, h: number): void {
    this.composer.setSize(w, h);
  }

  render(dt: number): void {
    this.grade.uniforms.time.value += dt;
    this.composer.render(dt);
  }
}
