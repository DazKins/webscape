import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

const vertexShader = `
  varying vec2 screenUV;
  void main() {
    screenUV = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const reconstruct = `
  #include <packing>
  varying vec2 screenUV;
  uniform sampler2D sceneDepth;
  uniform mat4 inverseProjection;
  vec3 viewPosition(vec2 uv) {
    float depth = texture2D(sceneDepth, uv).x;
    vec4 p = inverseProjection * vec4(vec3(uv, depth) * 2. - 1., 1.);
    return p.xyz / p.w;
  }
`;

// Estimate the visible hemisphere within a fraction of one tile. Derive the
// normal from the nearer neighbours so silhouettes don't shade the sky.
const occlusionShader = reconstruct + `
  uniform vec2 imageSize;
  uniform float focalLength;
  uniform vec2 fade;
  const float radius = .42;

  vec3 tangentAt(vec2 uv, vec3 p, vec2 stepUV) {
    vec3 a = p - viewPosition(uv - stepUV);
    vec3 b = viewPosition(uv + stepUV) - p;
    return abs(a.z) < abs(b.z) ? a : b;
  }

  void main() {
    vec2 pixel = floor(screenUV * imageSize) + .5;
    vec2 uv = pixel / imageSize;
    vec3 p = viewPosition(uv);
    if (-p.z >= fade.y) {
      gl_FragColor = vec4(0., 1., 1., 1.);
      return;
    }
    vec3 dx = tangentAt(uv, p, vec2(1. / imageSize.x, 0.));
    vec3 dy = tangentAt(uv, p, vec2(0., 1. / imageSize.y));
    vec3 n = normalize(cross(dx, dy));
    float extent = min(64., radius * focalLength / -p.z);
    // A fixed interleaved rotation avoids temporal noise when standing still.
    float angle = dot(mod(floor(gl_FragCoord.xy), 2.), vec2(1.57, 3.14));
    vec2 dir = vec2(cos(angle), sin(angle));
    float sum = 0.;
    for (int i = 0; i < 12; i++) {
      vec2 offset = floor(dir * (1. + extent * (float(i) + .5) / 12.) + .5);
      vec3 delta = viewPosition((pixel + offset) / imageSize) - p;
      float dist = max(.0001, length(delta));
      float horizon = max(0., dot(n, delta) / dist - .085);
      sum += horizon * (1. - smoothstep(.08, radius, dist));
      dir = mat2(-.73737, .67549, -.67549, -.73737) * dir;
    }
    float ao = min(.52, sum * .17) * (1. - smoothstep(fade.x, fade.y, -p.z));
    gl_FragColor = vec4(ao, packDepthToRG(-p.z / 64.), 1.);
  }
`;

// Depth-aware bilinear upsampling keeps the half-size pass off foreground
// edges. Pack view depth into two bytes to avoid requiring float framebuffer support.
const compositeShader = reconstruct + `
  uniform sampler2D sceneColor;
  uniform sampler2D occlusion;
  uniform vec2 aoSize;

  void main() {
    float depth = -viewPosition(screenUV).z;
    vec2 pixel = screenUV * aoSize - .5;
    vec2 base = floor(pixel);
    float total = 0., weight = 0.;
    for (int i = 0; i < 4; i++) {
      vec2 cell = base + vec2(mod(float(i), 2.), float(i / 2));
      vec3 tap = texture2D(occlusion, (cell + .5) / aoSize).rgb;
      float difference = abs(unpackRGToDepth(tap.gb) * 64. - depth);
      vec2 w = 1. - abs(pixel - cell);
      float contribution = w.x * w.y * (1. - smoothstep(.04, .18, difference));
      total += tap.r * contribution;
      weight += contribution;
    }
    gl_FragColor = texture2D(sceneColor, screenUV);
    gl_FragColor.rgb *= 1. - total / max(.1, weight);
    #include <colorspace_fragment>
  }
`;

const screenPass = { vertexShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending } as const;

export default class AmbientOcclusion {
  private readonly sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
    colorSpace: THREE.SRGBColorSpace,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  private readonly aoTarget = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  private readonly uniforms = {
    sceneDepth: { value: this.sceneTarget.depthTexture },
    inverseProjection: { value: new THREE.Matrix4() },
    imageSize: { value: new THREE.Vector2() },
    focalLength: { value: 0 },
    fade: { value: new THREE.Vector2() },
  };
  private readonly shade = new THREE.ShaderMaterial({ ...screenPass, uniforms: this.uniforms, fragmentShader: occlusionShader });
  private readonly composite = new THREE.ShaderMaterial({
    ...screenPass, fragmentShader: compositeShader,
    uniforms: {
      sceneDepth: this.uniforms.sceneDepth,
      inverseProjection: this.uniforms.inverseProjection,
      sceneColor: { value: this.sceneTarget.texture },
      occlusion: { value: this.aoTarget.texture },
      aoSize: { value: new THREE.Vector2() },
    },
  });
  private readonly quad = new FullScreenQuad(this.shade);

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { x: width, y: height } = renderer.getDrawingBufferSize(this.uniforms.imageSize.value);
    // Limit multisample memory on very large displays. The world is drawn once.
    this.sceneTarget.samples = width * height <= 2400000 ? Math.min(4, renderer.capabilities.maxSamples) : 0;
    this.sceneTarget.setSize(width, height);
    this.aoTarget.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    this.composite.uniforms.aoSize.value.set(this.aoTarget.width, this.aoTarget.height);
    this.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
    this.uniforms.focalLength.value = camera.projectionMatrix.elements[5] * height / 2;
    const fog = scene.fog;
    if (fog instanceof THREE.Fog) this.uniforms.fade.value.set(fog.near, fog.far);
    else this.uniforms.fade.value.set(14, 24);

    const autoReset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    renderer.info.reset();
    try {
      renderer.setRenderTarget(this.sceneTarget);
      renderer.render(scene, camera);
      renderer.setRenderTarget(this.aoTarget);
      this.quad.material = this.shade;
      this.quad.render(renderer);
      renderer.setRenderTarget(null);
      this.quad.material = this.composite;
      this.quad.render(renderer);
    } finally {
      renderer.setRenderTarget(null);
      renderer.info.autoReset = autoReset;
    }
  }

  dispose() {
    this.quad.dispose();
    this.shade.dispose();
    this.composite.dispose();
    this.aoTarget.dispose();
    this.sceneTarget.dispose();
  }
}
