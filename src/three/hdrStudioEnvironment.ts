import * as THREE from 'three';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates a high-resolution floating-point HDR (HalfFloatType) 1024x512 equirectangular
 * luxury photography studio cyclorama panorama processed via PMREMGenerator.
 * Uses smooth curved parabolic studio softboxes & ceiling scrims (no boxy crossbars)
 * with radiance up to 14.0 so brushed metals, chrome rails, brass, walnut lacquer,
 * and optical crown glass exhibit razor-sharp macro reflections.
 */
export function createProceduralHdrStudioEnvironment(
  renderer: THREE.WebGLRenderer
): THREE.Texture {
  const W = 1024;
  const H = 512;
  const data = new Uint16Array(W * H * 4);
  const toHalf = THREE.DataUtils.toHalfFloat;

  // Precompute normalized light directions for tight studio parabolic highlights
  const keyLen = Math.hypot(-0.54, 0.56, 0.63);
  const kx = -0.54 / keyLen;
  const ky = 0.56 / keyLen;
  const kz = 0.63 / keyLen;

  const rimLen = Math.hypot(0.76, 0.22, 0.61);
  const rx = 0.76 / rimLen;
  const ry = 0.22 / rimLen;
  const rz = 0.61 / rimLen;

  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    const phi = (v - 0.5) * Math.PI;
    const cosPhi = Math.cos(phi);
    const dirY = Math.sin(phi);

    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const theta = (u - 0.5) * Math.PI * 2.0;
      const dirX = Math.sin(theta) * cosPhi;
      const dirZ = Math.cos(theta) * cosPhi;

      // 1. Deep dark photographic cyclorama gradient (prevents washed-out diffuse wall glare)
      const skyGrad = smoothstep(-0.25, 0.78, dirY);
      const floorBounce = smoothstep(0.05, -0.72, dirY);
      let r = 0.014 + 0.026 * skyGrad + 0.042 * floorBounce;
      let g = 0.017 + 0.032 * skyGrad + 0.032 * floorBounce;
      let b = 0.026 + 0.045 * skyGrad + 0.022 * floorBounce;

      // Subtle cool studio horizon band for cylindrical chrome rails & bevel highlights
      const horizon = Math.exp(-dirY * dirY * 14.0) * 0.12;
      r += horizon * 0.88;
      g += horizon * 0.96;
      b += horizon * 1.12;

      // 2. Primary Upper-Left Tall Parabolic Studio Softbox (tight controlled 5300K key reflection)
      const keyDot = dirX * kx + dirY * ky + dirZ * kz;
      if (keyDot > 0.25) {
        const ax = Math.abs(dirX + 0.52);
        const ay = Math.abs(dirY - 0.48);
        const softEdge =
          smoothstep(0.40, 0.16, ax) *
          smoothstep(0.48, 0.18, ay) *
          smoothstep(0.14, 0.48, dirZ);
        const hotCore = Math.pow(Math.max(0, keyDot), 34.0) * 4.6;
        const softHalo = Math.pow(Math.max(0, keyDot), 7.0) * 0.75;
        const rad = softEdge * 8.6 + hotCore + softHalo;
        r += rad * 1.03;
        g += rad * 0.98;
        b += rad * 0.90;
      }

      // 3. Right Narrow Vertical Cool Strip Rim Box (steel-blue edge separation)
      if (dirZ > 0.06) {
        const stripX = Math.abs(dirX - 0.74);
        const stripY = Math.abs(dirY - 0.16);
        const strip =
          smoothstep(0.15, 0.035, stripX) *
          smoothstep(0.68, 0.36, stripY) *
          smoothstep(0.08, 0.38, dirZ);
        const rimDot = Math.max(0, dirX * rx + dirY * ry + dirZ * rz);
        const rimRad = strip * 7.8 + Math.pow(rimDot, 18.0) * 1.4;
        r += rimRad * 0.74;
        g += rimRad * 0.90;
        b += rimRad * 1.08;
      }

      // 4. Overhead Ceiling Daylight Scrim Strip (catches top chamfers on rails & brass collars)
      if (dirY > 0.48) {
        const skyLen = smoothstep(0.82, 0.42, Math.abs(dirX));
        const skyWid = smoothstep(0.42, 0.12, Math.abs(dirZ + 0.05));
        const skyRad = skyLen * skyWid * smoothstep(0.5, 0.74, dirY) * 4.4;
        r += skyRad * 0.93;
        g += skyRad * 0.97;
        b += skyRad * 1.04;
      }

      // 5. Lower Warm Oak/Gold Floor Reflector Card
      if (dirY < -0.22 && dirZ > 0.0) {
        const bounce =
          smoothstep(-0.22, -0.70, dirY) *
          smoothstep(0.0, 0.55, dirZ) *
          smoothstep(0.90, 0.20, Math.abs(dirX));
        const br = bounce * 0.75;
        r += br * 1.06;
        g += br * 0.86;
        b += br * 0.64;
      }

      // 6. Rear Studio Fill Reflector
      if (dirZ < -0.28) {
        const rear =
          smoothstep(-0.28, -0.82, dirZ) *
          smoothstep(0.75, 0.12, Math.abs(dirY - 0.08));
        const rr = rear * 1.15;
        r += rr * 0.72;
        g += rr * 0.86;
        b += rr * 1.04;
      }

      const idx = (y * W + x) * 4;
      data[idx] = toHalf(r);
      data[idx + 1] = toHalf(g);
      data[idx + 2] = toHalf(b);
      data[idx + 3] = toHalf(1.0);
    }
  }

  const hdrTex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
  hdrTex.magFilter = THREE.LinearFilter;
  hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.generateMipmaps = false;
  hdrTex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTarget = pmrem.fromEquirectangular(hdrTex);
  hdrTex.dispose();
  pmrem.dispose();

  return envTarget.texture;
}

export interface OpticalCrystalUniforms {
  uEnvWallTop: { value: THREE.Color };
  uEnvWallBot: { value: THREE.Color };
  uEnvKeyTint: { value: THREE.Color };
  uEnvWarmBounce: { value: THREE.Color };
  uPulse: { value: number };
}

/**
 * Analytic Dual-Bounce Ray-Sphere Optical Crown-Glass Shader (K9 Borosilicate, IOR 1.54):
 * - Smooth curved studio parabolic softbox crescent reflections (zero boxy grid stickers)
 * - Exact 3-channel RGB Snell's Law Refraction & Abbe Chromatic Dispersion (R:1.518, G:1.540, B:1.572)
 * - Live inverted convex-lens scene refraction of the wall palette & architectural track rail behind the sphere
 * - Beer-Lambert volumetric clarity (crystal-clear center, optical limb depth, luminous Fresnel grazing wrap)
 * - Focused lower-right caustic glow synced to live audio transients
 */
export function createOpticalCrystalShaderMaterial(
  uniforms: OpticalCrystalUniforms
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uEnvWallTop: uniforms.uEnvWallTop,
      uEnvWallBot: uniforms.uEnvWallBot,
      uEnvKeyTint: uniforms.uEnvKeyTint,
      uEnvWarmBounce: uniforms.uEnvWarmBounce,
      uPulse: uniforms.uPulse,
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uEnvWallTop;
      uniform vec3 uEnvWallBot;
      uniform vec3 uEnvKeyTint;
      uniform vec3 uEnvWarmBounce;
      uniform float uPulse;

      varying vec3 vNormalView;
      varying vec3 vViewPos;

      // Curved photographic studio softbox environment for razor-sharp mirror catchlights
      vec3 evalStudioSpec(vec3 R) {
        vec3 d = normalize(R);
        vec3 col = mix(uEnvWallBot * 0.45, uEnvWallTop * 0.72, smoothstep(-0.75, 0.75, d.y));

        // 1. Primary curved studio overhead diffuser softbox (smoothly beveled rectangular strip, zero grid bars)
        float bx = dot(d, normalize(vec3(0.82, 0.0, 0.57)));
        float by = dot(d, normalize(vec3(-0.24, 0.85, 0.47)));
        float keyMask = smoothstep(0.32, 0.20, abs(bx + 0.36))
                      * smoothstep(0.28, 0.16, abs(by - 0.58))
                      * smoothstep(0.05, 0.35, d.z);
        // Tight crisp studio highlight crest + feather
        float crest = pow(max(0.0, dot(d, normalize(vec3(-0.40, 0.58, 0.71)))), 42.0);
        float glint = pow(max(0.0, dot(d, normalize(vec3(-0.42, 0.60, 0.68)))), 240.0);
        col += uEnvKeyTint * (keyMask * 0.95 + crest * 0.65 + glint * 1.45);

        // 2. Slim vertical cool rim reflector curving along the lower-right glass flank
        float rimStrip = smoothstep(0.14, 0.03, abs(d.x - 0.78))
                       * smoothstep(0.66, 0.28, abs(d.y - 0.06))
                       * smoothstep(-0.05, 0.32, d.z);
        col += vec3(0.76, 0.92, 1.12) * rimStrip * 0.92;

        // 3. Subtle warm oak studio bench bounce along lower edge
        float warmBounce = smoothstep(-0.28, -0.82, d.y) * smoothstep(-0.1, 0.62, d.z) * 0.36;
        col += uEnvWarmBounce * warmBounce;

        return col;
      }

      // Live inverted convex-lens refraction of studio wall gradient, horizon rail, and backlight
      vec3 evalSceneRefract(vec3 dir) {
        vec3 d = normalize(dir);
        float invY = -d.y;
        // High-contrast inverted wall luminance gradient through 42mm convex glass ball
        vec3 col = mix(uEnvWallBot * 0.65, uEnvWallTop * 1.15, smoothstep(-0.70, 0.65, invY));

        // Crisp curved refracted chrome track rail & brass horizon meniscus inside outer glass lens
        float railLine = exp(-pow((invY - 0.14 + d.x * 0.16) * 14.0, 2.0));
        col += mix(vec3(0.74, 0.82, 0.92), uEnvKeyTint, 0.35) * railLine * 0.52;

        // Inverted studio skylight hotspot refracted into lower belly of crystal sphere
        float skylight = pow(max(0.0, dot(d, normalize(vec3(0.30, -0.62, -0.72)))), 8.0) * 0.78;
        col += uEnvKeyTint * skylight;
        return col;
      }

      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        vec3 I = -V;
        float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);

        // 1. Physically accurate Schlick Fresnel for solid optical crown glass (IOR 1.54)
        float R0 = 0.048;
        float fresnel = R0 + (1.0 - R0) * pow(1.0 - ndv, 4.2);

        // 2. Analytic Dual-Bounce RGB Snell's Law Refraction & Abbe Dispersion
        float iorR = 1.516;
        float iorG = 1.540;
        float iorB = 1.576;

        vec3 inR = refract(I, N, 1.0 / iorR);
        vec3 inG = refract(I, N, 1.0 / iorG);
        vec3 inB = refract(I, N, 1.0 / iorB);

        float dChord = max(0.0, -dot(inG, N)) * 2.0;
        vec3 exitN = normalize(N + inG * dChord);
        vec3 outR = refract(inR, -exitN, iorR);
        vec3 outG = refract(inG, -exitN, iorG);
        vec3 outB = refract(inB, -exitN, iorB);

        vec3 dirR = length(outR) > 0.01 ? outR : reflect(inR, -exitN);
        vec3 dirG = length(outG) > 0.01 ? outG : reflect(inG, -exitN);
        vec3 dirB = length(outB) > 0.01 ? outB : reflect(inB, -exitN);

        vec3 refrCol = vec3(
          evalSceneRefract(dirR).r,
          evalSceneRefract(dirG).g,
          evalSceneRefract(dirB).b
        );

        // 3. Subtle Beer-Lambert borosilicate depth tint (cool crystal aqua-slate near edge)
        vec3 sigma = vec3(0.20, 0.10, 0.07);
        refrCol *= exp(-sigma * dChord * 0.65);

        // 4. Outer curved studio mirror reflection
        vec3 R = reflect(I, N);
        vec3 reflCol = evalStudioSpec(R);

        // 5. Crisp optical TIR dark meniscus border + prism fringe + bottom-right caustic focus
        float grazing = pow(1.0 - ndv, 3.0);
        // Very thin outer total-internal-reflection dark hairline right at extreme perimeter (gives weighty glass thickness)
        float tirRing = smoothstep(0.26, 0.10, ndv) * smoothstep(0.01, 0.09, ndv);
        float edgePrism = smoothstep(0.32, 0.08, ndv) * smoothstep(0.015, 0.11, ndv);
        vec3 dispFringe = mix(vec3(0.34, 0.86, 1.0), vec3(1.0, 0.72, 0.34), smoothstep(-0.35, 0.45, N.y));

        // Concentrated lower-right optical focus caustic glowing sharply inside thick crystal lens
        float caustic = pow(max(0.0, dot(N, normalize(vec3(0.36, -0.78, 0.51)))), 8.5)
                      * smoothstep(0.70, 0.14, ndv);

        // Razor-clean warm upper-left & cool right Fresnel grazing edge arcs
        vec2 nXY = normalize(N.xy + vec2(0.0001));
        float rimWarm = smoothstep(-0.1, 0.86, dot(nXY, normalize(vec2(-0.62, 0.78))));
        float rimCool = smoothstep(-0.08, 0.86, dot(nXY, normalize(vec2(0.84, 0.24))));
        vec3 rimLight = (uEnvKeyTint * rimWarm * 0.82 + vec3(0.74, 0.92, 1.12) * rimCool * 0.72) * grazing;

        vec3 finalCol = mix(refrCol, reflCol, clamp(fresnel * 1.35 + 0.06, 0.0, 0.97));
        finalCol *= (1.0 - tirRing * 0.26);
        finalCol += rimLight;
        finalCol += dispFringe * edgePrism * 0.24;
        finalCol += uEnvKeyTint * caustic * (0.58 + uPulse * 0.28);

        // Crystal-clear interior (~3% alpha) so Murano swirls & 24 micro-bubbles shine,
        // rising sharply on curved softbox reflections, focused caustic, and outer TIR glass rim
        float reflPeak = max(max(reflCol.r, reflCol.g), reflCol.b);
        float rimPeak = max(max(rimLight.r, rimLight.g), rimLight.b);
        float specMask = smoothstep(0.24, 0.95, max(reflPeak, rimPeak));
        float alpha = clamp(
          0.03 +
          tirRing * 0.24 +
          fresnel * 0.66 +
          caustic * 0.52 +
          specMask * 0.88,
          0.03,
          0.97
        );

        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}
