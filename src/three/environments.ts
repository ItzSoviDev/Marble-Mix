import type { StageEnvironmentId } from '../types/music';

export interface StageEnvironmentMeta {
  id: StageEnvironmentId;
  label: string;
  swatch: string;
  hint: string;
}

export interface StageEnvironmentPreset {
  id: StageEnvironmentId;
  label: string;
  swatch: string;
  hint: string;
  wallColor: number;
  wallUseCourseTint: boolean;
  wallRoughness: number;
  wallMetalness: number;
  wallNormalScale: number;
  walnutTint: number;
  walnutRoughness: number;
  walnutClearcoat: number;
  brushedMetalColor: number;
  brushedMetalRoughness: number;
  brassColor: number;
  darkPadColor: number;
  bgColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  spotColor: number;
  spotIntensity: number;
  rimColor: number;
  rimIntensity: number;
  softboxWarmColor: number;
  softboxWarmIntensity: number;
  softboxCoolColor: number;
  softboxCoolIntensity: number;
  beamColor: number;
  beamOpacity: number;
  spotLensColor: number;
  spotLensEmissive: number;
  washWarmOpacity: number;
  causticOpacity: number;
  bloomBase: number;
  vignetteOpacity: number;
}

export const STAGE_ENVIRONMENT_PRESETS: Record<StageEnvironmentId, StageEnvironmentPreset> = {
  atelier: {
    id: 'atelier',
    label: 'Estudio',
    swatch: '#3a4554',
    hint: 'Estudio arquitectónico de microcemento pizarra y nogal aceitado',
    wallColor: 0x768292,
    wallUseCourseTint: true,
    wallRoughness: 0.92,
    wallMetalness: 0.03,
    wallNormalScale: 0.24,
    walnutTint: 0xc2ab94,
    walnutRoughness: 0.66,
    walnutClearcoat: 0.18,
    brushedMetalColor: 0x5c687a,
    brushedMetalRoughness: 0.3,
    brassColor: 0xb48644,
    darkPadColor: 0x12161e,
    bgColor: 0x0f141c,
    fogDensity: 0.013,
    hemiSky: 0x546885,
    hemiGround: 0x090c11,
    hemiIntensity: 0.14,
    keyColor: 0xffe4c4,
    keyIntensity: 0.92,
    spotColor: 0xffe8c6,
    spotIntensity: 14,
    rimColor: 0x789ec9,
    rimIntensity: 0.45,
    softboxWarmColor: 0xffdfb8,
    softboxWarmIntensity: 1.15,
    softboxCoolColor: 0x8fb8e2,
    softboxCoolIntensity: 0.85,
    beamColor: 0xffd6a0,
    beamOpacity: 0.045,
    spotLensColor: 0xf2dec0,
    spotLensEmissive: 0xa87638,
    washWarmOpacity: 0.10,
    causticOpacity: 0.42,
    bloomBase: 0.025,
    vignetteOpacity: 0.96,
  },
  marble: {
    id: 'marble',
    label: 'Mármol',
    swatch: '#9c9284',
    hint: 'Galería italiana de mármol Calacatta en penumbra y latón champán',
    wallColor: 0x7c756b,
    wallUseCourseTint: false,
    wallRoughness: 0.42,
    wallMetalness: 0.04,
    wallNormalScale: 0.20,
    walnutTint: 0x9b8268,
    walnutRoughness: 0.56,
    walnutClearcoat: 0.24,
    brushedMetalColor: 0x7f7870,
    brushedMetalRoughness: 0.28,
    brassColor: 0xb69254,
    darkPadColor: 0x10131a,
    bgColor: 0x3b3630,
    fogDensity: 0.011,
    hemiSky: 0xbdb5a8,
    hemiGround: 0x26221e,
    hemiIntensity: 0.16,
    keyColor: 0xffe9ca,
    keyIntensity: 0.86,
    spotColor: 0xffebc9,
    spotIntensity: 12,
    rimColor: 0x8fadcf,
    rimIntensity: 0.42,
    softboxWarmColor: 0xffe6bf,
    softboxWarmIntensity: 1.05,
    softboxCoolColor: 0x9fbcd8,
    softboxCoolIntensity: 0.75,
    beamColor: 0xffe6b8,
    beamOpacity: 0.035,
    spotLensColor: 0xf0e0c4,
    spotLensEmissive: 0xa87d44,
    washWarmOpacity: 0.08,
    causticOpacity: 0.38,
    bloomBase: 0.02,
    vignetteOpacity: 0.94,
  },
  obsidian: {
    id: 'obsidian',
    label: 'Obsidiana',
    swatch: '#121924',
    hint: 'Bóveda de basalto volcánico oscuro con iluminación focal tenue',
    wallColor: 0x79889b,
    wallUseCourseTint: false,
    wallRoughness: 0.56,
    wallMetalness: 0.16,
    wallNormalScale: 0.26,
    walnutTint: 0x624c3c,
    walnutRoughness: 0.58,
    walnutClearcoat: 0.24,
    brushedMetalColor: 0x3e4b5e,
    brushedMetalRoughness: 0.28,
    brassColor: 0xac8040,
    darkPadColor: 0x090c12,
    bgColor: 0x06080d,
    fogDensity: 0.015,
    hemiSky: 0x3b587d,
    hemiGround: 0x04070c,
    hemiIntensity: 0.12,
    keyColor: 0xc2d8f0,
    keyIntensity: 0.90,
    spotColor: 0x72b6de,
    spotIntensity: 15,
    rimColor: 0xcfa06e,
    rimIntensity: 0.52,
    softboxWarmColor: 0xdba066,
    softboxWarmIntensity: 1.05,
    softboxCoolColor: 0x4f9dc9,
    softboxCoolIntensity: 1.15,
    beamColor: 0x65aed6,
    beamOpacity: 0.055,
    spotLensColor: 0xb6d6eb,
    spotLensEmissive: 0x2679a8,
    washWarmOpacity: 0.09,
    causticOpacity: 0.48,
    bloomBase: 0.035,
    vignetteOpacity: 0.98,
  },
  terracotta: {
    id: 'terracotta',
    label: 'Terracota',
    swatch: '#7c4c38',
    hint: 'Loft mediterráneo de estuco terracota profundo y luz cálida tenue',
    wallColor: 0x917462,
    wallUseCourseTint: false,
    wallRoughness: 0.94,
    wallMetalness: 0.02,
    wallNormalScale: 0.25,
    walnutTint: 0x9b7454,
    walnutRoughness: 0.68,
    walnutClearcoat: 0.14,
    brushedMetalColor: 0x665242,
    brushedMetalRoughness: 0.32,
    brassColor: 0xb47b3c,
    darkPadColor: 0x130f0e,
    bgColor: 0x20130d,
    fogDensity: 0.013,
    hemiSky: 0xc79e80,
    hemiGround: 0x170c08,
    hemiIntensity: 0.14,
    keyColor: 0xffcca0,
    keyIntensity: 0.92,
    spotColor: 0xffd6aa,
    spotIntensity: 14,
    rimColor: 0xc9906e,
    rimIntensity: 0.42,
    softboxWarmColor: 0xf2b47c,
    softboxWarmIntensity: 1.15,
    softboxCoolColor: 0xc7ae94,
    softboxCoolIntensity: 0.70,
    beamColor: 0xf0b575,
    beamOpacity: 0.045,
    spotLensColor: 0xf2d9b8,
    spotLensEmissive: 0xa87032,
    washWarmOpacity: 0.10,
    causticOpacity: 0.42,
    bloomBase: 0.025,
    vignetteOpacity: 0.95,
  },
};

export const STAGE_ENVIRONMENT_OPTIONS: StageEnvironmentMeta[] = [
  STAGE_ENVIRONMENT_PRESETS.atelier,
  STAGE_ENVIRONMENT_PRESETS.marble,
  STAGE_ENVIRONMENT_PRESETS.obsidian,
  STAGE_ENVIRONMENT_PRESETS.terracotta,
];
