import * as THREE from "three";

const noise = `
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float field(vec2 p) {
    vec2 c = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(c), hash(c+vec2(1.,0.)), f.x),
               mix(hash(c+vec2(0.,1.)), hash(c+1.), f.x), f.y);
  }
`;

// World-space coordinates keep paving courses and patches of grass continuous
// when adjacent chunks load. Retain Phong's fog, lighting and shadow chunks.
export function createGroundMaterial() {
  const material = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, specular: 0x060606 });
  material.onBeforeCompile = shader => {
    const varying = "varying vec2 ground; varying float pavement; varying float deck;\n";
    shader.vertexShader = varying + "attribute float paving; attribute float timber;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
       ground = (modelMatrix * vec4(position, 1.)).xz;
       pavement = paving;
       deck = timber;`,
    );
    shader.fragmentShader = varying + noise + shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
       float patchTone = field(ground * 1.8);
       float grain = field(ground * 9.);
       float meadow = .77 + .32 * patchTone + .15 * grain;
       vec2 p = ground * vec2(1.65, 2.8) + .055 * (grain - .5);
       p.x += mod(floor(p.y), 2.) * .5;
       float tint = hash(floor(p));
       vec2 cell = abs(fract(p) - .5);
       vec2 q = cell - vec2(.412, .37);
       float edge = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .085;
       float aa = max(.009, fwidth(edge));
       float joint = smoothstep(-.014-aa, -.014+aa, edge);
       float bevel = smoothstep(-.058-aa,-.058+aa,edge) - joint;
       float block = .82 + tint * .23 + grain * .1 - joint * .34 + bevel * .1;
       float shade = mix(meadow, block, smoothstep(.22,.94,pavement));
       if (deck > .5) {
         vec2 board = ground * vec2(.5, 3.);
         board.x += mod(floor(board.y), 2.) * .5;
         vec2 rim = abs(fract(board) - .5);
         float seam = smoothstep(.45, .50, max(rim.x, rim.y));
         float fibers = field(ground * vec2(2., 38.));
         shade = .76 + .26 * hash(floor(board)) + .2 * fibers - .45 * seam;
       }
       diffuseColor.rgb *= shade;`,
    );
  };
  return material;
}

export function createWaterGlintMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
      attribute float waterWeight;
      varying float weight;
      varying vec2 water;
      void main() {
        weight = waterWeight;
        water = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float time;
      varying float weight;
      varying vec2 water;
      ${noise}
      void main() {
        vec2 p = water * vec2(2.1, 7.5);
        float swell = field(p*.48 + vec2(.15,-.31)*time);
        float wave = field(p + vec2(-time*.38, time*.42+swell*1.5));
        float sparkle = smoothstep(.75,.91,wave) * smoothstep(.3,.65,swell);
        float bank = 1.-smoothstep(.38,.95,weight);
        float foam = 1.-smoothstep(.01,.055,abs(weight-.55+(wave-.5)*.22));
        vec3 hue = mix(vec3(.08,.5,.69), vec3(.32,.83,.78), bank + swell*.35);
        gl_FragColor = vec4(mix(hue,vec3(.91,1.,1.),sparkle+foam*.62),
          smoothstep(.05,.5,weight)*(.23+.44*sparkle+.28*foam));
        gl_FragColor = sRGBTransferEOTF(gl_FragColor);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}
