import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { sampleCourseAtTime } from '../course/courseBuilder';
import type { BuiltCourse, CoursePadNode, StageEnvironmentId, Vec3 } from '../types/music';
import {
  CinemaOpticsShader,
  createStudioDustMotes,
  createVolumetricBeamMaterial,
  type StudioDustSystem,
} from './cinemaEffects';
import { STAGE_ENVIRONMENT_PRESETS } from './environments';
import {
  createOpticalCrystalShaderMaterial,
  createProceduralHdrStudioEnvironment,
  type OpticalCrystalUniforms,
} from './hdrStudioEnvironment';
import {
  createComputerAlcove,
  createCorkboardAlcove,
  createIslandAlcove,
  createToyTrainProp,
  createWallBadges,
  type DioramaBuildResult,
  type DioramaMaterialKit,
} from './dioramaProps';
import {
  createAcousticMeshTextures,
  createAlcoveBackdropTexture,
  createBlueprintTexture,
  createBoxDropShadowTexture,
  createBrushedMetalTextures,
  createCalacattaMarbleTextures,
  createContactAoTexture,
  createCorkTexture,
  createCrtScreenController,
  createFloppyLabelTexture,
  createFoliageBumpTexture,
  createGlassReflectionTexture,
  createLensVignetteTexture,
  createLightWashTexture,
  createMarbleCausticTexture,
  createObsidianBasaltTextures,
  createRubberPadTextures,
  createTerracottaPlasterTextures,
  createTrackShadowTexture,
  createWallGrainTextures,
  createWalnutWoodTextures,
  type CrtScreenController,
  type PbrTextureSet,
  type WallTextureSet,
} from './proceduralTextures';

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);

interface ImpactRingRuntime {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  active: boolean;
}

interface PadRuntime {
  node: CoursePadNode;
  root: THREE.Group;
  headGroup: THREE.Group;
  glowMat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  flaps?: THREE.Mesh[];
  energy: number;
  lastTriggeredLoop: number;
}

export interface StageHudSnapshot {
  currentTime: number;
  totalDuration: number;
  trackIndex: number;
  trackTitle: string;
}

export interface MarbleStageOptions {
  container: HTMLElement;
  getPlaybackState: () => {
    isPlaying: boolean;
    time: number;
    audioLevel: number;
    course: BuiltCourse;
    onLoopOrEnd: () => void;
    onHudSync: (snapshot: StageHudSnapshot) => void;
  };
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class MarbleStage {
  private container: HTMLElement;
  private getPlaybackState: MarbleStageOptions['getPlaybackState'];
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private opticsPass: ShaderPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private courseGroup: THREE.Group;
  private marbleGroup: THREE.Group;
  private marbleCore: THREE.Group;
  private marbleCoreGemMat: THREE.MeshStandardMaterial;
  private marbleShellMat: THREE.Material;
  private crystalUniforms: OpticalCrystalUniforms = {
    uEnvWallTop: { value: new THREE.Color(0x28303c) },
    uEnvWallBot: { value: new THREE.Color(0x10151e) },
    uEnvKeyTint: { value: new THREE.Color(0xfff5e6) },
    uEnvWarmBounce: { value: new THREE.Color(0xc9a074) },
    uPulse: { value: 0 },
  };
  private causticMesh: THREE.Mesh;
  private causticMat: THREE.MeshBasicMaterial;
  private dustSystem: StudioDustSystem;
  private beamMat: THREE.ShaderMaterial;
  private hemi: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private heroSpot: THREE.SpotLight;
  private rimLight: THREE.DirectionalLight;
  private hitPointLight: THREE.PointLight;
  private softboxWarm: THREE.RectAreaLight | null = null;
  private softboxCool: THREE.RectAreaLight | null = null;
  private vignetteMesh: THREE.Mesh;
  private vignetteMat: THREE.MeshBasicMaterial;
  private maxAniso: number;
  private currentEnvId: StageEnvironmentId = 'atelier';
  private lastCourseWallTintHex = 0x4b5563;
  private envTextures: Partial<Record<StageEnvironmentId, WallTextureSet>> = {};
  private envBloomBase = 0.25;
  private envCausticBase = 0.66;
  private crtController: CrtScreenController;
  private blueprintTex: THREE.CanvasTexture;
  private floppyTex: THREE.CanvasTexture;
  private wallTex: WallTextureSet;
  private walnutTex: WallTextureSet;
  private metalTex: PbrTextureSet;
  private rubberTex: PbrTextureSet;
  private acousticTex: WallTextureSet;
  private corkTex: THREE.CanvasTexture;
  private foliageBumpTex: THREE.CanvasTexture;
  private contactAoTex: THREE.CanvasTexture;
  private boxDropShadowTex: THREE.CanvasTexture;
  private trackShadowTex: THREE.CanvasTexture;
  private causticTex: THREE.CanvasTexture;
  private crtBackdropTex: THREE.CanvasTexture;
  private terrariumBackdropTex: THREE.CanvasTexture;
  private warmWashTex: THREE.CanvasTexture;
  private coolWashTex: THREE.CanvasTexture;
  private glassReflectTex: THREE.CanvasTexture;
  private vignetteTex: THREE.CanvasTexture;
  private wallSpotUniform = { value: new THREE.Vector3(0, 0, 2) };
  private marbleContactMesh: THREE.Mesh;

  private chromeMat: THREE.MeshStandardMaterial;
  private darkPadMat: THREE.MeshStandardMaterial;
  private padHousingMat: THREE.MeshStandardMaterial;
  private wallMat: THREE.MeshStandardMaterial;
  private walnutMat: THREE.MeshPhysicalMaterial;
  private brushedMetalMat: THREE.MeshPhysicalMaterial;
  private brassMat: THREE.MeshStandardMaterial;
  private acousticMeshMat: THREE.MeshStandardMaterial;
  private corkMat: THREE.MeshStandardMaterial;
  private contactAoMat: THREE.MeshBasicMaterial;
  private boxDropShadowMat: THREE.MeshBasicMaterial;
  private trackShadowMat: THREE.MeshBasicMaterial;
  private warmWashMat: THREE.MeshBasicMaterial;
  private coolWashMat: THREE.MeshBasicMaterial;
  private glassPaneMat: THREE.MeshBasicMaterial;
  private spotLensMat: THREE.MeshStandardMaterial;
  private dioramaKit: DioramaMaterialKit;
  private shakeEnergy = 0;

  private padRuntimes: PadRuntime[] = [];
  private impactRings: ImpactRingRuntime[] = [];
  private disposableCourseGeos: THREE.BufferGeometry[] = [];
  private disposableCourseMats: THREE.Material[] = [];
  private disposableCrystalAssets: { geos: THREE.BufferGeometry[]; mats: THREE.Material[] } = {
    geos: [],
    mats: [],
  };

  // Shared reusable geometries across hundreds/thousands of pads in full-length songs
  private sharedRodGeo: THREE.CylinderGeometry;
  private sharedFlangeGeo: THREE.CylinderGeometry;
  private sharedCollarGeo: THREE.CylinderGeometry;
  private sharedBoltGeo: THREE.CylinderGeometry;
  private sharedContactAoGeo: THREE.PlaneGeometry;
  private sharedRailCapGeo: THREE.SphereGeometry;
  private sharedRubberPadGeo: THREE.ExtrudeGeometry;
  private sharedRubberRimGeo: THREE.ExtrudeGeometry;
  private sharedRubberGrooveGeo: THREE.ExtrudeGeometry;
  private sharedRubberCapGeo: THREE.CylinderGeometry;
  private sharedGemGeo: THREE.IcosahedronGeometry;
  private sharedGemInnerGeo: THREE.OctahedronGeometry;
  private sharedGemCradleGeo: THREE.TorusGeometry;
  private sharedSpeakerBoxGeo: THREE.BoxGeometry;
  private sharedSpeakerGrilleGeo: THREE.PlaneGeometry;
  private sharedSpeakerRingGeo: THREE.TorusGeometry;
  private sharedSpeakerOuterRingGeo: THREE.TorusGeometry;
  private sharedSpeakerConeGeo: THREE.CylinderGeometry;
  private sharedSpeakerDustCapGeo: THREE.SphereGeometry;
  private sharedSpeakerFlapGeo: THREE.BoxGeometry;
  private sharedSpeakerPinGeo: THREE.CylinderGeometry;
  private sharedSpeakerScrewGeo: THREE.CylinderGeometry;
  private sharedPrismGeo: THREE.ExtrudeGeometry;
  private sharedPrismCoreGeo: THREE.BoxGeometry;
  private sharedPrismClampGeo: THREE.BoxGeometry;
  private sharedRungGeo: THREE.CylinderGeometry;
  private sharedPinGeo: THREE.CylinderGeometry;

  private camPos = new THREE.Vector3(0.8, 1.4, 11.4);
  private camLook = new THREE.Vector3(-0.3, 0.2, 0.9);
  private dragOffsetX = 0;
  private dragOffsetY = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastSampleTime = 0;
  private loopEpoch = 0;
  private lastHudPushAt = 0;
  private lastCrtPushAt = 0;

  private frameId = 0;
  private isTimeoutFrame = false;
  private disposed = false;
  private lastTickPerf = performance.now();

  constructor(options: MarbleStageOptions) {
    this.container = options.container;
    this.getPlaybackState = options.getPlaybackState;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f141c);
    this.scene.fog = new THREE.FogExp2(0x0f141c, 0.013);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 160);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Genuine floating-point HDR (HalfFloatType) studio panorama with restrained IBL fill
    // so shadows stay velvety dark while metals & glass keep crisp speculars.
    this.scene.environment = createProceduralHdrStudioEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.62;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.maxAniso = maxAniso;

    // Shared Studio PBR Textures & Materials (with Sobel tangent-space normal maps)
    this.wallTex = createWallGrainTextures(maxAniso);
    this.envTextures.atelier = this.wallTex;
    this.walnutTex = createWalnutWoodTextures(maxAniso);
    this.metalTex = createBrushedMetalTextures(maxAniso);
    this.rubberTex = createRubberPadTextures(maxAniso);
    this.acousticTex = createAcousticMeshTextures(maxAniso);
    this.corkTex = createCorkTexture(maxAniso);
    this.foliageBumpTex = createFoliageBumpTexture();
    this.contactAoTex = createContactAoTexture();
    this.boxDropShadowTex = createBoxDropShadowTexture();
    this.trackShadowTex = createTrackShadowTexture();
    this.causticTex = createMarbleCausticTexture();
    this.crtBackdropTex = createAlcoveBackdropTexture(
      '#282320',
      '#0e1118',
      'rgba(218, 168, 108, 0.22)'
    );
    this.terrariumBackdropTex = createAlcoveBackdropTexture(
      '#46505c',
      '#1a212b',
      'rgba(255, 232, 196, 0.36)'
    );
    this.warmWashTex = createLightWashTexture(
      'rgba(255, 208, 148, 0.22)',
      'rgba(255, 174, 102, 0.06)'
    );
    this.coolWashTex = createLightWashTexture(
      'rgba(165, 205, 235, 0.16)',
      'rgba(105, 160, 210, 0.04)'
    );
    this.glassReflectTex = createGlassReflectionTexture();
    this.vignetteTex = createLensVignetteTexture();

    this.wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wallTex.map,
      normalMap: this.wallTex.normalMap,
      normalScale: new THREE.Vector2(0.2, 0.2),
      roughness: 0.92,
      metalness: 0.03,
      roughnessMap: this.wallTex.roughnessMap,
    });
    // Photographic gallery lighting, clean world-space beveled stone slab reveals & per-block variation
    this.wallMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSpotPos = this.wallSpotUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWallWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vWallWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSpotPos;
          varying vec3 vWallWorldPos;`
        )
        .replace(
          '#include <opaque_fragment>',
          `
            // Architectural pilaster corner ambient occlusion framing the main acoustic playfield
            float pilasterAo = 0.56 + 0.44 * smoothstep(9.9, 5.8, abs(vWallWorldPos.x));
            // Overhead gallery key-light pool tracking the rolling crystal marble (calibrated low-glare falloff)
            vec2 delta = (vWallWorldPos.xy - (uSpotPos.xy + vec2(-0.8, 1.5))) * vec2(0.115, 0.145);
            float pool = exp(-dot(delta, delta));
            float keyFalloff = 0.48 + pool * 0.40;

            // Single crisp world-space stone/concrete slab reveal grid (no double UV seam mismatch)
            float seamY = mod(vWallWorldPos.y + 40.0, 4.25);
            float grooveY = smoothstep(0.048, 0.008, seamY) * 0.34;
            float lipY = smoothstep(0.105, 0.048, seamY) * smoothstep(0.032, 0.048, seamY) * 0.095;
            float seamX = mod(vWallWorldPos.x + 30.0, 6.4);
            float grooveX = smoothstep(0.044, 0.008, seamX) * 0.28;
            float lipX = smoothstep(0.095, 0.044, seamX) * smoothstep(0.028, 0.044, seamX) * 0.065;

            // Subtle per-slab natural stone block variation (each ashlar block has unique depth)
            vec2 slabId = vec2(floor((vWallWorldPos.x + 30.0) / 6.4), floor((vWallWorldPos.y + 40.0) / 4.25));
            float slabTone = fract(sin(dot(slabId, vec2(127.1, 311.7))) * 43758.5453);
            float slabVar = 0.945 + slabTone * 0.11;

            // Sub-pixel mineral micro-grain so stone surfaces feel physically etched even up close
            float microHash = fract(sin(dot(floor(vWallWorldPos.xy * 135.0), vec2(12.9898, 78.233))) * 43758.5453);
            float microGrain = 0.965 + microHash * 0.07;

            float slabMod = (1.0 - max(grooveY, grooveX) + max(lipY, lipX)) * slabVar * microGrain;
            outgoingLight *= pilasterAo * keyFalloff * slabMod;
            #include <opaque_fragment>
          `
        );
    };

    this.chromeMat = new THREE.MeshStandardMaterial({
      color: 0xc2ccd8,
      metalness: 0.94,
      roughness: 0.14,
      normalMap: this.metalTex.normalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      envMapIntensity: 1.45,
    });

    this.brushedMetalMat = new THREE.MeshPhysicalMaterial({
      color: 0x727f94,
      metalness: 0.9,
      roughness: 0.27,
      anisotropy: 0.78,
      normalMap: this.metalTex.normalMap,
      normalScale: new THREE.Vector2(0.26, 0.26),
      roughnessMap: this.metalTex.roughnessMap,
      envMapIntensity: 1.35,
    });

    this.brassMat = new THREE.MeshStandardMaterial({
      color: 0xc79850,
      metalness: 0.9,
      roughness: 0.22,
      normalMap: this.metalTex.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      envMapIntensity: 1.4,
    });

    this.darkPadMat = new THREE.MeshStandardMaterial({
      color: 0x1b222e,
      roughness: 0.38,
      metalness: 0.52,
      normalMap: this.metalTex.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
    });

    this.padHousingMat = new THREE.MeshStandardMaterial({
      color: 0x222831,
      metalness: 0.78,
      roughness: 0.36,
      normalMap: this.metalTex.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
    });

    this.walnutMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.walnutTex.map,
      normalMap: this.walnutTex.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: this.walnutTex.roughnessMap,
      roughness: 0.62,
      metalness: 0.04,
      clearcoat: 0.34,
      clearcoatRoughness: 0.42,
    });

    this.acousticMeshMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.acousticTex.map,
      normalMap: this.acousticTex.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: this.acousticTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.06,
    });

    this.corkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.corkTex,
      roughness: 0.92,
      metalness: 0.02,
    });

    this.contactAoMat = new THREE.MeshBasicMaterial({
      map: this.contactAoTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });

    this.boxDropShadowMat = new THREE.MeshBasicMaterial({
      map: this.boxDropShadowTex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });

    this.trackShadowMat = new THREE.MeshBasicMaterial({
      map: this.trackShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    this.warmWashMat = new THREE.MeshBasicMaterial({
      map: this.warmWashTex,
      transparent: true,
      opacity: 0.10,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.coolWashMat = new THREE.MeshBasicMaterial({
      map: this.coolWashTex,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.glassPaneMat = new THREE.MeshBasicMaterial({
      map: this.glassReflectTex,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.spotLensMat = new THREE.MeshStandardMaterial({
      color: 0xf0dec0,
      emissive: 0xb88442,
      emissiveIntensity: 0.42,
      roughness: 0.3,
    });

    this.dioramaKit = {
      walnutMat: this.walnutMat,
      brushedMetalMat: this.brushedMetalMat,
      darkMetalMat: this.darkPadMat,
      brassMat: this.brassMat,
      acousticMeshMat: this.acousticMeshMat,
      corkMat: this.corkMat,
      contactAoMat: this.contactAoMat,
      boxDropShadowMat: this.boxDropShadowMat,
      trackShadowMat: this.trackShadowMat,
      chromeMat: this.chromeMat,
      crtBackdropTex: this.crtBackdropTex,
      terrariumBackdropTex: this.terrariumBackdropTex,
      warmWashMat: this.warmWashMat,
      coolWashMat: this.coolWashMat,
      glassPaneMat: this.glassPaneMat,
      foliageBumpTex: this.foliageBumpTex,
    };

    this.beamMat = createVolumetricBeamMaterial(0xffe1b0, 0.1);
    this.crtController = createCrtScreenController(maxAniso);
    this.blueprintTex = createBlueprintTexture(maxAniso);
    this.floppyTex = createFloppyLabelTexture(maxAniso);

    // Cinematic Macro Studio Lighting Rig (restrained key-to-fill ratio + 2048px soft shadows + controlled RectAreaLights)
    this.hemi = new THREE.HemisphereLight(0x7b93b8, 0x0e1218, 0.34);
    this.scene.add(this.hemi);

    this.keyLight = new THREE.DirectionalLight(0xffebd0, 1.24);
    this.keyLight.position.set(-9.5, 10.5, 11.5);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.radius = 3.5;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 42;
    const d = 14;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Hero SpotLight pool following the marble for subtle macro falloff (no blowout)
    this.heroSpot = new THREE.SpotLight(0xfff0d6, 26, 34, 0.56, 0.92, 1.38);
    this.heroSpot.position.set(0, 6.5, 11);
    this.heroSpot.castShadow = false;
    this.scene.add(this.heroSpot);
    this.scene.add(this.heroSpot.target);

    this.rimLight = new THREE.DirectionalLight(0x98bee8, 0.68);
    this.rimLight.position.set(11, 4.5, 7.5);
    this.scene.add(this.rimLight);

    // Elongated studio softbox panels on hardware GPUs for crisp watch-grade specular ribbons
    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      this.softboxWarm = new THREE.RectAreaLight(0xffe8c6, 2.1, 11, 3.0);
      this.softboxWarm.position.set(-6, 5.5, 9.5);
      this.softboxWarm.lookAt(0, 0, 0.8);
      this.scene.add(this.softboxWarm);

      this.softboxCool = new THREE.RectAreaLight(0xb0d4f5, 1.5, 3.2, 9.5);
      this.softboxCool.position.set(8, 2.5, 8.5);
      this.softboxCool.lookAt(0, 0, 0.8);
      this.scene.add(this.softboxCool);
    }

    // Camera-attached cinema lens vignette (active on software WebGL where EffectComposer is skipped)
    this.scene.add(this.camera);
    const vigGeo = new THREE.PlaneGeometry(1, 1);
    this.vignetteMat = new THREE.MeshBasicMaterial({
      map: this.vignetteTex,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      depthWrite: false,
    });
    this.disposableCrystalAssets.geos.push(vigGeo);
    this.disposableCrystalAssets.mats.push(this.vignetteMat);
    this.vignetteMesh = new THREE.Mesh(vigGeo, this.vignetteMat);
    this.vignetteMesh.position.set(0, 0, -0.5);
    this.vignetteMesh.renderOrder = 999;
    this.vignetteMesh.visible = this.isSoftwareGl;
    this.camera.add(this.vignetteMesh);

    this.hitPointLight = new THREE.PointLight(0x38bdf8, 0.0, 9.5, 1.6);
    this.hitPointLight.position.set(0, 0, 2.5);
    this.scene.add(this.hitPointLight);

    this.courseGroup = new THREE.Group();
    this.scene.add(this.courseGroup);

    // Floating sunlit/spotlighted micro-dust motes drifting lazily through studio air
    this.dustSystem = createStudioDustMotes(240);
    this.scene.add(this.dustSystem.points);

    // Dynamic wall-projected optical glass shadow + focused refracted caustic crescent behind the marble
    const causticGeo = new THREE.PlaneGeometry(2.1, 2.1);
    this.causticMat = new THREE.MeshBasicMaterial({
      map: this.causticTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.disposableCrystalAssets.geos.push(causticGeo);
    this.disposableCrystalAssets.mats.push(this.causticMat);
    this.causticMesh = new THREE.Mesh(causticGeo, this.causticMat);
    this.causticMesh.position.set(0, 0, 0.025);
    this.causticMesh.renderOrder = 1;
    this.scene.add(this.causticMesh);

    // Tight optical contact shadow directly underneath the marble sphere so it looks heavy on steel rails
    const marbleContactGeo = new THREE.PlaneGeometry(0.95, 0.56);
    const marbleContactMat = new THREE.MeshBasicMaterial({
      map: this.contactAoTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.disposableCrystalAssets.geos.push(marbleContactGeo);
    this.disposableCrystalAssets.mats.push(marbleContactMat);
    this.marbleContactMesh = new THREE.Mesh(marbleContactGeo, marbleContactMat);
    this.marbleContactMesh.rotation.x = -Math.PI * 0.42;
    this.marbleContactMesh.renderOrder = 1;
    this.scene.add(this.marbleContactMesh);

    // Hyperrealistic Optical Crystal Marble with suspended 3D cat's-eye ribbons & micro-bubbles
    const { marbleGroup, coreGroup, coreGemMat, shellMat } =
      this.createHyperrealisticCrystalMarble();
    this.marbleGroup = marbleGroup;
    this.marbleCore = coreGroup;
    this.marbleCoreGemMat = coreGemMat;
    this.marbleShellMat = shellMat;
    this.scene.add(this.marbleGroup);

    // Full HDR Post-Processing Pipeline (GPU): Bloom -> AgX OutputPass -> Post-AgX Cinema Optics/Halation
    // (OutputPass runs BEFORE CinemaOpticsShader so AgX processes full >1.0 HDR highlights cleanly!)
    if (!this.isSoftwareGl) {
      const renderTarget = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      this.composer = new EffectComposer(this.renderer, renderTarget);
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.composer.setSize(width, height);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
        0.025,
        0.26,
        1.65
      );
      this.composer.addPass(this.bloomPass);

      this.composer.addPass(new OutputPass());

      this.opticsPass = new ShaderPass(CinemaOpticsShader);
      this.composer.addPass(this.opticsPass);
    }

    // Pre-allocated expanding shockwave ring pool for crisp beat & vocal pad impacts
    const ringGeo = new THREE.RingGeometry(0.32, 0.44, 32);
    this.disposableCrystalAssets.geos.push(ringGeo);
    for (let i = 0; i < 8; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.visible = false;
      this.scene.add(ringMesh);
      this.disposableCrystalAssets.mats.push(ringMat);
      this.impactRings.push({
        mesh: ringMesh,
        mat: ringMat,
        age: 0,
        maxAge: 0.34,
        active: false,
      });
    }

    // Shared reusable geometries (created once, reused across entire playlist)
    this.sharedRodGeo = new THREE.CylinderGeometry(0.036, 0.036, 1.55, 10);
    this.sharedRodGeo.rotateX(Math.PI / 2);
    this.sharedFlangeGeo = new THREE.CylinderGeometry(0.115, 0.135, 0.058, 16);
    this.sharedFlangeGeo.rotateX(Math.PI / 2);
    this.sharedCollarGeo = new THREE.CylinderGeometry(0.062, 0.068, 0.085, 12);
    this.sharedCollarGeo.rotateX(Math.PI / 2);
    this.sharedBoltGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.036, 6);
    this.sharedBoltGeo.rotateX(Math.PI / 2);
    this.sharedContactAoGeo = new THREE.PlaneGeometry(0.56, 0.56);
    this.sharedRailCapGeo = new THREE.SphereGeometry(0.048, 10, 10);

    const rubberShape = new THREE.Shape();
    rubberShape.absarc(-0.24, 0, 0.28, Math.PI * 0.5, Math.PI * 1.5, false);
    rubberShape.absarc(0.24, 0, 0.28, -Math.PI * 0.5, Math.PI * 0.5, false);
    this.sharedRubberPadGeo = new THREE.ExtrudeGeometry(rubberShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.042,
      bevelSegments: 3,
    });
    this.sharedRubberPadGeo.center();
    this.sharedRubberPadGeo.rotateX(Math.PI / 2);

    const rimShape = new THREE.Shape();
    rimShape.absarc(-0.24, 0, 0.315, Math.PI * 0.5, Math.PI * 1.5, false);
    rimShape.absarc(0.24, 0, 0.315, -Math.PI * 0.5, Math.PI * 0.5, false);
    this.sharedRubberRimGeo = new THREE.ExtrudeGeometry(rimShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    this.sharedRubberRimGeo.center();
    this.sharedRubberRimGeo.rotateX(Math.PI / 2);

    const grooveShape = new THREE.Shape();
    grooveShape.absarc(-0.24, 0, 0.332, Math.PI * 0.5, Math.PI * 1.5, false);
    grooveShape.absarc(0.24, 0, 0.332, -Math.PI * 0.5, Math.PI * 0.5, false);
    this.sharedRubberGrooveGeo = new THREE.ExtrudeGeometry(grooveShape, {
      depth: 0.015,
      bevelEnabled: false,
    });
    this.sharedRubberGrooveGeo.center();
    this.sharedRubberGrooveGeo.rotateX(Math.PI / 2);

    this.sharedRubberCapGeo = new THREE.CylinderGeometry(0.115, 0.135, 0.13, 14);

    this.sharedGemGeo = new THREE.IcosahedronGeometry(0.45, 0);
    this.sharedGemGeo.scale(1.26, 0.68, 0.92);
    this.sharedGemInnerGeo = new THREE.OctahedronGeometry(0.24, 0);
    this.sharedGemCradleGeo = new THREE.TorusGeometry(0.32, 0.032, 8, 20);
    this.sharedGemCradleGeo.rotateX(Math.PI / 2);

    this.sharedSpeakerBoxGeo = new THREE.BoxGeometry(0.8, 0.66, 0.78);
    this.sharedSpeakerGrilleGeo = new THREE.PlaneGeometry(0.68, 0.54);
    this.sharedSpeakerRingGeo = new THREE.TorusGeometry(0.23, 0.032, 10, 24);
    this.sharedSpeakerOuterRingGeo = new THREE.TorusGeometry(0.275, 0.022, 8, 24);
    this.sharedSpeakerConeGeo = new THREE.CylinderGeometry(0.18, 0.075, 0.08, 18);
    this.sharedSpeakerConeGeo.rotateX(Math.PI / 2);
    this.sharedSpeakerDustCapGeo = new THREE.SphereGeometry(0.068, 12, 10);
    this.sharedSpeakerFlapGeo = new THREE.BoxGeometry(0.3, 0.044, 0.34);
    this.sharedSpeakerPinGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.42, 10);
    this.sharedSpeakerPinGeo.rotateX(Math.PI / 2);
    this.sharedSpeakerScrewGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.02, 8);
    this.sharedSpeakerScrewGeo.rotateX(Math.PI / 2);

    const prismShape = new THREE.Shape();
    prismShape.absarc(-0.34, 0, 0.16, Math.PI * 0.5, Math.PI * 1.5, false);
    prismShape.absarc(0.34, 0, 0.16, -Math.PI * 0.5, Math.PI * 0.5, false);
    this.sharedPrismGeo = new THREE.ExtrudeGeometry(prismShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    this.sharedPrismGeo.center();
    this.sharedPrismGeo.rotateX(Math.PI / 2);
    this.sharedPrismCoreGeo = new THREE.BoxGeometry(0.64, 0.04, 0.08);
    this.sharedPrismClampGeo = new THREE.BoxGeometry(0.09, 0.24, 0.46);

    this.sharedRungGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.5, 6);
    this.sharedRungGeo.rotateX(Math.PI / 2);
    this.sharedPinGeo = new THREE.CylinderGeometry(0.024, 0.024, 1.45, 8);
    this.sharedPinGeo.rotateX(Math.PI / 2);

    // Interaction listeners
    this.bindEvents();
    this.handleResize();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.scheduleNextTick();
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  private createHyperrealisticCrystalMarble(): {
    marbleGroup: THREE.Group;
    coreGroup: THREE.Group;
    coreGemMat: THREE.MeshStandardMaterial;
    shellMat: THREE.Material;
  } {
    const group = new THREE.Group();
    const coreGroup = new THREE.Group();
    const r = 0.38;

    // 1. Artisanal blown Murano / Borosilicate cat's-eye glass ribbons (tapered organic thickness, deep rich hues, ZERO cartoon neon emissive)
    const buildTaperedRibbonGeo = (
      phase: number,
      twist: number,
      maxRad: number,
      spread: number
    ): THREE.BufferGeometry => {
      const segs = 32;
      const radSegs = 10;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const y = THREE.MathUtils.lerp(-r * 0.84, r * 0.84, u);
        const env = Math.sin(u * Math.PI);
        const ang = phase + u * Math.PI * twist;
        const dist = r * spread * Math.pow(env, 0.72);
        pts.push(new THREE.Vector3(Math.cos(ang) * dist, y, Math.sin(ang) * dist));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const frames = curve.computeFrenetFrames(segs, false);
      const positions: number[] = [];
      const normals: number[] = [];
      const indices: number[] = [];
      const v = new THREE.Vector3();
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const p = curve.getPointAt(u);
        const n = frames.normals[i];
        const b = frames.binormals[i];
        const taper = Math.max(0.002, Math.sin(u * Math.PI) * maxRad);
        for (let j = 0; j <= radSegs; j++) {
          const theta = (j / radSegs) * Math.PI * 2;
          // Flattened optically-magnified Murano glass ribbon cross-section
          const rx = Math.cos(theta) * taper * 2.15;
          const ry = Math.sin(theta) * taper * 0.65;
          v.set(
            p.x + rx * n.x + ry * b.x,
            p.y + rx * n.y + ry * b.y,
            p.z + rx * n.z + ry * b.z
          );
          positions.push(v.x, v.y, v.z);
          const nx = rx * n.x + ry * b.x;
          const ny = rx * n.y + ry * b.y;
          const nz = rx * n.z + ry * b.z;
          normals.push(nx, ny, nz);
        }
      }
      const stride = radSegs + 1;
      for (let i = 0; i < segs; i++) {
        for (let j = 0; j < radSegs; j++) {
          const a = i * stride + j;
          const b = (i + 1) * stride + j;
          const c = (i + 1) * stride + (j + 1);
          const d = i * stride + (j + 1);
          indices.push(a, b, d, b, c, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    const ribbonSpecs = [
      { color: 0x0b63b8, emissive: 0x0a3c70, phase: 0, twist: 1.78, maxRad: r * 0.15, spread: 0.42 },
      { color: 0xcf561a, emissive: 0x702a0b, phase: 2.08, twist: 1.78, maxRad: r * 0.135, spread: 0.40 },
      { color: 0x168d96, emissive: 0x0a4a50, phase: 4.18, twist: 1.84, maxRad: r * 0.11, spread: 0.36 },
      { color: 0xeef3f8, emissive: 0x64748b, phase: 1.04, twist: 1.78, maxRad: r * 0.068, spread: 0.44 },
    ];

    for (const spec of ribbonSpecs) {
      const geo = buildTaperedRibbonGeo(spec.phase, spec.twist, spec.maxRad, spec.spread);
      const mat = new THREE.MeshPhysicalMaterial({
        color: spec.color,
        emissive: spec.emissive,
        emissiveIntensity: 0.22,
        roughness: 0.03,
        metalness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        iridescence: 0.85,
        iridescenceIOR: 1.48,
        envMapIntensity: 2.1,
      });
      this.disposableCrystalAssets.geos.push(geo);
      this.disposableCrystalAssets.mats.push(mat);
      coreGroup.add(new THREE.Mesh(geo, mat));
    }

    // 2. Subtle deep focal crystal heart (reacts cleanly to real audio beats without turning the marble into a bulb)
    const coreGemGeo = new THREE.OctahedronGeometry(r * 0.095, 0);
    const coreGemMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.12,
      roughness: 0.06,
      metalness: 0.55,
      flatShading: true,
    });
    this.disposableCrystalAssets.geos.push(coreGemGeo);
    this.disposableCrystalAssets.mats.push(coreGemMat);
    coreGroup.add(new THREE.Mesh(coreGemGeo, coreGemMat));

    // 3. 24 tiny trapped crystal air bubbles catching pinpoint macro highlights
    const bubbleGeo = new THREE.SphereGeometry(1, 10, 10);
    const bubbleMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f9ff,
      roughness: 0.01,
      metalness: 0.22,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 2.4,
    });
    this.disposableCrystalAssets.geos.push(bubbleGeo);
    this.disposableCrystalAssets.mats.push(bubbleMat);
    const bubbleOffsets: [number, number, number, number][] = [
      [0.14, 0.12, 0.08, 0.013],
      [-0.12, -0.09, 0.12, 0.011],
      [0.08, -0.16, -0.07, 0.015],
      [-0.15, 0.06, -0.09, 0.01],
      [0.04, 0.19, -0.04, 0.012],
      [-0.06, -0.19, 0.05, 0.012],
      [0.18, -0.02, -0.03, 0.009],
      [-0.1, 0.15, 0.06, 0.008],
      [0.07, 0.05, -0.15, 0.01],
      [-0.18, -0.03, -0.02, 0.008],
      [0.02, -0.1, 0.16, 0.009],
      [0.12, 0.18, -0.06, 0.007],
      [-0.04, 0.08, 0.17, 0.009],
      [0.16, -0.11, 0.06, 0.008],
      [-0.14, 0.11, -0.08, 0.007],
      [0.0, -0.22, -0.03, 0.009],
      [0.09, 0.21, 0.03, 0.007],
      [-0.08, -0.03, -0.18, 0.008],
      [0.21, 0.06, 0.04, 0.008],
      [-0.2, 0.14, 0.02, 0.007],
      [0.05, -0.23, 0.06, 0.008],
      [-0.13, -0.16, -0.06, 0.009],
      [0.15, 0.16, 0.09, 0.007],
      [-0.03, 0.24, -0.05, 0.008],
    ];
    for (const [bx, by, bz, br] of bubbleOffsets) {
      const bMesh = new THREE.Mesh(bubbleGeo, bubbleMat);
      bMesh.position.set(bx, by, bz);
      bMesh.scale.setScalar(br);
      coreGroup.add(bMesh);
    }
    group.add(coreGroup);

    // 4. Outer Optical Crown-Glass Sphere (64x64 smoothness)
    const shellGeo = new THREE.SphereGeometry(r, 64, 64);
    this.disposableCrystalAssets.geos.push(shellGeo);

    let shellMat: THREE.Material;
    if (!this.isSoftwareGl) {
      // Hardware GPU: true scene transmission + Abbe chromatic dispersion + Beer-Lambert attenuation
      shellMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.0,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.0,
        specularIntensity: 1.0,
        specularColor: new THREE.Color(0xffffff),
        ior: 1.54,
        thickness: 1.35,
        dispersion: 2.2,
        transmission: 0.99,
        attenuationColor: new THREE.Color(0xeaf6ff),
        attenuationDistance: 4.5,
        iridescence: 0.12,
        iridescenceIOR: 1.45,
        transparent: false,
        envMapIntensity: 2.1,
      });
    } else {
      // Analytic Dual-Bounce Ray-Sphere Optical Crown-Glass Shader (Snell's Law, RGB Abbe dispersion, Beer-Lambert absorption)
      shellMat = createOpticalCrystalShaderMaterial(this.crystalUniforms);
    }

    this.disposableCrystalAssets.mats.push(shellMat);
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    shellMesh.castShadow = !this.isSoftwareGl;
    shellMesh.renderOrder = 2;
    group.add(shellMesh);

    return { marbleGroup: group, coreGroup, coreGemMat, shellMat };
  }

  private clearCourseMeshes(): void {
    while (this.courseGroup.children.length > 0) {
      this.courseGroup.remove(this.courseGroup.children[0]);
    }
    for (const geo of this.disposableCourseGeos) geo.dispose();
    for (const mat of this.disposableCourseMats) mat.dispose();
    this.disposableCourseGeos = [];
    this.disposableCourseMats = [];
    this.padRuntimes = [];
    for (const ring of this.impactRings) {
      ring.active = false;
      ring.age = 0;
      ring.mesh.visible = false;
      ring.mat.opacity = 0;
    }
  }

  private getOrCreateEnvTexture(envId: StageEnvironmentId): WallTextureSet {
    const cached = this.envTextures[envId];
    if (cached) return cached;
    let built: WallTextureSet;
    if (envId === 'marble') {
      built = createCalacattaMarbleTextures(this.maxAniso);
    } else if (envId === 'obsidian') {
      built = createObsidianBasaltTextures(this.maxAniso);
    } else if (envId === 'terracotta') {
      built = createTerracottaPlasterTextures(this.maxAniso);
    } else {
      built = this.wallTex;
    }
    this.envTextures[envId] = built;
    return built;
  }

  private applyEnvironmentVisuals(): void {
    const preset = STAGE_ENVIRONMENT_PRESETS[this.currentEnvId];
    const tex = this.getOrCreateEnvTexture(this.currentEnvId);

    this.wallMat.map = tex.map;
    this.wallMat.normalMap = tex.normalMap;
    this.wallMat.normalScale.set(preset.wallNormalScale, preset.wallNormalScale);
    this.wallMat.roughnessMap = tex.roughnessMap;
    this.wallMat.roughness = preset.wallRoughness;
    this.wallMat.metalness = preset.wallMetalness;

    if (preset.wallUseCourseTint) {
      const tint = new THREE.Color(this.lastCourseWallTintHex).lerp(
        new THREE.Color(preset.wallColor),
        0.14
      );
      this.wallMat.color.copy(tint);
      const bgCol = new THREE.Color(this.lastCourseWallTintHex).multiplyScalar(0.55);
      this.scene.background = bgCol;
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(bgCol);
        this.scene.fog.density = preset.fogDensity;
      }
    } else {
      this.wallMat.color.setHex(preset.wallColor);
      const bgCol = new THREE.Color(preset.bgColor);
      this.scene.background = bgCol;
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(bgCol);
        this.scene.fog.density = preset.fogDensity;
      }
    }
    this.wallMat.needsUpdate = true;

    this.walnutMat.color.setHex(preset.walnutTint);
    this.walnutMat.roughness = preset.walnutRoughness;
    this.walnutMat.clearcoat = preset.walnutClearcoat;
    this.brushedMetalMat.color.setHex(preset.brushedMetalColor);
    this.brushedMetalMat.roughness = preset.brushedMetalRoughness;
    this.brassMat.color.setHex(preset.brassColor);
    this.darkPadMat.color.setHex(preset.darkPadColor);

    this.hemi.color.setHex(preset.hemiSky);
    this.hemi.groundColor.setHex(preset.hemiGround);
    this.hemi.intensity = preset.hemiIntensity;
    this.keyLight.color.setHex(preset.keyColor);
    this.keyLight.intensity = preset.keyIntensity;
    this.heroSpot.color.setHex(preset.spotColor);
    this.heroSpot.intensity = preset.spotIntensity;
    this.rimLight.color.setHex(preset.rimColor);
    this.rimLight.intensity = preset.rimIntensity;

    if (this.softboxWarm && this.softboxCool) {
      this.softboxWarm.color.setHex(preset.softboxWarmColor);
      this.softboxWarm.intensity = preset.softboxWarmIntensity;
      this.softboxCool.color.setHex(preset.softboxCoolColor);
      this.softboxCool.intensity = preset.softboxCoolIntensity;
    }

    this.beamMat.uniforms.uColor.value.setHex(preset.beamColor);
    this.beamMat.uniforms.uOpacity.value = preset.beamOpacity;
    this.spotLensMat.color.setHex(preset.spotLensColor);
    this.spotLensMat.emissive.setHex(preset.spotLensEmissive);
    this.warmWashMat.opacity = preset.washWarmOpacity;
    this.vignetteMat.opacity = preset.vignetteOpacity;
    this.envBloomBase = preset.bloomBase;
    this.envCausticBase = preset.causticOpacity;

    // Sync live environment-inverted refraction colors to deeper eye-friendly wall tones
    if (this.currentEnvId === 'marble') {
      this.crystalUniforms.uEnvWallTop.value.setHex(0x888076);
      this.crystalUniforms.uEnvWallBot.value.setHex(0x3a342e);
      this.crystalUniforms.uEnvKeyTint.value.setHex(0xf2e4cc);
      this.crystalUniforms.uEnvWarmBounce.value.setHex(0xa88f6c);
    } else if (this.currentEnvId === 'obsidian') {
      this.crystalUniforms.uEnvWallTop.value.setHex(0x162030);
      this.crystalUniforms.uEnvWallBot.value.setHex(0x060910);
      this.crystalUniforms.uEnvKeyTint.value.setHex(0xb4d6f0);
      this.crystalUniforms.uEnvWarmBounce.value.setHex(0xa6784c);
    } else if (this.currentEnvId === 'terracotta') {
      this.crystalUniforms.uEnvWallTop.value.setHex(0x6b4232);
      this.crystalUniforms.uEnvWallBot.value.setHex(0x26140d);
      this.crystalUniforms.uEnvKeyTint.value.setHex(0xf2d5b2);
      this.crystalUniforms.uEnvWarmBounce.value.setHex(0xb87c52);
    } else {
      this.crystalUniforms.uEnvWallTop.value.setHex(0x242e3c);
      this.crystalUniforms.uEnvWallBot.value.setHex(0x0d1118);
      this.crystalUniforms.uEnvKeyTint.value.setHex(0xf0dfc4);
      this.crystalUniforms.uEnvWarmBounce.value.setHex(0x967652);
    }
  }

  public setEnvironment(envId: StageEnvironmentId): void {
    if (this.currentEnvId === envId) return;
    this.currentEnvId = envId;
    this.applyEnvironmentVisuals();
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Rebuilds all 3D wall geometry, chrome wire rails, dioramas, and beat-reactive instruments
   * whenever the user adds, removes, trims, or re-themes songs.
   */
  public rebuildCourse(course: BuiltCourse): void {
    this.clearCourseMeshes();
    this.loopEpoch++;

    this.lastCourseWallTintHex = course.wallTintHex;

    if (course.segments.length === 0) {
      this.applyEnvironmentVisuals();
      this.buildStudioWallArchitecture(52, 0);
      this.marbleGroup.position.set(-2.4, 1.4, 1.55);
      this.camLook.set(0, 0.4, 0.7);
      this.camPos.set(1.2, 1.4, 12.6);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      if (this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.camera);
      return;
    }

    // Apply active studio environment (respecting song tint when atelier is active)
    this.applyEnvironmentVisuals();

    // Compute vertical bounds of the course to size the expansive studio wall cleanly
    let minY = 0;
    let maxY = 4;
    for (const seg of course.segments) {
      minY = Math.min(minY, seg.entryPos.y, seg.exitPos.y);
      maxY = Math.max(maxY, seg.entryPos.y, seg.exitPos.y);
    }
    for (const pad of course.pads) {
      minY = Math.min(minY, pad.position.y);
      maxY = Math.max(maxY, pad.position.y);
    }

    const wallHeight = Math.max(52, maxY - minY + 46);
    const wallCenterY = (maxY + minY) * 0.5;
    this.buildStudioWallArchitecture(wallHeight, wallCenterY);

    // Build Wire Rails & Piano Roll Supports
    for (const arc of course.arcs) {
      if (arc.type === 'rail' && arc.railPoints && arc.railPoints.length === 3) {
        this.buildWireRail(arc.railPoints);
      } else if (arc.type === 'piano-roll') {
        this.buildPianoDeckFrame(arc.startPos, arc.endPos);
      }
    }

    // Build Wall Diorama Alcoves along the full vertical course
    for (let i = 0; i < course.dioramas.length; i++) {
      const dItem = course.dioramas[i];
      let built: DioramaBuildResult;
      if (dItem.kind === 'computer') {
        built = createComputerAlcove(this.crtController, this.dioramaKit);
      } else if (dItem.kind === 'corkboard') {
        built = createCorkboardAlcove(this.blueprintTex, this.dioramaKit);
      } else if (dItem.kind === 'train') {
        built = createToyTrainProp(this.dioramaKit);
      } else if (dItem.kind === 'island') {
        built = createIslandAlcove(this.dioramaKit);
      } else {
        built = createWallBadges(this.floppyTex, this.dioramaKit);
      }
      this.disposableCourseGeos.push(...built.geos);
      this.disposableCourseMats.push(...built.mats);
      built.group.position.set(dItem.position.x, dItem.position.y, 0);
      this.courseGroup.add(built.group);
    }

    // Entry chrome wire rail leading into Track 0 entry point (adapts to flow direction)
    if (course.segments.length > 0) {
      const e0 = course.segments[0].entryPos;
      const dir = e0.x < 0 ? 1 : -1;
      this.buildWireRail([
        { x: e0.x - dir * 3.6, y: e0.y + 0.18, z: e0.z },
        { x: e0.x - dir * 1.8, y: e0.y + 0.05, z: e0.z },
        { x: e0.x, y: e0.y, z: e0.z },
      ]);
    }

    // Build Beat-Reactive Instruments
    for (const pad of course.pads) {
      this.buildPadInstrument(pad);
    }

    // Snap marble immediately to current time & frame starting diorama + instruments cleanly
    const sample = sampleCourseAtTime(course, this.getPlaybackState().time);
    const startDir = sample.position.x < 0 ? 1 : -1;
    this.marbleGroup.position.set(
      sample.position.x,
      sample.position.y,
      sample.position.z
    );
    this.camLook.set(sample.position.x + startDir * 1.6, sample.position.y + 0.15, 0.7);
    this.camPos.set(sample.position.x + startDir * 2.8, sample.position.y + 1.15, 12.6);
    const seg0 = course.segments[sample.trackIndex] ?? course.segments[0];
    this.crtController.update(
      seg0 ? seg0.title : 'MARBLE MIX',
      sample.trackIndex + 1,
      Math.max(1, course.segments.length),
      0.22
    );
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Builds the acoustic studio wall architecture: Venetian micro-cement panel field,
   * flanking oiled-walnut acoustic slat baffles over dark felt backing, brushed-aluminum
   * pilasters, and horizontal steel wall track rails with brass mounting cleats.
   */
  private buildStudioWallArchitecture(wallHeight: number, wallCenterY: number): void {
    const wallGeo = new THREE.PlaneGeometry(68, wallHeight, 1, 1);
    this.disposableCourseGeos.push(wallGeo);
    const wallMesh = new THREE.Mesh(wallGeo, this.wallMat);
    wallMesh.position.set(0, wallCenterY, 0);
    wallMesh.receiveShadow = true;
    this.courseGroup.add(wallMesh);

    // Deep matte-charcoal wool acoustic felt backing (non-metallic so slat recesses stay richly shadowed)
    const acousticFeltMat = new THREE.MeshStandardMaterial({
      color: 0x0a0c10,
      roughness: 0.98,
      metalness: 0.0,
    });
    const feltGeo = new THREE.BoxGeometry(6.1, wallHeight, 0.06);
    this.disposableCourseGeos.push(feltGeo);
    this.disposableCourseMats.push(acousticFeltMat);
    for (const side of [-1, 1]) {
      const felt = new THREE.Mesh(feltGeo, acousticFeltMat);
      felt.position.set(side * 12.6, wallCenterY, 0.02);
      felt.receiveShadow = true;
      this.courseGroup.add(felt);
    }

    // Instanced vertical chamfered oiled-walnut acoustic slat baffles with subtle per-slat natural tone variation
    const slatsPerSide = 12;
    const slatShape = new THREE.Shape();
    slatShape.moveTo(-0.082, -0.105);
    slatShape.lineTo(0.082, -0.105);
    slatShape.lineTo(0.068, 0.105);
    slatShape.lineTo(-0.068, 0.105);
    slatShape.closePath();
    const slatGeo = new THREE.ExtrudeGeometry(slatShape, {
      depth: wallHeight,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.016,
      bevelSegments: 3,
    });
    slatGeo.center();
    slatGeo.rotateX(Math.PI / 2);
    this.disposableCourseGeos.push(slatGeo);
    const slatInst = new THREE.InstancedMesh(slatGeo, this.walnutMat, slatsPerSide * 2);
    slatInst.castShadow = !this.isSoftwareGl;
    slatInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const slatColor = new THREE.Color();
    let idx = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < slatsPerSide; i++) {
        dummy.position.set(side * (10.22 + i * 0.44), wallCenterY, 0.155);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        slatInst.setMatrixAt(idx, dummy.matrix);
        const shade = 0.82 + ((i * 37) % 7) * 0.032;
        slatColor.setRGB(shade, shade * 0.94, shade * 0.88);
        slatInst.setColorAt(idx, slatColor);
        idx++;
      }
    }
    slatInst.instanceMatrix.needsUpdate = true;
    if (slatInst.instanceColor) slatInst.instanceColor.needsUpdate = true;
    slatInst.computeBoundingSphere();
    this.courseGroup.add(slatInst);

    // Satin architectural bronze/charcoal vertical pilasters bordering the main playfield
    const pilasterMat = new THREE.MeshStandardMaterial({
      color: 0x20252d,
      metalness: 0.42,
      roughness: 0.56,
      normalMap: this.metalTex.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
    });
    const beadMat = new THREE.MeshStandardMaterial({
      color: 0xa6824c,
      metalness: 0.78,
      roughness: 0.34,
    });
    const pilasterGeo = new THREE.BoxGeometry(0.24, wallHeight, 0.30);
    const brassBeadGeo = new THREE.BoxGeometry(0.036, wallHeight, 0.33);
    this.disposableCourseGeos.push(pilasterGeo, brassBeadGeo);
    this.disposableCourseMats.push(pilasterMat, beadMat);
    for (const side of [-1, 1]) {
      const pilaster = new THREE.Mesh(pilasterGeo, pilasterMat);
      pilaster.position.set(side * 9.85, wallCenterY, 0.14);
      pilaster.castShadow = !this.isSoftwareGl;
      pilaster.receiveShadow = true;
      const bead = new THREE.Mesh(brassBeadGeo, beadMat);
      bead.position.set(side * 9.72, wallCenterY, 0.155);
      this.courseGroup.add(pilaster, bead);
    }

    // Horizontal dark anodized architectural light track, rail-clamped spotlight cans & tucked conduit cables
    const railGeo = new THREE.BoxGeometry(19.2, 0.11, 0.085);
    const cleatGeo = new THREE.BoxGeometry(0.16, 0.14, 0.1);
    const clampGeo = new THREE.BoxGeometry(0.14, 0.13, 0.13);
    const stemGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8);
    const canGeo = new THREE.CylinderGeometry(0.095, 0.125, 0.26, 16);
    const bezelGeo = new THREE.TorusGeometry(0.12, 0.014, 8, 16);
    bezelGeo.rotateX(Math.PI / 2);
    const lensGeo = new THREE.CircleGeometry(0.105, 16);
    lensGeo.rotateX(Math.PI / 2);
    const beamGeo = new THREE.CylinderGeometry(0.11, 0.98, 3.6, 20, 1, true);
    const washGeo = new THREE.PlaneGeometry(5.2, 4.8);
    this.disposableCourseGeos.push(railGeo, cleatGeo, clampGeo, stemGeo, canGeo, bezelGeo, lensGeo, beamGeo, washGeo);
    const railSpacing = 8.5;
    const minRailY = Math.floor((wallCenterY - wallHeight * 0.42) / railSpacing) * railSpacing;
    const maxRailY = Math.ceil((wallCenterY + wallHeight * 0.42) / railSpacing) * railSpacing;
    const railShadowGeo = new THREE.PlaneGeometry(19.6, 0.72);
    this.disposableCourseGeos.push(railShadowGeo);
    for (let ry = minRailY; ry <= maxRailY; ry += railSpacing) {
      const railShadow = new THREE.Mesh(railShadowGeo, this.trackShadowMat);
      railShadow.position.set(0, ry - 0.16, 0.015);
      railShadow.renderOrder = 0;
      this.courseGroup.add(railShadow);

      const rail = new THREE.Mesh(railGeo, pilasterMat);
      rail.position.set(0, ry, 0.04);
      rail.receiveShadow = true;
      this.courseGroup.add(rail);
      for (const cx of [-6.5, 0, 6.5]) {
        const cleat = new THREE.Mesh(cleatGeo, this.brassMat);
        cleat.position.set(cx, ry, 0.048);
        this.courseGroup.add(cleat);
      }

      // Studio track spotlight cans mounted flush via solid bronze gimbal yoke onto rail
      for (const lx of [-5.2, 5.2]) {
        const fixture = new THREE.Group();
        fixture.position.set(lx, ry, 0.065);

        const clamp = new THREE.Mesh(clampGeo, this.brassMat);
        clamp.position.set(0, 0, 0.025);

        const stem = new THREE.Mesh(stemGeo, this.darkPadMat);
        stem.rotation.x = Math.PI * 0.5;
        stem.position.set(0, -0.015, 0.095);

        const head = new THREE.Group();
        head.position.set(0, -0.045, 0.145);
        head.rotation.x = -0.34;
        head.rotation.z = lx < 0 ? 0.12 : -0.12;

        const can = new THREE.Mesh(canGeo, this.darkPadMat);
        can.position.set(0, -0.07, 0);
        const bezel = new THREE.Mesh(bezelGeo, this.brassMat);
        bezel.position.set(0, -0.20, 0);
        const lens = new THREE.Mesh(lensGeo, this.spotLensMat);
        lens.position.set(0, -0.198, 0);

        const beam = new THREE.Mesh(beamGeo, this.beamMat);
        beam.position.set(0, -1.98, 0);
        beam.renderOrder = 6;

        head.add(can, bezel, lens, beam);
        fixture.add(clamp, stem, head);

        const wash = new THREE.Mesh(washGeo, this.warmWashMat);
        wash.position.set(lx, ry - 1.85, 0.014);
        this.courseGroup.add(fixture, wash);
      }

      // Tucked dark-rubber conduit cable routed neatly just under the rail
      const cableCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-6.5, ry - 0.055, 0.05),
        new THREE.Vector3(-3.25, ry - 0.15, 0.055),
        new THREE.Vector3(0, ry - 0.055, 0.05),
        new THREE.Vector3(3.25, ry - 0.145, 0.055),
        new THREE.Vector3(6.5, ry - 0.055, 0.05),
      ]);
      const cableGeo = new THREE.TubeGeometry(cableCurve, 28, 0.018, 6, false);
      this.disposableCourseGeos.push(cableGeo);
      const cable = new THREE.Mesh(cableGeo, this.darkPadMat);
      this.courseGroup.add(cable);
    }
  }

  private addWallMountRosette(parent: THREE.Group, x: number, y: number, wallZ: number): void {
    const ao = new THREE.Mesh(this.sharedContactAoGeo, this.contactAoMat);
    ao.position.set(x, y, wallZ + 0.016);
    const flange = new THREE.Mesh(this.sharedFlangeGeo, this.brushedMetalMat);
    flange.position.set(x, y, wallZ + 0.029);
    const collar = new THREE.Mesh(this.sharedCollarGeo, this.brassMat);
    collar.position.set(x, y, wallZ + 0.068);
    parent.add(ao, flange, collar);

    // 3 machined hex mounting bolts around the rosette flange
    for (let b = 0; b < 3; b++) {
      const ang = (b * Math.PI * 2) / 3 + Math.PI / 6;
      const bolt = new THREE.Mesh(this.sharedBoltGeo, this.darkPadMat);
      bolt.position.set(
        x + Math.cos(ang) * 0.088,
        y + Math.sin(ang) * 0.088,
        wallZ + 0.055
      );
      parent.add(bolt);
    }
  }

  private buildWireRail(pts: Vec3[]): void {
    const zOffset = 0.24;
    const yDrop = -0.34;
    const frontCurve = new THREE.CatmullRomCurve3(
      pts.map((p) => new THREE.Vector3(p.x, p.y + yDrop, p.z + zOffset))
    );
    const backCurve = new THREE.CatmullRomCurve3(
      pts.map((p) => new THREE.Vector3(p.x, p.y + yDrop, p.z - zOffset))
    );

    const railFrontGeo = new THREE.TubeGeometry(frontCurve, 22, 0.036, 10, false);
    const railBackGeo = new THREE.TubeGeometry(backCurve, 22, 0.036, 10, false);
    this.disposableCourseGeos.push(railFrontGeo, railBackGeo);

    const meshF = new THREE.Mesh(railFrontGeo, this.chromeMat);
    const meshB = new THREE.Mesh(railBackGeo, this.chromeMat);
    meshF.castShadow = true;
    meshB.castShadow = true;
    this.courseGroup.add(meshF, meshB);

    // Stepped brass rail end-caps so tubes never look hollow-cut
    for (const curve of [frontCurve, backCurve]) {
      for (const u of [0, 1]) {
        const cap = new THREE.Mesh(this.sharedRailCapGeo, this.brassMat);
        cap.position.copy(curve.getPoint(u));
        this.courseGroup.add(cap);
      }
    }

    // Cross ties + wall mounting pins with rosette flanges & contact AO shadows
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const pF = frontCurve.getPoint(u);
      const pB = backCurve.getPoint(u);
      const rung = new THREE.Mesh(this.sharedRungGeo, this.brushedMetalMat);
      rung.position.set(pF.x, pF.y, (pF.z + pB.z) * 0.5);
      this.courseGroup.add(rung);

      if (i % 3 === 0) {
        const pin = new THREE.Mesh(this.sharedPinGeo, this.chromeMat);
        pin.position.set(pB.x, pB.y, pB.z * 0.5);
        this.courseGroup.add(pin);
        this.addWallMountRosette(this.courseGroup, pB.x, pB.y, 0);
      }
    }
  }

  private buildPianoDeckFrame(start: Vec3, end: Vec3): void {
    const midX = (start.x + end.x) * 0.5;
    const midY = (start.y + end.y) * 0.5 - 0.54;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy) + 0.4;
    const angle = Math.atan2(dy, dx);

    const frameGeo = new THREE.BoxGeometry(len, 0.14, 1.52);
    const trimGeo = new THREE.BoxGeometry(len, 0.032, 0.04);
    this.disposableCourseGeos.push(frameGeo, trimGeo);
    const frame = new THREE.Mesh(frameGeo, this.darkPadMat);
    frame.position.set(midX, midY, start.z);
    frame.rotation.z = angle;
    frame.castShadow = true;
    frame.receiveShadow = true;
    const trim = new THREE.Mesh(trimGeo, this.brassMat);
    trim.position.set(midX, midY, start.z + 0.77);
    trim.rotation.z = angle;
    this.courseGroup.add(frame, trim);

    // Decorative illuminated lacquered piano keys mounted along the launch deck
    const keyCount = 6;
    const keySpan = Math.max(0.35, (len - 0.5) / keyCount);
    const keyGeo = new THREE.BoxGeometry(keySpan * 0.88, 0.085, 1.26);
    const barGeo = new THREE.BoxGeometry(keySpan * 0.8, 0.022, 0.15);
    this.disposableCourseGeos.push(keyGeo, barGeo);

    const keyMat = new THREE.MeshPhysicalMaterial({
      color: 0x111722,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.06,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    const barMat = new THREE.MeshStandardMaterial({
      color: 0x266d94,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.34,
      roughness: 0.28,
    });
    this.disposableCourseMats.push(keyMat, barMat);

    for (let k = 0; k < keyCount; k++) {
      const frac = (k + 0.5) / keyCount;
      const kx = THREE.MathUtils.lerp(start.x, end.x, frac);
      const ky = THREE.MathUtils.lerp(start.y, end.y, frac) - 0.43;
      const keyMesh = new THREE.Mesh(keyGeo, keyMat);
      keyMesh.position.set(kx, ky, start.z);
      keyMesh.rotation.z = angle;
      const barMesh = new THREE.Mesh(barGeo, barMat);
      barMesh.position.set(kx, ky + 0.048, start.z + 0.34);
      barMesh.rotation.z = angle;
      this.courseGroup.add(keyMesh, barMesh);
    }

    // Wall support rods with rosettes & contact AO
    for (const frac of [-0.36, 0, 0.36]) {
      const rx = midX + dx * frac;
      const ry = midY + dy * frac;
      const rod = new THREE.Mesh(this.sharedRodGeo, this.chromeMat);
      rod.position.set(rx, ry, 0.77);
      this.courseGroup.add(rod);
      this.addWallMountRosette(this.courseGroup, rx, ry, 0);
    }
  }

  private buildPadInstrument(node: CoursePadNode): void {
    const root = new THREE.Group();
    root.position.set(node.position.x, node.position.y, node.position.z);

    // Brushed chrome standoff rod anchored to wall z=0 with stepped rosette, brass collar & contact AO
    const rodLen = Math.max(0.5, node.position.z);
    const rod = new THREE.Mesh(this.sharedRodGeo, this.chromeMat);
    rod.position.set(0, 0, -rodLen * 0.5);
    rod.castShadow = true;
    root.add(rod);
    this.addWallMountRosette(root, 0, 0, -rodLen);

    // Front brass locknut collar where standoff joins the instrument head
    const frontCollar = new THREE.Mesh(this.sharedCollarGeo, this.brassMat);
    frontCollar.position.set(0, 0, -0.32);
    root.add(frontCollar);

    // Head group oriented so local +Y aligns with the bounce normal
    const headGroup = new THREE.Group();
    _vecA.set(node.normal.x, node.normal.y, node.normal.z).normalize();
    _quat.setFromUnitVectors(_up, _vecA);
    headGroup.quaternion.copy(_quat);
    root.add(headGroup);

    const baseColor = new THREE.Color(node.colorHex);
    const glowMat = new THREE.MeshStandardMaterial({
      color: node.kind === 'piano-tile' ? 0x101620 : 0x1c2330,
      emissive: baseColor,
      emissiveIntensity:
        node.kind === 'speaker-cube'
          ? 0.22
          : node.kind === 'piano-tile'
            ? 0.03
            : 0.05,
      roughness:
        node.kind === 'glass-prism'
          ? 0.1
          : node.kind === 'rubber-pad'
            ? 0.78
            : node.kind === 'piano-tile'
              ? 0.14
              : 0.36,
      metalness: node.kind === 'crystal-gem' ? 0.25 : 0.18,
    });
    this.disposableCourseMats.push(glowMat);

    let flaps: THREE.Mesh[] | undefined;

    if (node.kind === 'piano-tile') {
      const tileW = node.tileWidth ?? 0.78;
      const chassisGeo = new THREE.BoxGeometry(tileW + 0.08, 0.09, 1.38);
      const tileGeo = new THREE.BoxGeometry(tileW, 0.11, 1.3);
      const barGeo = new THREE.BoxGeometry(tileW * 0.9, 0.024, 0.18);
      this.disposableCourseGeos.push(chassisGeo, tileGeo, barGeo);

      const chassis = new THREE.Mesh(chassisGeo, this.brushedMetalMat);
      chassis.position.set(0, -0.14, 0);
      chassis.castShadow = true;

      const lacquerKeyMat = new THREE.MeshPhysicalMaterial({
        color: 0x0e141f,
        emissive: baseColor,
        emissiveIntensity: 0.06,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      });
      this.disposableCourseMats.push(lacquerKeyMat);

      const tile = new THREE.Mesh(tileGeo, lacquerKeyMat);
      tile.position.set(0, -0.05, 0);
      tile.castShadow = true;
      tile.receiveShadow = true;

      const lightBarMat = new THREE.MeshStandardMaterial({
        color: 0x22688f,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.36,
        roughness: 0.28,
      });
      this.disposableCourseMats.push(lightBarMat);
      const bar = new THREE.Mesh(barGeo, lightBarMat);
      bar.position.set(0, 0.012, 0.36);
      headGroup.add(chassis, tile, bar);

      this.padRuntimes.push({
        node,
        root,
        headGroup,
        glowMat: lacquerKeyMat,
        baseColor,
        energy: 0,
        lastTriggeredLoop: -1,
      });
      this.courseGroup.add(root);
      return;
    } else if (node.kind === 'rubber-pad') {
      // Multi-material CNC-machined gunmetal aluminum bumper + brass collar ring + hairline recessed LED + 512px concentric elastomer cap
      const padDropAo = new THREE.Mesh(this.sharedContactAoGeo, this.contactAoMat);
      padDropAo.scale.set(2.85, 1.95, 1);
      padDropAo.position.set(0.24, -0.34, -rodLen + 0.014);
      padDropAo.renderOrder = 0;
      root.add(padDropAo);

      const rim = new THREE.Mesh(this.sharedRubberRimGeo, this.padHousingMat);
      rim.position.set(0, -0.285, 0);
      rim.castShadow = true;

      const brassTrim = new THREE.Mesh(this.sharedRubberGrooveGeo, this.brassMat);
      brassTrim.scale.set(0.985, 0.45, 0.985);
      brassTrim.position.set(0, -0.19, 0);

      const ledRingMat = new THREE.MeshStandardMaterial({
        color: baseColor.clone().lerp(new THREE.Color(0x161b24), 0.84),
        emissive: baseColor,
        emissiveIntensity: 0.035,
        roughness: 0.36,
        metalness: 0.25,
      });
      this.disposableCourseMats.push(ledRingMat);
      const ledRing = new THREE.Mesh(this.sharedRubberGrooveGeo, ledRingMat);
      ledRing.scale.set(0.992, 0.40, 0.992);
      ledRing.position.set(0, -0.172, 0);

      const padMatTop = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x2a303b).lerp(baseColor, 0.1),
        map: this.rubberTex.map,
        normalMap: this.rubberTex.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: this.rubberTex.roughnessMap,
        emissive: baseColor,
        emissiveIntensity: 0.01,
        roughness: 0.88,
        metalness: 0.06,
      });
      this.disposableCourseMats.push(padMatTop);

      const padMesh = new THREE.Mesh(this.sharedRubberPadGeo, padMatTop);
      padMesh.scale.y = 0.68;
      padMesh.position.set(0, -0.055, 0);
      padMesh.castShadow = true;
      padMesh.receiveShadow = true;

      const cap = new THREE.Mesh(this.sharedRubberCapGeo, this.brassMat);
      cap.position.set(0, -0.395, 0);
      headGroup.add(rim, brassTrim, ledRing, padMesh, cap);

      this.padRuntimes.push({
        node,
        root,
        headGroup,
        glowMat: ledRingMat,
        baseColor,
        energy: 0,
        lastTriggeredLoop: -1,
      });
      this.courseGroup.add(root);
      return;
    } else if (node.kind === 'crystal-gem') {
      const gemMat = new THREE.MeshPhysicalMaterial({
        color: baseColor.clone().lerp(new THREE.Color(0xffffff), 0.42),
        emissive: baseColor,
        emissiveIntensity: 0.22,
        flatShading: true,
        roughness: 0.04,
        metalness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        ior: 1.62,
        transparent: true,
        opacity: 0.68,
        envMapIntensity: 2.1,
      });
      this.disposableCourseMats.push(gemMat);

      const gem = new THREE.Mesh(this.sharedGemGeo, gemMat);
      gem.position.set(0, -0.22, 0);
      gem.rotation.y = (node.hitTimeLocal * 2.1) % Math.PI;
      gem.renderOrder = 2;
      gem.castShadow = true;

      const innerCore = new THREE.Mesh(this.sharedGemInnerGeo, this.chromeMat);
      innerCore.position.set(0, -0.22, 0);
      innerCore.rotation.y = gem.rotation.y + 0.6;
      innerCore.renderOrder = 1;

      const cradle = new THREE.Mesh(this.sharedGemCradleGeo, this.brassMat);
      cradle.position.set(0, -0.38, 0);
      headGroup.add(gem, innerCore, cradle);

      this.padRuntimes.push({
        node,
        root,
        headGroup,
        glowMat: gemMat,
        baseColor,
        energy: 0,
        lastTriggeredLoop: -1,
      });
      this.courseGroup.add(root);
      return;
    } else if (node.kind === 'speaker-cube') {
      const cab = new THREE.Mesh(this.sharedSpeakerBoxGeo, this.darkPadMat);
      cab.position.set(0, -0.33, 0);
      cab.castShadow = true;

      const grille = new THREE.Mesh(this.sharedSpeakerGrilleGeo, this.acousticMeshMat);
      grille.position.set(0, -0.33, 0.394);

      const outerBezel = new THREE.Mesh(this.sharedSpeakerOuterRingGeo, this.brushedMetalMat);
      outerBezel.position.set(0, -0.33, 0.4);

      const ring = new THREE.Mesh(this.sharedSpeakerRingGeo, glowMat);
      ring.position.set(0, -0.33, 0.408);

      const cone = new THREE.Mesh(this.sharedSpeakerConeGeo, this.darkPadMat);
      cone.position.set(0, -0.33, 0.37);

      const dustCap = new THREE.Mesh(this.sharedSpeakerDustCapGeo, this.chromeMat);
      dustCap.position.set(0, -0.33, 0.4);

      // 4 machined brass corner mounting screws on speaker front baffle
      for (const sx of [-0.33, 0.33]) {
        for (const sy of [-0.07, -0.59]) {
          const screw = new THREE.Mesh(this.sharedSpeakerScrewGeo, this.brassMat);
          screw.position.set(sx, sy, 0.396);
          headGroup.add(screw);
        }
      }

      const flapMat = new THREE.MeshStandardMaterial({
        color: baseColor.clone().lerp(new THREE.Color(0x1e2532), 0.55),
        emissive: baseColor,
        emissiveIntensity: 0.2,
        roughness: 0.28,
        metalness: 0.68,
      });
      this.disposableCourseMats.push(flapMat);

      const flapL = new THREE.Mesh(this.sharedSpeakerFlapGeo, flapMat);
      flapL.position.set(-0.4, -0.25, 0);
      const flapR = new THREE.Mesh(this.sharedSpeakerFlapGeo, flapMat);
      flapR.position.set(0.4, -0.25, 0);
      const pinL = new THREE.Mesh(this.sharedSpeakerPinGeo, this.brassMat);
      pinL.position.set(-0.41, -0.25, 0);
      const pinR = new THREE.Mesh(this.sharedSpeakerPinGeo, this.brassMat);
      pinR.position.set(0.41, -0.25, 0);
      flaps = [flapL, flapR];

      headGroup.add(cab, grille, outerBezel, ring, cone, dustCap, flapL, flapR, pinL, pinR);
    } else {
      const prismMat = new THREE.MeshPhysicalMaterial({
        color: 0xb6c5ff,
        emissive: baseColor,
        emissiveIntensity: 0.12,
        roughness: 0.06,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: this.isSoftwareGl ? 0.64 : 0.84,
        ior: 1.54,
      });
      this.disposableCourseMats.push(prismMat);

      const prism = new THREE.Mesh(this.sharedPrismGeo, prismMat);
      prism.position.set(0, -0.14, 0);
      prism.castShadow = !this.isSoftwareGl;

      const coreStrip = new THREE.Mesh(this.sharedPrismCoreGeo, glowMat);
      coreStrip.position.set(0, -0.14, 0);

      const clampL = new THREE.Mesh(this.sharedPrismClampGeo, this.brushedMetalMat);
      clampL.position.set(-0.48, -0.14, 0);
      const clampR = new THREE.Mesh(this.sharedPrismClampGeo, this.brushedMetalMat);
      clampR.position.set(0.48, -0.14, 0);

      headGroup.add(prism, coreStrip, clampL, clampR);

      this.padRuntimes.push({
        node,
        root,
        headGroup,
        glowMat: prismMat,
        baseColor,
        energy: 0,
        lastTriggeredLoop: -1,
      });
      this.courseGroup.add(root);
      return;
    }

    this.padRuntimes.push({
      node,
      root,
      headGroup,
      glowMat,
      baseColor,
      flaps,
      energy: 0,
      lastTriggeredLoop: -1,
    });
    this.courseGroup.add(root);
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('resize', this.handleResize);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.dragOffsetX = THREE.MathUtils.clamp(this.dragOffsetX - dx * 0.015, -3.5, 3.5);
    this.dragOffsetY = THREE.MathUtils.clamp(this.dragOffsetY + dy * 0.015, -2.5, 2.5);
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  public handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    // Widen vertical FOV slightly in portrait 9:16 mode so the full studio lane remains visible
    this.camera.fov = aspect < 0.8 ? 52 : 42;
    this.camera.updateProjectionMatrix();
    // Scale camera-attached cinema vignette quad to exactly span the viewport frustum
    const dist = 0.5;
    const vHeight = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * dist;
    this.vignetteMesh.scale.set(vHeight * aspect * 1.06, vHeight * 1.06, 1);
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
      if (this.bloomPass) {
        this.bloomPass.resolution.set(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)));
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        this.tick();
      });
    } else {
      this.isTimeoutFrame = false;
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.isTimeoutFrame = true;
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.isTimeoutFrame = true;
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.isTimeoutFrame = true;
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.001, (now - this.lastTickPerf) / 1000));
    this.lastTickPerf = now;

    const { isPlaying, time, audioLevel, course, onLoopOrEnd, onHudSync } =
      this.getPlaybackState();

    // Detect end of full mix
    if (isPlaying && course.totalDuration > 0 && time >= course.totalDuration - 0.02) {
      onLoopOrEnd();
    }

    // Detect seeks backward or loop wrap to re-arm hit flashes
    const prevTime = this.lastSampleTime;
    if (time + 0.2 < prevTime) {
      this.loopEpoch++;
    }
    this.lastSampleTime = time;

    const sample = sampleCourseAtTime(course, time);

    // Position & spin glass swirl marble
    this.marbleGroup.position.set(
      sample.position.x,
      sample.position.y,
      sample.position.z
    );
    const speedSpin = (sample.velocity.x * 0.45 + sample.velocity.y * 0.25) * dt;
    this.marbleCore.rotation.z -= speedSpin;
    this.marbleCore.rotation.x += Math.abs(sample.velocity.y) * 0.14 * dt;
    this.marbleCore.rotation.y += 0.6 * dt;

    // Trigger beat-synced instrument glows & recoil springs
    let activePulse = 0;
    let flashColorHex = 0x38bdf8;
    const decay = Math.exp(-6.2 * dt);

    for (let i = 0; i < this.padRuntimes.length; i++) {
      const p = this.padRuntimes[i];
      const deltaHit = time - p.node.hitTimeGlobal;
      // Skip math on pads far away in time unless still decaying
      if (Math.abs(deltaHit) > 2.5 && p.energy < 0.004) {
        continue;
      }
      const crossedHit =
        isPlaying &&
        prevTime <= p.node.hitTimeGlobal &&
        time >= p.node.hitTimeGlobal &&
        time - prevTime < 0.4;
      if (
        (crossedHit || (deltaHit >= -0.015 && deltaHit <= 0.16)) &&
        p.lastTriggeredLoop !== this.loopEpoch
      ) {
        p.energy = Math.max(p.energy, 0.78 + p.node.intensity * 0.35);
        p.lastTriggeredLoop = this.loopEpoch;
        this.spawnImpactRing(p.node);
        this.shakeEnergy = Math.min(1.0, Math.max(this.shakeEnergy, p.node.intensity * 0.65));
      } else {
        p.energy *= decay;
      }

      if (p.energy > activePulse) {
        activePulse = p.energy;
        flashColorHex = p.node.colorHex;
      }

    // Soft idle LED emission (restrained until genuine beat impact hits!)
      const e = p.energy;
      const baseScale = 0.88 + p.node.intensity * 0.24;
      if (p.node.kind === 'speaker-cube') {
        p.glowMat.emissiveIntensity = 0.18 + e * 1.45 + audioLevel * 0.22;
        const scalePop = baseScale * (1 + e * 0.14);
        p.headGroup.scale.set(scalePop, scalePop, scalePop);
        if (p.flaps) {
          p.flaps[0].rotation.z = e * 0.72;
          p.flaps[1].rotation.z = -e * 0.72;
        }
      } else if (p.node.kind === 'piano-tile') {
        p.glowMat.emissiveIntensity = 0.04 + e * 1.35;
        p.headGroup.position.y = -e * 0.05;
      } else {
        p.glowMat.emissiveIntensity = 0.045 + e * 1.65 + audioLevel * 0.1;
        p.headGroup.position.y = -e * 0.12;
        const s = baseScale * (1 + e * 0.08);
        p.headGroup.scale.set(s, baseScale * (1 - e * 0.06), s);
      }
    }

    // Update expanding shockwave impact rings
    for (let i = 0; i < this.impactRings.length; i++) {
      const ring = this.impactRings[i];
      if (!ring.active) continue;
      ring.age += dt;
      if (ring.age >= ring.maxAge) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }
      const prog = ring.age / ring.maxAge;
      const s = 0.75 + prog * 1.65;
      ring.mesh.scale.set(s, s, s);
      ring.mat.opacity = (1 - prog) * (1 - prog) * 0.62;
    }

    // Pulse inner crystal focal gem & dynamic PointLight strictly on real impacts / audio energy
    this.crystalUniforms.uPulse.value = activePulse;
    this.marbleCoreGemMat.emissive.setHex(flashColorHex);
    this.marbleCoreGemMat.emissiveIntensity =
      0.08 + activePulse * 0.95 + audioLevel * 0.25;
    this.hitPointLight.position.set(
      sample.position.x,
      sample.position.y + 0.3,
      sample.position.z + 1.4
    );
    this.hitPointLight.color.setHex(flashColorHex);
    this.hitPointLight.intensity =
      activePulse * 2.0 + audioLevel * 0.6;

    // Update Key Light & Hero Studio Spotlight Pool so focus & shadow depth follow the marble
    this.wallSpotUniform.value.set(sample.position.x, sample.position.y, sample.position.z);
    this.keyLight.position.set(
      sample.position.x - 6.5,
      sample.position.y + 9.5,
      14
    );
    this.keyLight.target.position.set(sample.position.x, sample.position.y - 1.0, 0);
    this.keyLight.target.updateMatrixWorld();

    this.heroSpot.position.set(
      sample.position.x + 0.6,
      sample.position.y + 5.4,
      10.8
    );
    this.heroSpot.target.position.set(sample.position.x, sample.position.y - 0.6, 0.5);
    this.heroSpot.target.updateMatrixWorld();

    if (this.softboxWarm && this.softboxCool) {
      this.softboxWarm.position.set(sample.position.x - 5.5, sample.position.y + 5.5, 9.5);
      this.softboxWarm.lookAt(sample.position.x, sample.position.y, 0.8);
      this.softboxCool.position.set(sample.position.x + 8.0, sample.position.y + 2.5, 8.5);
      this.softboxCool.lookAt(sample.position.x, sample.position.y, 0.8);
    }

    // Wall-projected optical glass shadow + focused refracted caustic crescent following the marble
    const wallOffsetZ = Math.max(0.2, sample.position.z - 0.02);
    this.causticMesh.position.set(
      sample.position.x + 0.55 + wallOffsetZ * 0.14,
      sample.position.y - 0.55 - wallOffsetZ * 0.18,
      0.025
    );
    const cScale = 0.92 + wallOffsetZ * 0.16 + activePulse * 0.14;
    this.causticMesh.scale.set(cScale, cScale, 1);
    this.causticMat.opacity = this.envCausticBase + activePulse * 0.24;

    // Ground the marble sphere onto the rails below with a tight contact AO shadow
    this.marbleContactMesh.position.set(
      sample.position.x + 0.04,
      sample.position.y - 0.365,
      sample.position.z
    );
    const mScale = 0.82 + Math.max(0, activePulse) * 0.18;
    this.marbleContactMesh.scale.set(mScale, mScale, 1);

    // Gently decay user drag offset & subtle impact shake
    if (!this.isDragging) {
      const dragReturn = 1 - Math.exp(-2.2 * dt);
      this.dragOffsetX = THREE.MathUtils.lerp(this.dragOffsetX, 0, dragReturn);
      this.dragOffsetY = THREE.MathUtils.lerp(this.dragOffsetY, 0, dragReturn);
    }
    this.shakeEnergy *= Math.exp(-10.5 * dt);

    // Smoothly damped cinema-slider camera tracking + micro handheld breathing + impact recoil
    const camFollow = 1 - Math.exp(-4.5 * dt);
    const timeSec = now * 0.001;
    const breathX = Math.sin(timeSec * 0.72) * 0.045;
    const breathY = Math.cos(timeSec * 0.56) * 0.032;
    const shakeAmp = this.shakeEnergy * 0.095;
    const shakeX = Math.sin(timeSec * 47.0) * shakeAmp;
    const shakeY = Math.cos(timeSec * 53.0) * shakeAmp;

    const introBias = sample.position.x < 0 ? 1.5 : -1.5;
    const targetLookX =
      time < 1.2 ? sample.position.x + introBias : sample.position.x * 0.78;
    const targetLookY =
      time < 1.2 ? sample.position.y + 0.1 : sample.position.y - 0.65;
    const targetCamX = targetLookX + 1.35 + this.dragOffsetX + breathX + shakeX;
    const targetCamY = targetLookY + 1.1 + this.dragOffsetY + breathY + shakeY;
    const targetCamZ = 12.65 - activePulse * 0.45 - audioLevel * 0.45;

    this.camLook.x = THREE.MathUtils.lerp(this.camLook.x, targetLookX, camFollow);
    this.camLook.y = THREE.MathUtils.lerp(this.camLook.y, targetLookY, camFollow);
    this.camPos.x = THREE.MathUtils.lerp(this.camPos.x, targetCamX, camFollow);
    this.camPos.y = THREE.MathUtils.lerp(this.camPos.y, targetCamY, camFollow);
    this.camPos.z = THREE.MathUtils.lerp(this.camPos.z, targetCamZ, camFollow);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Update GPU-driven floating studio dust motes
    this.dustSystem.update(timeSec, sample.position.x, sample.position.y, Math.max(activePulse, audioLevel));

    // Update CRT computer screen texture at ~12Hz
    if (now - this.lastCrtPushAt > 85) {
      this.lastCrtPushAt = now;
      const seg = course.segments[sample.trackIndex];
      this.crtController.update(
        seg ? seg.title : 'MARBLE MIX',
        sample.trackIndex + 1,
        Math.max(1, course.segments.length),
        Math.max(activePulse, audioLevel)
      );
    }

    // Throttle React HUD updates to <= 10Hz
    if (now - this.lastHudPushAt > 100) {
      this.lastHudPushAt = now;
      const seg = course.segments[sample.trackIndex];
      onHudSync({
        currentTime: time,
        totalDuration: course.totalDuration,
        trackIndex: sample.trackIndex,
        trackTitle: seg ? seg.title : '',
      });
    }

    if (this.composer) {
      if (this.bloomPass) {
        this.bloomPass.strength = this.envBloomBase + activePulse * 0.02 + audioLevel * 0.01;
      }
      if (this.opticsPass) {
        this.opticsPass.uniforms.uTime.value = timeSec;
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.scheduleNextTick();
  }

  private spawnImpactRing(node: CoursePadNode): void {
    let slot = this.impactRings[0];
    for (let i = 0; i < this.impactRings.length; i++) {
      if (!this.impactRings[i].active) {
        slot = this.impactRings[i];
        break;
      }
      if (this.impactRings[i].age > slot.age) {
        slot = this.impactRings[i];
      }
    }
    if (!slot) return;
    _vecB.set(node.normal.x, node.normal.y, node.normal.z).normalize();
    _quat.setFromUnitVectors(_zAxis, _vecB);
    slot.mesh.quaternion.copy(_quat);
    slot.mesh.position.set(
      node.position.x + _vecB.x * 0.08,
      node.position.y + _vecB.y * 0.08,
      node.position.z + _vecB.z * 0.08
    );
    slot.mesh.scale.set(0.75, 0.75, 0.75);
    slot.mat.color.setHex(node.colorHex);
    slot.mat.opacity = 0.85;
    slot.age = 0;
    slot.active = true;
    slot.mesh.visible = true;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.isTimeoutFrame) {
      clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('resize', this.handleResize);

    this.clearCourseMeshes();
    for (const geo of this.disposableCrystalAssets.geos) geo.dispose();
    for (const mat of this.disposableCrystalAssets.mats) mat.dispose();
    this.sharedRodGeo.dispose();
    this.sharedFlangeGeo.dispose();
    this.sharedCollarGeo.dispose();
    this.sharedBoltGeo.dispose();
    this.sharedContactAoGeo.dispose();
    this.sharedRailCapGeo.dispose();
    this.sharedRubberPadGeo.dispose();
    this.sharedRubberRimGeo.dispose();
    this.sharedRubberGrooveGeo.dispose();
    this.sharedRubberCapGeo.dispose();
    this.sharedGemGeo.dispose();
    this.sharedGemInnerGeo.dispose();
    this.sharedGemCradleGeo.dispose();
    this.sharedSpeakerBoxGeo.dispose();
    this.sharedSpeakerGrilleGeo.dispose();
    this.sharedSpeakerRingGeo.dispose();
    this.sharedSpeakerOuterRingGeo.dispose();
    this.sharedSpeakerConeGeo.dispose();
    this.sharedSpeakerDustCapGeo.dispose();
    this.sharedSpeakerFlapGeo.dispose();
    this.sharedSpeakerPinGeo.dispose();
    this.sharedSpeakerScrewGeo.dispose();
    this.sharedPrismGeo.dispose();
    this.sharedPrismCoreGeo.dispose();
    this.sharedPrismClampGeo.dispose();
    this.sharedRungGeo.dispose();
    this.sharedPinGeo.dispose();
    this.crtController.texture.dispose();
    this.blueprintTex.dispose();
    this.floppyTex.dispose();
    this.wallTex.map.dispose();
    this.wallTex.bumpMap.dispose();
    this.wallTex.normalMap.dispose();
    this.wallTex.roughnessMap.dispose();
    for (const [envId, tex] of Object.entries(this.envTextures)) {
      if (envId === 'atelier' || !tex) continue;
      tex.map.dispose();
      tex.bumpMap.dispose();
      tex.normalMap.dispose();
      tex.roughnessMap.dispose();
    }
    this.walnutTex.map.dispose();
    this.walnutTex.bumpMap.dispose();
    this.walnutTex.normalMap.dispose();
    this.walnutTex.roughnessMap.dispose();
    this.metalTex.bumpMap.dispose();
    this.metalTex.normalMap.dispose();
    this.metalTex.roughnessMap.dispose();
    this.rubberTex.map?.dispose();
    this.rubberTex.bumpMap.dispose();
    this.rubberTex.normalMap.dispose();
    this.rubberTex.roughnessMap.dispose();
    this.acousticTex.map.dispose();
    this.acousticTex.bumpMap.dispose();
    this.acousticTex.normalMap.dispose();
    this.acousticTex.roughnessMap.dispose();
    this.corkTex.dispose();
    this.foliageBumpTex.dispose();
    this.contactAoTex.dispose();
    this.boxDropShadowTex.dispose();
    this.trackShadowTex.dispose();
    this.causticTex.dispose();
    this.crtBackdropTex.dispose();
    this.terrariumBackdropTex.dispose();
    this.warmWashTex.dispose();
    this.coolWashTex.dispose();
    this.glassReflectTex.dispose();
    this.vignetteTex.dispose();
    this.chromeMat.dispose();
    this.brushedMetalMat.dispose();
    this.brassMat.dispose();
    this.darkPadMat.dispose();
    this.padHousingMat.dispose();
    this.wallMat.dispose();
    this.walnutMat.dispose();
    this.acousticMeshMat.dispose();
    this.corkMat.dispose();
    this.contactAoMat.dispose();
    this.boxDropShadowMat.dispose();
    this.trackShadowMat.dispose();
    this.warmWashMat.dispose();
    this.coolWashMat.dispose();
    this.glassPaneMat.dispose();
    this.spotLensMat.dispose();
    this.beamMat.dispose();
    this.dustSystem.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
