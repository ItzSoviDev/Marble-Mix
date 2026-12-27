import * as THREE from 'three';

/**
 * Post-processing cinematic lens optics shader:
 * - Subtle radial chromatic aberration at outer lens edges
 * - Gentle S-curve micro-contrast with cool slate shadows & warm tungsten highlights
 * - Organic animated 35mm film grain
 * - Smooth optical edge vignette
 */
export const CinemaOpticsShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uAberration: { value: 0.0009 },
    uGrain: { value: 0.018 },
    uVignette: { value: 0.34 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAberration;
    uniform float uGrain;
    uniform float uVignette;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);

      // Subtle radial optical dispersion at frame edges
      vec2 offset = dir * uAberration * dist * 1.8;
      float r = texture2D(tDiffuse, vUv - offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv + offset).b;
      vec3 col = vec3(r, g, b);

      // Subtle post-AgX Kodak Vision3 500T filmic halation restricted strictly to extreme specular pinpoints
      float hRad = 0.0032;
      vec3 h0 = texture2D(tDiffuse, vUv + vec2(hRad, 0.0)).rgb;
      vec3 h1 = texture2D(tDiffuse, vUv - vec2(hRad, 0.0)).rgb;
      vec3 h2 = texture2D(tDiffuse, vUv + vec2(0.0, hRad)).rgb;
      vec3 h3 = texture2D(tDiffuse, vUv - vec2(0.0, hRad)).rgb;
      vec3 haloSum =
        max(h0 - vec3(0.94), vec3(0.0)) +
        max(h1 - vec3(0.94), vec3(0.0)) +
        max(h2 - vec3(0.94), vec3(0.0)) +
        max(h3 - vec3(0.94), vec3(0.0));
      col += haloSum * 0.03 * vec3(1.0, 0.52, 0.30);

      // Subtle eye-friendly photographic split-tone (deep clean shadows, natural warm highlights)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.96, 0.975, 1.0);
      vec3 highTint = vec3(1.005, 0.995, 0.975);
      col *= mix(shadowTint, highTint, smoothstep(0.18, 0.78, luma));

      // Gentle optical S-curve polish without lifting midtones or creating glare
      vec3 cSafe = clamp(col, 0.0, 1.0);
      col = mix(col, cSafe * cSafe * (3.0 - 2.0 * cSafe), 0.14);

      // Fine organic 35mm film grain (stronger in midtones/shadows, clean in bright peaks)
      float grainMask = 1.0 - smoothstep(0.45, 0.95, luma) * 0.80;
      float grain = (hash12(vUv * 1280.0 + fract(uTime * 17.3) * 113.0) - 0.5) * (uGrain * 0.82) * grainMask;
      col = clamp(col + grain, 0.0, 1.0);

      // Smooth cinematic edge vignette framing the stage comfortably
      float vig = smoothstep(0.36, 0.94, dist);
      col *= mix(1.0, 1.0 - uVignette * 0.95, vig);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

/**
 * Volumetric Tyndall light cone shader attached beneath every rail-mounted studio track spotlight can.
 * Fresnel edge falloff + smooth top-to-bottom fade avoids any hard geometric cone edges.
 */
export function createVolumetricBeamMaterial(
  colorHex = 0xffd79e,
  opacity = 0.16
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        // vUv.y = 1 near spotlight lens, 0 at wide bottom
        float verticalFade = smoothstep(0.0, 0.82, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        vec3 vDir = normalize(vViewPos);
        float edge = pow(abs(dot(normalize(vNormalView), vDir)), 2.65);
        float alpha = verticalFade * edge * uOpacity;
        gl_FragColor = vec4(uColor * alpha * 0.95, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export interface StudioDustSystem {
  points: THREE.Points;
  update: (timeSec: number, centerX: number, centerY: number, pulse: number) => void;
  dispose: () => void;
}

/**
 * Floating sunlit/spotlighted micro-dust motes drifting lazily through the macro studio air.
 * Entire motion executes in the vertex shader with soft bokeh radial circles in the fragment shader.
 */
export function createStudioDustMotes(count = 240): StudioDustSystem {
  const geo = new THREE.BufferGeometry();
  const offsets = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 2);

  let seed = 9137;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    offsets[i * 3] = (rand() - 0.5) * 18.0;
    offsets[i * 3 + 1] = (rand() - 0.5) * 11.5;
    offsets[i * 3 + 2] = 0.8 + rand() * 5.8;
    seeds[i * 2] = rand() * Math.PI * 2;
    seeds[i * 2 + 1] = 0.65 + rand() * 1.35;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(offsets, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2(0, 0) },
      uPulse: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aSeed;
      uniform float uTime;
      uniform vec2 uCenter;
      uniform float uPulse;
      varying float vAlpha;
      varying float vWarmth;
      void main() {
        float phase = aSeed.x;
        float speed = aSeed.y;
        vec3 pos = position;
        // Wrap gently around camera focal window so dust fills the whole long track
        pos.x = uCenter.x + mod(pos.x - uCenter.x + sin(uTime * 0.14 * speed + phase) * 0.9 + 9.0, 18.0) - 9.0;
        pos.y = uCenter.y + mod(pos.y - uCenter.y + cos(uTime * 0.18 * speed + phase * 1.7) * 0.6 + uTime * 0.08 * speed + 5.75, 11.5) - 5.75;
        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(1.0, -mvPos.z);
        gl_PointSize = clamp((10.5 * speed + uPulse * 3.0) / dist * 1.35, 1.2, 5.2);
        vAlpha = (0.06 + 0.065 * sin(uTime * 0.85 * speed + phase)) * (1.0 + uPulse * 0.3);
        vWarmth = fract(phase * 0.37);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vWarmth;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.06, d);
        vec3 tint = mix(vec3(0.76, 0.90, 1.0), vec3(1.0, 0.89, 0.72), vWarmth);
        gl_FragColor = vec4(tint, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 10;

  return {
    points,
    update(timeSec: number, centerX: number, centerY: number, pulse: number) {
      mat.uniforms.uTime.value = timeSec;
      mat.uniforms.uCenter.value.set(centerX, centerY);
      mat.uniforms.uPulse.value = pulse;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
