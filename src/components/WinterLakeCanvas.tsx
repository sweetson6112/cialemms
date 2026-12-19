import { memo, useEffect, useRef, useState } from 'react';

type TimeMode = 'auto' | 'dawn' | 'day' | 'dusk' | 'night';

const TIME_MODES: Array<{ id: TimeMode; label: string; hour: number | null }> = [
  { id: 'auto', label: 'Auto', hour: null },
  { id: 'dawn', label: 'Dawn', hour: 6.15 },
  { id: 'day', label: 'Day', hour: 12.5 },
  { id: 'dusk', label: 'Dusk', hour: 18.0 },
  { id: 'night', label: 'Night', hour: 22.5 },
];

type RGB = [number, number, number];

interface TimePalette {
  hour: number;
  sky: [RGB, RGB, RGB, RGB, RGB, RGB]; // stops: 0, 0.28, 0.56, 0.78, 0.92, 1.0
  horizonGlow: RGB;
  horizonGlowAlpha: number;
  horizonGlowOuter: RGB;
  horizonGlowOuterAlpha: number;
  horizonGlowX: number;
  starAlpha: number;
  moonAlpha: number;
  moonHaloAlpha: number;
  sunAlpha: number;
  sunColor: RGB;
  sunHaloColor: RGB;
  sunX: number;
  sunY: number; // fraction of height
  cloudColor: RGB;
  cloudAlpha: number;
  lake: [RGB, RGB, RGB, RGB, RGB]; // stops: 0, 0.14, 0.36, 0.70, 1.0
  shimmerPrimary: RGB;
  shimmerPrimaryAlpha: number;
  shimmerSecondary: RGB;
  shimmerSecondaryAlpha: number;
  mtnFar: [RGB, RGB];
  mtnMid: [RGB, RGB];
  mtnNear: [RGB, RGB];
  mtnFarReflect: RGB;
  mtnMidReflect: RGB;
  mtnNearReflect: RGB;
  ridgeFar: RGB;
  ridgeFarAlpha: number;
  ridgeMid: RGB;
  ridgeMidAlpha: number;
  ridgeNear: RGB;
  ridgeNearAlpha: number;
  pineFront: RGB;
  pineBack: RGB;
  mistTop: RGB;
  mistMid: RGB;
  mistMidAlpha: number;
  nightFactor: number; // 0 = bright midday, 1 = deep night
  snowTint: RGB;
  crackColor: RGB;
}

const hexToRgb = (hex: string): RGB => {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const lerpNum = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpRgb = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(lerpNum(a[0], b[0], t)),
  Math.round(lerpNum(a[1], b[1], t)),
  Math.round(lerpNum(a[2], b[2], t)),
];
const rgba = (c: RGB, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a.toFixed(3)})`;
const rgbStr = (c: RGB) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

const TIME_KEYFRAMES: TimePalette[] = [
  // Deep Midnight
  {
    hour: 0.0,
    sky: [hexToRgb('#040917'), hexToRgb('#09142F'), hexToRgb('#122248'), hexToRgb('#1B3057'), hexToRgb('#243C66'), hexToRgb('#2F4A75')],
    horizonGlow: hexToRgb('#5F82BD'),
    horizonGlowAlpha: 0.24,
    horizonGlowOuter: hexToRgb('#243F73'),
    horizonGlowOuterAlpha: 0.14,
    horizonGlowX: 0.56,
    starAlpha: 1.0,
    moonAlpha: 1.0,
    moonHaloAlpha: 0.42,
    sunAlpha: 0,
    sunColor: hexToRgb('#FFF4D4'),
    sunHaloColor: hexToRgb('#8FB4EB'),
    sunX: 0.2,
    sunY: 0.62,
    cloudColor: hexToRgb('#7C96C4'),
    cloudAlpha: 0.06,
    lake: [hexToRgb('#2E4670'), hexToRgb('#22375E'), hexToRgb('#192C4E'), hexToRgb('#10203B'), hexToRgb('#081326')],
    shimmerPrimary: hexToRgb('#C8DCFA'),
    shimmerPrimaryAlpha: 0.22,
    shimmerSecondary: hexToRgb('#7BA2D9'),
    shimmerSecondaryAlpha: 0.1,
    mtnFar: [hexToRgb('#1D2E54'), hexToRgb('#132140')],
    mtnMid: [hexToRgb('#13213F'), hexToRgb('#0C1830')],
    mtnNear: [hexToRgb('#0B162C'), hexToRgb('#071022')],
    mtnFarReflect: hexToRgb('#142342'),
    mtnMidReflect: hexToRgb('#0E1B33'),
    mtnNearReflect: hexToRgb('#081224'),
    ridgeFar: hexToRgb('#8AAFE0'),
    ridgeFarAlpha: 0.34,
    ridgeMid: hexToRgb('#7AA0D4'),
    ridgeMidAlpha: 0.3,
    ridgeNear: hexToRgb('#678DC2'),
    ridgeNearAlpha: 0.24,
    pineFront: hexToRgb('#060F20'),
    pineBack: hexToRgb('#0E1C36'),
    mistTop: hexToRgb('#4C6C9E'),
    mistMid: hexToRgb('#6082B3'),
    mistMidAlpha: 0.15,
    nightFactor: 1.0,
    snowTint: hexToRgb('#DCE8FA'),
    crackColor: hexToRgb('#9DC0EE'),
  },
  // Pre-Dawn
  {
    hour: 4.5,
    sky: [hexToRgb('#060D21'), hexToRgb('#0F1E42'), hexToRgb('#1F2F5E'), hexToRgb('#354070'), hexToRgb('#4B5280'), hexToRgb('#686A91')],
    horizonGlow: hexToRgb('#9286B5'),
    horizonGlowAlpha: 0.28,
    horizonGlowOuter: hexToRgb('#4D5B8C'),
    horizonGlowOuterAlpha: 0.16,
    horizonGlowX: 0.36,
    starAlpha: 0.85,
    moonAlpha: 0.9,
    moonHaloAlpha: 0.34,
    sunAlpha: 0,
    sunColor: hexToRgb('#FFD9B3'),
    sunHaloColor: hexToRgb('#B88CA8'),
    sunX: 0.22,
    sunY: 0.59,
    cloudColor: hexToRgb('#A99EC7'),
    cloudAlpha: 0.09,
    lake: [hexToRgb('#646894'), hexToRgb('#3E4975'), hexToRgb('#24355C'), hexToRgb('#142442'), hexToRgb('#0B172E')],
    shimmerPrimary: hexToRgb('#D5C6E8'),
    shimmerPrimaryAlpha: 0.22,
    shimmerSecondary: hexToRgb('#8E9ED1'),
    shimmerSecondaryAlpha: 0.11,
    mtnFar: [hexToRgb('#2A3661'), hexToRgb('#1A2648')],
    mtnMid: [hexToRgb('#1B274A'), hexToRgb('#111D38')],
    mtnNear: [hexToRgb('#101B33'), hexToRgb('#091326')],
    mtnFarReflect: hexToRgb('#1D294D'),
    mtnMidReflect: hexToRgb('#131F3D'),
    mtnNearReflect: hexToRgb('#0B152A'),
    ridgeFar: hexToRgb('#C8B4DC'),
    ridgeFarAlpha: 0.36,
    ridgeMid: hexToRgb('#A89EC9'),
    ridgeMidAlpha: 0.32,
    ridgeNear: hexToRgb('#8196C4'),
    ridgeNearAlpha: 0.26,
    pineFront: hexToRgb('#081224'),
    pineBack: hexToRgb('#121F3B'),
    mistTop: hexToRgb('#7B7BA6'),
    mistMid: hexToRgb('#8C8AB0'),
    mistMidAlpha: 0.18,
    nightFactor: 0.85,
    snowTint: hexToRgb('#E6EAFA'),
    crackColor: hexToRgb('#B2C8EE'),
  },
  // Dawn / Sunrise
  {
    hour: 6.15,
    sky: [hexToRgb('#172B57'), hexToRgb('#364D82'), hexToRgb('#766B9C'), hexToRgb('#C48791'), hexToRgb('#EBAA8E'), hexToRgb('#FCE0B3')],
    horizonGlow: hexToRgb('#FFE1AD'),
    horizonGlowAlpha: 0.62,
    horizonGlowOuter: hexToRgb('#F0A68B'),
    horizonGlowOuterAlpha: 0.28,
    horizonGlowX: 0.28,
    starAlpha: 0.18,
    moonAlpha: 0.38,
    moonHaloAlpha: 0.16,
    sunAlpha: 0.72,
    sunColor: hexToRgb('#FFF2CC'),
    sunHaloColor: hexToRgb('#FFBC91'),
    sunX: 0.26,
    sunY: 0.45,
    cloudColor: hexToRgb('#FFD7C2'),
    cloudAlpha: 0.2,
    lake: [hexToRgb('#F0C3A1'), hexToRgb('#B08B9E'), hexToRgb('#596B94'), hexToRgb('#2A446B'), hexToRgb('#162B4A')],
    shimmerPrimary: hexToRgb('#FFE4BA'),
    shimmerPrimaryAlpha: 0.36,
    shimmerSecondary: hexToRgb('#C4D3ED'),
    shimmerSecondaryAlpha: 0.16,
    mtnFar: [hexToRgb('#6E6E9E'), hexToRgb('#464B7A')],
    mtnMid: [hexToRgb('#475580'), hexToRgb('#2C3B61')],
    mtnNear: [hexToRgb('#2A3C61'), hexToRgb('#172745')],
    mtnFarReflect: hexToRgb('#3B4270'),
    mtnMidReflect: hexToRgb('#27375E'),
    mtnNearReflect: hexToRgb('#192B4A'),
    ridgeFar: hexToRgb('#FFD8B8'),
    ridgeFarAlpha: 0.56,
    ridgeMid: hexToRgb('#F7C8BE'),
    ridgeMidAlpha: 0.5,
    ridgeNear: hexToRgb('#C4D6EE'),
    ridgeNearAlpha: 0.4,
    pineFront: hexToRgb('#12223D'),
    pineBack: hexToRgb('#223459'),
    mistTop: hexToRgb('#F7CBB2'),
    mistMid: hexToRgb('#F5CFD0'),
    mistMidAlpha: 0.24,
    nightFactor: 0.38,
    snowTint: hexToRgb('#FFF5F0'),
    crackColor: hexToRgb('#E4EBF8'),
  },
  // Crisp Winter Morning
  {
    hour: 8.2,
    sky: [hexToRgb('#205999'), hexToRgb('#4784BF'), hexToRgb('#7DB0DB'), hexToRgb('#B3D2EC'), hexToRgb('#D9E8F5'), hexToRgb('#F5EFE6')],
    horizonGlow: hexToRgb('#FFF6E5'),
    horizonGlowAlpha: 0.45,
    horizonGlowOuter: hexToRgb('#CBE0F5'),
    horizonGlowOuterAlpha: 0.22,
    horizonGlowX: 0.26,
    starAlpha: 0,
    moonAlpha: 0.08,
    moonHaloAlpha: 0.0,
    sunAlpha: 0.94,
    sunColor: hexToRgb('#FFFBE6'),
    sunHaloColor: hexToRgb('#FFE6B5'),
    sunX: 0.24,
    sunY: 0.29,
    cloudColor: hexToRgb('#FFFFFF'),
    cloudAlpha: 0.28,
    lake: [hexToRgb('#E2ECF5'), hexToRgb('#A4C4E2'), hexToRgb('#5986B5'), hexToRgb('#2F5B8A'), hexToRgb('#183A61')],
    shimmerPrimary: hexToRgb('#FFFFFF'),
    shimmerPrimaryAlpha: 0.38,
    shimmerSecondary: hexToRgb('#C7E2FA'),
    shimmerSecondaryAlpha: 0.2,
    mtnFar: [hexToRgb('#7E9EC2'), hexToRgb('#587AA3')],
    mtnMid: [hexToRgb('#577BA3'), hexToRgb('#3B5D85')],
    mtnNear: [hexToRgb('#365880'), hexToRgb('#223E61')],
    mtnFarReflect: hexToRgb('#4C6E96'),
    mtnMidReflect: hexToRgb('#33547A'),
    mtnNearReflect: hexToRgb('#1F3B5E'),
    ridgeFar: hexToRgb('#FFFFFF'),
    ridgeFarAlpha: 0.68,
    ridgeMid: hexToRgb('#F2F7FC'),
    ridgeMidAlpha: 0.62,
    ridgeNear: hexToRgb('#DBE9F8'),
    ridgeNearAlpha: 0.54,
    pineFront: hexToRgb('#16314F'),
    pineBack: hexToRgb('#27476B'),
    mistTop: hexToRgb('#E8F1FA'),
    mistMid: hexToRgb('#EDF4FC'),
    mistMidAlpha: 0.26,
    nightFactor: 0.06,
    snowTint: hexToRgb('#FFFFFF'),
    crackColor: hexToRgb('#EEF7FF'),
  },
  // Bright Alpine Daytime
  {
    hour: 12.5,
    sky: [hexToRgb('#16549B'), hexToRgb('#3879BF'), hexToRgb('#6FA6D9'), hexToRgb('#A3C9EB'), hexToRgb('#CCE2F5'), hexToRgb('#E8F2FA')],
    horizonGlow: hexToRgb('#F7FCFF'),
    horizonGlowAlpha: 0.38,
    horizonGlowOuter: hexToRgb('#B8DAF7'),
    horizonGlowOuterAlpha: 0.2,
    horizonGlowX: 0.52,
    starAlpha: 0,
    moonAlpha: 0,
    moonHaloAlpha: 0,
    sunAlpha: 1.0,
    sunColor: hexToRgb('#FFFDF2'),
    sunHaloColor: hexToRgb('#E3F2FF'),
    sunX: 0.28,
    sunY: 0.17,
    cloudColor: hexToRgb('#FFFFFF'),
    cloudAlpha: 0.32,
    lake: [hexToRgb('#DAEAF7'), hexToRgb('#9BBFE0'), hexToRgb('#5284B5'), hexToRgb('#29588A'), hexToRgb('#15375C')],
    shimmerPrimary: hexToRgb('#FFFFFF'),
    shimmerPrimaryAlpha: 0.4,
    shimmerSecondary: hexToRgb('#BEE0FC'),
    shimmerSecondaryAlpha: 0.22,
    mtnFar: [hexToRgb('#7EA2C9'), hexToRgb('#557BA6')],
    mtnMid: [hexToRgb('#527BA6'), hexToRgb('#355B87')],
    mtnNear: [hexToRgb('#315680'), hexToRgb('#1D3B61')],
    mtnFarReflect: hexToRgb('#466C96'),
    mtnMidReflect: hexToRgb('#2E527A'),
    mtnNearReflect: hexToRgb('#1B385C'),
    ridgeFar: hexToRgb('#FFFFFF'),
    ridgeFarAlpha: 0.78,
    ridgeMid: hexToRgb('#F2F8FF'),
    ridgeMidAlpha: 0.7,
    ridgeNear: hexToRgb('#DDECFB'),
    ridgeNearAlpha: 0.58,
    pineFront: hexToRgb('#13304F'),
    pineBack: hexToRgb('#24476B'),
    mistTop: hexToRgb('#E5F2FC'),
    mistMid: hexToRgb('#EDF6FD'),
    mistMidAlpha: 0.26,
    nightFactor: 0.0,
    snowTint: hexToRgb('#FFFFFF'),
    crackColor: hexToRgb('#F2F9FF'),
  },
  // Crisp Afternoon
  {
    hour: 15.8,
    sky: [hexToRgb('#1F5899'), hexToRgb('#447FB8'), hexToRgb('#7AA8D4'), hexToRgb('#B0C8E0'), hexToRgb('#D9DCE6'), hexToRgb('#F5E6D3')],
    horizonGlow: hexToRgb('#FFF0D4'),
    horizonGlowAlpha: 0.42,
    horizonGlowOuter: hexToRgb('#D9CBE0'),
    horizonGlowOuterAlpha: 0.2,
    horizonGlowX: 0.68,
    starAlpha: 0,
    moonAlpha: 0.08,
    moonHaloAlpha: 0.02,
    sunAlpha: 0.92,
    sunColor: hexToRgb('#FFF8DC'),
    sunHaloColor: hexToRgb('#FFE1B0'),
    sunX: 0.74,
    sunY: 0.28,
    cloudColor: hexToRgb('#FFF8F0'),
    cloudAlpha: 0.26,
    lake: [hexToRgb('#E3DDD8'), hexToRgb('#A0B5CE'), hexToRgb('#547BA6'), hexToRgb('#2A527D'), hexToRgb('#153354')],
    shimmerPrimary: hexToRgb('#FFF2D9'),
    shimmerPrimaryAlpha: 0.34,
    shimmerSecondary: hexToRgb('#C5DDF5'),
    shimmerSecondaryAlpha: 0.18,
    mtnFar: [hexToRgb('#768EB5'), hexToRgb('#506B94')],
    mtnMid: [hexToRgb('#4D6991'), hexToRgb('#314B73')],
    mtnNear: [hexToRgb('#2E4970'), hexToRgb('#1B3252')],
    mtnFarReflect: hexToRgb('#415C85'),
    mtnMidReflect: hexToRgb('#294369'),
    mtnNearReflect: hexToRgb('#182F4F'),
    ridgeFar: hexToRgb('#FFF7EB'),
    ridgeFarAlpha: 0.65,
    ridgeMid: hexToRgb('#F5ECE6'),
    ridgeMidAlpha: 0.58,
    ridgeNear: hexToRgb('#D6E3F2'),
    ridgeNearAlpha: 0.48,
    pineFront: hexToRgb('#132A47'),
    pineBack: hexToRgb('#223E61'),
    mistTop: hexToRgb('#EDE3DB'),
    mistMid: hexToRgb('#EDE6E6'),
    mistMidAlpha: 0.24,
    nightFactor: 0.1,
    snowTint: hexToRgb('#FFFCF7'),
    crackColor: hexToRgb('#EBF4FF'),
  },
  // Signature Golden Twilight / Dusk
  {
    hour: 18.0,
    sky: [hexToRgb('#09132A'), hexToRgb('#16294F'), hexToRgb('#394375'), hexToRgb('#87637E'), hexToRgb('#D38B78'), hexToRgb('#F4BE8C')],
    horizonGlow: hexToRgb('#FFD29B'),
    horizonGlowAlpha: 0.56,
    horizonGlowOuter: hexToRgb('#E89280'),
    horizonGlowOuterAlpha: 0.24,
    horizonGlowX: 0.56,
    starAlpha: 0.72,
    moonAlpha: 0.94,
    moonHaloAlpha: 0.36,
    sunAlpha: 0.34,
    sunColor: hexToRgb('#FFE1B0'),
    sunHaloColor: hexToRgb('#EB987E'),
    sunX: 0.74,
    sunY: 0.47,
    cloudColor: hexToRgb('#FAC6AE'),
    cloudAlpha: 0.13,
    lake: [hexToRgb('#E8AE8C'), hexToRgb('#9B758A'), hexToRgb('#43557C'), hexToRgb('#223A5C'), hexToRgb('#132540')],
    shimmerPrimary: hexToRgb('#FFD6AA'),
    shimmerPrimaryAlpha: 0.32,
    shimmerSecondary: hexToRgb('#B4D2F0'),
    shimmerSecondaryAlpha: 0.14,
    mtnFar: [hexToRgb('#5B5F92'), hexToRgb('#363E6C')],
    mtnMid: [hexToRgb('#384673'), hexToRgb('#202E52')],
    mtnNear: [hexToRgb('#223354'), hexToRgb('#12203A')],
    mtnFarReflect: hexToRgb('#2A335C'),
    mtnMidReflect: hexToRgb('#1D294D'),
    mtnNearReflect: hexToRgb('#14223D'),
    ridgeFar: hexToRgb('#F5BFA0'),
    ridgeFarAlpha: 0.46,
    ridgeMid: hexToRgb('#E9B5AC'),
    ridgeMidAlpha: 0.42,
    ridgeNear: hexToRgb('#AFC7E8'),
    ridgeNearAlpha: 0.34,
    pineFront: hexToRgb('#0E1C33'),
    pineBack: hexToRgb('#192B4A'),
    mistTop: hexToRgb('#F4C6AE'),
    mistMid: hexToRgb('#EBC6BC'),
    mistMidAlpha: 0.22,
    nightFactor: 0.72,
    snowTint: hexToRgb('#FFFFFF'),
    crackColor: hexToRgb('#DCEEFF'),
  },
  // Late Blue-Violet Twilight
  {
    hour: 19.35,
    sky: [hexToRgb('#060E24'), hexToRgb('#101E42'), hexToRgb('#233060'), hexToRgb('#464270'), hexToRgb('#6B5478'), hexToRgb('#8C667E')],
    horizonGlow: hexToRgb('#B88496'),
    horizonGlowAlpha: 0.3,
    horizonGlowOuter: hexToRgb('#5E5380'),
    horizonGlowOuterAlpha: 0.18,
    horizonGlowX: 0.56,
    starAlpha: 0.92,
    moonAlpha: 1.0,
    moonHaloAlpha: 0.4,
    sunAlpha: 0,
    sunColor: hexToRgb('#FFE1B0'),
    sunHaloColor: hexToRgb('#9C7894'),
    sunX: 0.78,
    sunY: 0.62,
    cloudColor: hexToRgb('#B08EA6'),
    cloudAlpha: 0.08,
    lake: [hexToRgb('#78637F'), hexToRgb('#424870'), hexToRgb('#233659'), hexToRgb('#142542'), hexToRgb('#0B172E')],
    shimmerPrimary: hexToRgb('#D6C0D9'),
    shimmerPrimaryAlpha: 0.24,
    shimmerSecondary: hexToRgb('#88A9DB'),
    shimmerSecondaryAlpha: 0.12,
    mtnFar: [hexToRgb('#2D3861'), hexToRgb('#1C284A')],
    mtnMid: [hexToRgb('#1E2A4D'), hexToRgb('#121E3A')],
    mtnNear: [hexToRgb('#111E38'), hexToRgb('#0A1529')],
    mtnFarReflect: hexToRgb('#1B264A'),
    mtnMidReflect: hexToRgb('#13203D'),
    mtnNearReflect: hexToRgb('#0B162C'),
    ridgeFar: hexToRgb('#C8B4CE'),
    ridgeFarAlpha: 0.36,
    ridgeMid: hexToRgb('#A0AACF'),
    ridgeMidAlpha: 0.32,
    ridgeNear: hexToRgb('#7E9AC7'),
    ridgeNearAlpha: 0.26,
    pineFront: hexToRgb('#081224'),
    pineBack: hexToRgb('#11203B'),
    mistTop: hexToRgb('#927999'),
    mistMid: hexToRgb('#8E86A8'),
    mistMidAlpha: 0.18,
    nightFactor: 0.92,
    snowTint: hexToRgb('#E8F0FC'),
    crackColor: hexToRgb('#B4CDF2'),
  },
  // Wrap to Midnight (24.0 === 0.0)
  {
    hour: 24.0,
    sky: [hexToRgb('#040917'), hexToRgb('#09142F'), hexToRgb('#122248'), hexToRgb('#1B3057'), hexToRgb('#243C66'), hexToRgb('#2F4A75')],
    horizonGlow: hexToRgb('#5F82BD'),
    horizonGlowAlpha: 0.24,
    horizonGlowOuter: hexToRgb('#243F73'),
    horizonGlowOuterAlpha: 0.14,
    horizonGlowX: 0.56,
    starAlpha: 1.0,
    moonAlpha: 1.0,
    moonHaloAlpha: 0.42,
    sunAlpha: 0,
    sunColor: hexToRgb('#FFF4D4'),
    sunHaloColor: hexToRgb('#8FB4EB'),
    sunX: 0.2,
    sunY: 0.62,
    cloudColor: hexToRgb('#7C96C4'),
    cloudAlpha: 0.06,
    lake: [hexToRgb('#2E4670'), hexToRgb('#22375E'), hexToRgb('#192C4E'), hexToRgb('#10203B'), hexToRgb('#081326')],
    shimmerPrimary: hexToRgb('#C8DCFA'),
    shimmerPrimaryAlpha: 0.22,
    shimmerSecondary: hexToRgb('#7BA2D9'),
    shimmerSecondaryAlpha: 0.1,
    mtnFar: [hexToRgb('#1D2E54'), hexToRgb('#132140')],
    mtnMid: [hexToRgb('#13213F'), hexToRgb('#0C1830')],
    mtnNear: [hexToRgb('#0B162C'), hexToRgb('#071022')],
    mtnFarReflect: hexToRgb('#142342'),
    mtnMidReflect: hexToRgb('#0E1B33'),
    mtnNearReflect: hexToRgb('#081224'),
    ridgeFar: hexToRgb('#8AAFE0'),
    ridgeFarAlpha: 0.34,
    ridgeMid: hexToRgb('#7AA0D4'),
    ridgeMidAlpha: 0.3,
    ridgeNear: hexToRgb('#678DC2'),
    ridgeNearAlpha: 0.24,
    pineFront: hexToRgb('#060F20'),
    pineBack: hexToRgb('#0E1C36'),
    mistTop: hexToRgb('#4C6C9E'),
    mistMid: hexToRgb('#6082B3'),
    mistMidAlpha: 0.15,
    nightFactor: 1.0,
    snowTint: hexToRgb('#DCE8FA'),
    crackColor: hexToRgb('#9DC0EE'),
  },
];

function sampleTimePalette(hourRaw: number): TimePalette {
  const hour = ((hourRaw % 24) + 24) % 24;
  let a = TIME_KEYFRAMES[0];
  let b = TIME_KEYFRAMES[1];
  for (let i = 0; i < TIME_KEYFRAMES.length - 1; i++) {
    if (hour >= TIME_KEYFRAMES[i].hour && hour <= TIME_KEYFRAMES[i + 1].hour) {
      a = TIME_KEYFRAMES[i];
      b = TIME_KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, b.hour - a.hour);
  const linearT = (hour - a.hour) / span;
  // Smooth cosine easing for natural atmospheric transitions
  const t = 0.5 - 0.5 * Math.cos(linearT * Math.PI);

  return {
    hour,
    sky: [
      lerpRgb(a.sky[0], b.sky[0], t),
      lerpRgb(a.sky[1], b.sky[1], t),
      lerpRgb(a.sky[2], b.sky[2], t),
      lerpRgb(a.sky[3], b.sky[3], t),
      lerpRgb(a.sky[4], b.sky[4], t),
      lerpRgb(a.sky[5], b.sky[5], t),
    ],
    horizonGlow: lerpRgb(a.horizonGlow, b.horizonGlow, t),
    horizonGlowAlpha: lerpNum(a.horizonGlowAlpha, b.horizonGlowAlpha, t),
    horizonGlowOuter: lerpRgb(a.horizonGlowOuter, b.horizonGlowOuter, t),
    horizonGlowOuterAlpha: lerpNum(a.horizonGlowOuterAlpha, b.horizonGlowOuterAlpha, t),
    horizonGlowX: lerpNum(a.horizonGlowX, b.horizonGlowX, t),
    starAlpha: lerpNum(a.starAlpha, b.starAlpha, t),
    moonAlpha: lerpNum(a.moonAlpha, b.moonAlpha, t),
    moonHaloAlpha: lerpNum(a.moonHaloAlpha, b.moonHaloAlpha, t),
    sunAlpha: lerpNum(a.sunAlpha, b.sunAlpha, t),
    sunColor: lerpRgb(a.sunColor, b.sunColor, t),
    sunHaloColor: lerpRgb(a.sunHaloColor, b.sunHaloColor, t),
    sunX: lerpNum(a.sunX, b.sunX, t),
    sunY: lerpNum(a.sunY, b.sunY, t),
    cloudColor: lerpRgb(a.cloudColor, b.cloudColor, t),
    cloudAlpha: lerpNum(a.cloudAlpha, b.cloudAlpha, t),
    lake: [
      lerpRgb(a.lake[0], b.lake[0], t),
      lerpRgb(a.lake[1], b.lake[1], t),
      lerpRgb(a.lake[2], b.lake[2], t),
      lerpRgb(a.lake[3], b.lake[3], t),
      lerpRgb(a.lake[4], b.lake[4], t),
    ],
    shimmerPrimary: lerpRgb(a.shimmerPrimary, b.shimmerPrimary, t),
    shimmerPrimaryAlpha: lerpNum(a.shimmerPrimaryAlpha, b.shimmerPrimaryAlpha, t),
    shimmerSecondary: lerpRgb(a.shimmerSecondary, b.shimmerSecondary, t),
    shimmerSecondaryAlpha: lerpNum(a.shimmerSecondaryAlpha, b.shimmerSecondaryAlpha, t),
    mtnFar: [lerpRgb(a.mtnFar[0], b.mtnFar[0], t), lerpRgb(a.mtnFar[1], b.mtnFar[1], t)],
    mtnMid: [lerpRgb(a.mtnMid[0], b.mtnMid[0], t), lerpRgb(a.mtnMid[1], b.mtnMid[1], t)],
    mtnNear: [lerpRgb(a.mtnNear[0], b.mtnNear[0], t), lerpRgb(a.mtnNear[1], b.mtnNear[1], t)],
    mtnFarReflect: lerpRgb(a.mtnFarReflect, b.mtnFarReflect, t),
    mtnMidReflect: lerpRgb(a.mtnMidReflect, b.mtnMidReflect, t),
    mtnNearReflect: lerpRgb(a.mtnNearReflect, b.mtnNearReflect, t),
    ridgeFar: lerpRgb(a.ridgeFar, b.ridgeFar, t),
    ridgeFarAlpha: lerpNum(a.ridgeFarAlpha, b.ridgeFarAlpha, t),
    ridgeMid: lerpRgb(a.ridgeMid, b.ridgeMid, t),
    ridgeMidAlpha: lerpNum(a.ridgeMidAlpha, b.ridgeMidAlpha, t),
    ridgeNear: lerpRgb(a.ridgeNear, b.ridgeNear, t),
    ridgeNearAlpha: lerpNum(a.ridgeNearAlpha, b.ridgeNearAlpha, t),
    pineFront: lerpRgb(a.pineFront, b.pineFront, t),
    pineBack: lerpRgb(a.pineBack, b.pineBack, t),
    mistTop: lerpRgb(a.mistTop, b.mistTop, t),
    mistMid: lerpRgb(a.mistMid, b.mistMid, t),
    mistMidAlpha: lerpNum(a.mistMidAlpha, b.mistMidAlpha, t),
    nightFactor: lerpNum(a.nightFactor, b.nightFactor, t),
    snowTint: lerpRgb(a.snowTint, b.snowTint, t),
    crackColor: lerpRgb(a.crackColor, b.crackColor, t),
  };
}

function sampleSkyColorAt(palette: TimePalette, yRatio: number): RGB {
  const stops = [0.0, 0.28, 0.56, 0.78, 0.92, 1.0];
  const r = Math.max(0, Math.min(1, yRatio));
  for (let i = 0; i < stops.length - 1; i++) {
    if (r >= stops[i] && r <= stops[i + 1]) {
      const localT = (r - stops[i]) / Math.max(0.0001, stops[i + 1] - stops[i]);
      return lerpRgb(palette.sky[i], palette.sky[i + 1], localT);
    }
  }
  return palette.sky[5];
}

function getLocalClockHour(): number {
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
}

function getClockPhaseLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 4.8 && h < 7.5) return 'Dawn';
  if (h >= 7.5 && h < 16.5) return 'Day';
  if (h >= 16.5 && h < 20.0) return 'Dusk';
  return 'Night';
}

interface Star {
  x: number;
  y: number;
  r: number;
  baseAlpha: number;
  phase: number;
  speed: number;
  tint: string;
}

interface Snowflake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vxBias: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  depth: number;
  alpha: number;
  isCrystal: boolean;
}

interface SparkBurst {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
}

interface IceCrack {
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
  alpha: number;
  width: number;
}

interface BreathPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
}

interface KidConfig {
  id: number;
  side: 'left' | 'right';
  laneOffset: number;
  baseYRatio: number; // fraction below horizon
  scale: number;
  speed: number;
  phase: number;
  direction: 1 | -1;
  coat: string;
  coatShade: string;
  trim: string;
  pants: string;
  hat: string;
  scarf: string;
  kitePrimary: string;
  kiteSecondary: string;
  kiteAccent: string;
  kiteAnchorX: number; // relative fraction of width
  kiteAnchorY: number; // relative fraction of height
  kiteScale: number;
  tailColors: string[];
  tailSegments: number;
}

interface KiteState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tilt: number;
  tailPts: Array<{ x: number; y: number }>;
}

const KIDS: KidConfig[] = [
  {
    id: 0,
    side: 'left',
    laneOffset: 0.14,
    baseYRatio: 0.50,
    scale: 1.0,
    speed: 0.24,
    phase: 0.2,
    direction: 1,
    coat: '#D94F4F',
    coatShade: '#9B2D35',
    trim: '#F8EAE0',
    pants: '#1E2D45',
    hat: '#F4A261',
    scarf: '#F9C74F',
    kitePrimary: '#F0544F',
    kiteSecondary: '#F9C74F',
    kiteAccent: '#FFF4E0',
    kiteAnchorX: 0.17,
    kiteAnchorY: 0.17,
    kiteScale: 1.02,
    tailColors: ['#F9C74F', '#F0544F', '#FFF4E0', '#F4A261'],
    tailSegments: 14,
  },
  {
    id: 1,
    side: 'left',
    laneOffset: 0.24,
    baseYRatio: 0.34,
    scale: 0.78,
    speed: 0.20,
    phase: 2.35,
    direction: 1,
    coat: '#2A9D8F',
    coatShade: '#1D6B62',
    trim: '#E6F5F3',
    pants: '#22334D',
    hat: '#E76F51',
    scarf: '#A8E6CF',
    kitePrimary: '#2EC4B6',
    kiteSecondary: '#FFBF69',
    kiteAccent: '#FFFFFF',
    kiteAnchorX: 0.24,
    kiteAnchorY: 0.12,
    kiteScale: 0.84,
    tailColors: ['#FFBF69', '#2EC4B6', '#E76F51', '#FFFFFF'],
    tailSegments: 12,
  },
  {
    id: 2,
    side: 'right',
    laneOffset: 0.82,
    baseYRatio: 0.45,
    scale: 0.96,
    speed: 0.22,
    phase: 4.1,
    direction: -1,
    coat: '#E9B44C',
    coatShade: '#B68020',
    trim: '#FDF5DF',
    pants: '#1C2B42',
    hat: '#9B5DE5',
    scarf: '#F15BB5',
    kitePrimary: '#C445B8',
    kiteSecondary: '#FF9F43',
    kiteAccent: '#FFE8D6',
    kiteAnchorX: 0.83,
    kiteAnchorY: 0.15,
    kiteScale: 1.0,
    tailColors: ['#FF9F43', '#C445B8', '#00BBF9', '#FFE8D6'],
    tailSegments: 14,
  },
];

function createMountainPoints(
  seed: number,
  segments: number,
  minY: number,
  maxY: number,
  ridgeSharpness: number,
): number[] {
  const pts: number[] = [];
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    // Frame mountains taller on outer flanks so center sky opens gracefully
    const valleyDip = 0.22 * Math.exp(-Math.pow((t - 0.5) / 0.24, 2));
    const peakEnvelope = Math.sin(t * Math.PI * 3.1 + seed * 0.7) * 0.16;
    const n = (rand() - 0.5) * ridgeSharpness + peakEnvelope + valleyDip;
    const norm = Math.max(0.05, Math.min(0.95, 0.45 + n));
    pts.push(minY + norm * (maxY - minY));
  }
  return pts;
}

export const WinterLakeCanvas = memo(function WinterLakeCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [timeMode, setTimeMode] = useState<TimeMode>('auto');
  const timeModeRef = useRef<TimeMode>('auto');
  const [autoPhaseLabel, setAutoPhaseLabel] = useState<string>(() =>
    getClockPhaseLabel(getLocalClockHour()),
  );

  useEffect(() => {
    timeModeRef.current = timeMode;
  }, [timeMode]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setAutoPhaseLabel(getClockPhaseLabel(getLocalClockHour()));
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Interactive wind & parallax targets updated from window events without blocking UI
    const pointer = {
      nx: 0, // -1..1
      ny: 0, // -1..1
      x: width * 0.5,
      y: height * 0.5,
      vx: 0,
      lastX: width * 0.5,
      lastTime: performance.now(),
      active: false,
    };

    let smoothParallaxX = 0;
    let smoothParallaxY = 0;
    let windBias = 0.35; // gentle rightward twilight breeze
    let gustPulse = 0;

    // Precomputed static mountain ridges
    const farRange = createMountainPoints(17, 22, 0.26, 0.50, 0.55);
    const midRange = createMountainPoints(43, 28, 0.34, 0.535, 0.50);
    const nearRange = createMountainPoints(91, 34, 0.42, 0.56, 0.34);

    // Precomputed pine silhouettes along shoreline edges
    const pines: Array<{ x: number; h: number; w: number; layer: 0 | 1 }> = [];
    for (let i = 0; i < 64; i++) {
      const sideBias = i % 2 === 0 ? Math.pow(Math.random(), 1.4) * 0.36 : 1 - Math.pow(Math.random(), 1.4) * 0.36;
      const fillCenter = i > 46 ? 0.25 + Math.random() * 0.5 : sideBias;
      pines.push({
        x: fillCenter,
        h: i > 46 ? 0.025 + Math.random() * 0.022 : 0.032 + Math.random() * 0.048,
        w: 0.008 + Math.random() * 0.009,
        layer: Math.random() > 0.45 ? 1 : 0,
      });
    }

    let stars: Star[] = [];
    let snowflakes: Snowflake[] = [];
    let iceCracks: IceCrack[] = [];
    const bursts: SparkBurst[] = [];
    const puffs: BreathPuff[] = [];
    const kidTrails: Array<Array<{ x: number; y: number; alpha: number }>> = KIDS.map(() => []);

    const kiteStates: KiteState[] = KIDS.map((k) => {
      const kx = width * k.kiteAnchorX;
      const ky = height * k.kiteAnchorY;
      return {
        x: kx,
        y: ky,
        vx: 0,
        vy: 0,
        tilt: 0.2,
        tailPts: Array.from({ length: k.tailSegments }, (_, idx) => ({
          x: kx - idx * 6,
          y: ky + 14 + idx * 5,
        })),
      };
    });

    const rebuildEnvironment = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const starCount = Math.min(115, Math.max(55, Math.floor((width * height) / 14000)));
      const tints = ['#FFFFFF', '#E6F0FF', '#FFF3DC', '#D8E7FF'];
      stars = Array.from({ length: starCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height * 0.44,
        r: 0.55 + Math.random() * 1.45,
        baseAlpha: 0.28 + Math.random() * 0.68,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.8,
        tint: tints[Math.floor(Math.random() * tints.length)],
      }));

      const flakeCount = Math.min(130, Math.max(60, Math.floor((width * height) / 11500)));
      snowflakes = Array.from({ length: flakeCount }, () => {
        const depth = Math.random();
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          r: 0.9 + depth * 2.9,
          vy: 16 + depth * 42,
          vxBias: 8 + depth * 18,
          swayAmp: 8 + depth * 20,
          swayFreq: 0.5 + Math.random() * 0.9,
          phase: Math.random() * Math.PI * 2,
          depth,
          alpha: 0.28 + depth * 0.58,
          isCrystal: depth > 0.78 && Math.random() > 0.45,
        };
      });

      const horizonY = height * 0.56;
      iceCracks = Array.from({ length: 18 }, () => {
        const y1 = horizonY + 18 + Math.random() * (height - horizonY - 26);
        const span = 60 + Math.random() * 210;
        const x1 = Math.random() * width;
        const dir = Math.random() > 0.5 ? 1 : -1;
        return {
          x1,
          y1,
          cx: x1 + dir * span * 0.5,
          cy: y1 + (Math.random() - 0.5) * 14,
          x2: x1 + dir * span,
          y2: y1 + (Math.random() - 0.5) * 26,
          alpha: 0.05 + Math.random() * 0.11,
          width: 0.6 + Math.random() * 1.0,
        };
      });
    };

    rebuildEnvironment();

    const onResize = () => rebuildEnvironment();
    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      const dt = Math.max(8, now - pointer.lastTime);
      pointer.vx = Math.max(-1.8, Math.min(1.8, (e.clientX - pointer.lastX) / dt));
      pointer.lastX = e.clientX;
      pointer.lastTime = now;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.nx = (e.clientX / Math.max(1, width)) * 2 - 1;
      pointer.ny = (e.clientY / Math.max(1, height)) * 2 - 1;
      pointer.active = true;
    };
    const onPointerLeave = () => {
      pointer.active = false;
      pointer.vx = 0;
    };
    const onPointerDown = (e: PointerEvent) => {
      // Spawn subtle ice-sparkle burst only when clicking open background
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, a, input, select, textarea, [data-login-card], [data-time-controls]')) return;
      gustPulse = Math.min(1.6, gustPulse + 0.95);
      for (let i = 0; i < 14; i++) {
        const ang = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.4;
        const spd = 25 + Math.random() * 70;
        bursts.push({
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 16,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.45,
          r: 1.2 + Math.random() * 2.2,
        });
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });

    const drawMountainLayer = (
      points: number[],
      horizonY: number,
      shiftX: number,
      fillStyle: string | CanvasGradient,
      ridgeHighlight: string,
      highlightAlpha: number,
      mirror = false,
      mirrorAlpha = 0.25,
    ) => {
      const segs = points.length - 1;
      const overshoot = 60;
      const span = width + overshoot * 2;
      const step = span / segs;

      ctx.save();
      if (mirror) {
        ctx.translate(0, horizonY * 2);
        ctx.scale(1, -0.78);
        ctx.globalAlpha = mirrorAlpha;
      }

      ctx.beginPath();
      ctx.moveTo(-overshoot + shiftX, horizonY + 8);
      for (let i = 0; i <= segs; i++) {
        const x = -overshoot + i * step + shiftX;
        const y = points[i] * height;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width + overshoot + shiftX, horizonY + 8);
      ctx.closePath();
      ctx.fillStyle = fillStyle;
      ctx.fill();

      // Sunlit dusk snow ridge rim (only on upper mountains)
      if (!mirror && highlightAlpha > 0) {
        ctx.beginPath();
        for (let i = 0; i < segs; i++) {
          const x1 = -overshoot + i * step + shiftX;
          const y1 = points[i] * height;
          const x2 = -overshoot + (i + 1) * step + shiftX;
          const y2 = points[i + 1] * height;
          // Highlight slopes facing the twilight sun near the horizon center-right
          if (y2 < y1) {
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
          }
        }
        ctx.strokeStyle = ridgeHighlight;
        ctx.globalAlpha = highlightAlpha;
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Subtle snowface facets on right-facing ridges
        ctx.globalAlpha = highlightAlpha * 0.22;
        ctx.fillStyle = ridgeHighlight;
        for (let i = 1; i < segs; i++) {
          const prevY = points[i - 1] * height;
          const peakY = points[i] * height;
          const nextY = points[i + 1] * height;
          if (peakY < prevY && peakY < nextY) {
            const px = -overshoot + i * step + shiftX;
            const nx = -overshoot + (i + 1) * step + shiftX;
            ctx.beginPath();
            ctx.moveTo(px, peakY);
            ctx.lineTo(nx, Math.min(horizonY, nextY + 18));
            ctx.lineTo(px + (nx - px) * 0.22, Math.min(horizonY, peakY + 48));
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      ctx.restore();
    };

    const drawPineLine = (
      horizonY: number,
      shiftX: number,
      frontColor: string,
      backColor: string,
      mirror = false,
    ) => {
      ctx.save();
      if (mirror) {
        ctx.translate(0, horizonY * 2);
        ctx.scale(1, -0.58);
        ctx.globalAlpha = 0.22;
      }
      for (const p of pines) {
        const px = p.x * width + shiftX * (p.layer === 1 ? 1.15 : 0.75);
        const ph = p.h * height;
        const pw = p.w * width;
        const baseY = horizonY + 2;
        ctx.fillStyle = p.layer === 1 ? frontColor : backColor;

        // Stacked alpine pine silhouette
        for (let tier = 0; tier < 3; tier++) {
          const top = baseY - ph + tier * ph * 0.24;
          const bottom = baseY - ph * (0.45 - tier * 0.22);
          const halfW = pw * (0.42 + tier * 0.3);
          ctx.beginPath();
          ctx.moveTo(px, top);
          ctx.lineTo(px - halfW, bottom);
          ctx.lineTo(px + halfW, bottom);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    };

    const drawKid = (
      cfg: KidConfig,
      x: number,
      y: number,
      dir: 1 | -1,
      runPhase: number,
      time: number,
      wind: number,
      isReflection: boolean,
    ): { handX: number; handY: number; headX: number; headY: number } => {
      const s = cfg.scale * Math.min(1.15, Math.max(0.72, height / 780));
      const bounce = Math.abs(Math.sin(runPhase)) * 4.5 * s;
      const lean = 0.16 * dir;
      const legSwing = Math.sin(runPhase) * 0.62;
      const backLegSwing = Math.sin(runPhase + Math.PI) * 0.58;
      const armBackSwing = Math.sin(runPhase + Math.PI * 0.4) * 0.35;

      ctx.save();
      ctx.translate(x, y);
      if (isReflection) {
        ctx.scale(1, -0.78);
        ctx.globalAlpha = 0.24;
      } else {
        // Soft ice contact shadow beneath running boots
        ctx.fillStyle = 'rgba(11, 24, 48, 0.28)';
        ctx.beginPath();
        ctx.ellipse(0, 2 * s, 16 * s, 4.2 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.translate(0, -bounce);
      ctx.scale(dir, 1);

      const drawLeg = (angle: number, tint: string) => {
        ctx.save();
        ctx.translate(0, -22 * s);
        ctx.rotate(angle);
        ctx.strokeStyle = tint;
        ctx.lineWidth = 6.2 * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 11 * s);
        ctx.lineTo(-2.5 * s, 20 * s);
        ctx.stroke();

        // Winter boot
        ctx.fillStyle = '#1B1F2A';
        ctx.beginPath();
        ctx.ellipse(0.5 * s, 21.5 * s, 6 * s, 3.2 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = cfg.trim;
        ctx.fillRect(-3.5 * s, 16.5 * s, 7 * s, 2.6 * s);
        ctx.restore();
      };

      // Back leg
      drawLeg(backLegSwing, '#162338');

      // Back arm swinging for balance
      ctx.save();
      ctx.translate(1 * s, -39 * s);
      ctx.rotate(-0.6 + armBackSwing);
      ctx.strokeStyle = cfg.coatShade;
      ctx.lineWidth = 6 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 14 * s);
      ctx.stroke();
      ctx.fillStyle = cfg.hat;
      ctx.beginPath();
      ctx.arc(0, 15.5 * s, 3.6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Front leg
      drawLeg(legSwing, cfg.pants);

      // Torso / Puffy Winter Parka
      ctx.save();
      ctx.translate(0, -21 * s);
      ctx.rotate(lean * dir);

      ctx.fillStyle = cfg.coat;
      ctx.beginPath();
      ctx.moveTo(-10 * s, -22 * s);
      ctx.quadraticCurveTo(0, -25 * s, 10 * s, -21 * s);
      ctx.lineTo(12 * s, 1 * s);
      ctx.quadraticCurveTo(0, 4 * s, -12 * s, 1 * s);
      ctx.closePath();
      ctx.fill();

      // Subtle shaded back panel of parka
      ctx.fillStyle = cfg.coatShade;
      ctx.beginPath();
      ctx.moveTo(-10 * s, -22 * s);
      ctx.lineTo(-2 * s, -22 * s);
      ctx.lineTo(-4 * s, 2 * s);
      ctx.lineTo(-12 * s, 1 * s);
      ctx.closePath();
      ctx.fill();

      // Fur hem trim
      ctx.fillStyle = cfg.trim;
      ctx.beginPath();
      ctx.roundRect(-12.5 * s, -1.5 * s, 25 * s, 4 * s, 2 * s);
      ctx.fill();

      // Fluttering scarf tail trailing backward into the wind
      const scarfWave1 = Math.sin(time * 9 + cfg.id * 1.7) * 5 * s;
      const scarfWave2 = Math.cos(time * 11 + cfg.id * 2.1) * 7 * s;
      const windPull = (12 + Math.abs(wind) * 18) * s;
      ctx.strokeStyle = cfg.scarf;
      ctx.lineWidth = 4.6 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2 * s, -21.5 * s);
      ctx.bezierCurveTo(
        -10 * s - windPull * 0.4,
        -22 * s + scarfWave1,
        -18 * s - windPull * 0.7,
        -14 * s + scarfWave2,
        -22 * s - windPull,
        -18 * s + scarfWave1 * 1.2,
      );
      ctx.stroke();

      // Scarf collar wrap
      ctx.fillStyle = cfg.scarf;
      ctx.beginPath();
      ctx.roundRect(-8.5 * s, -25.5 * s, 17 * s, 6.2 * s, 3 * s);
      ctx.fill();

      // Head
      ctx.fillStyle = '#F7CFB5';
      ctx.beginPath();
      ctx.arc(1.5 * s, -32 * s, 8.6 * s, 0, Math.PI * 2);
      ctx.fill();
      // Rosy cold cheek
      ctx.fillStyle = 'rgba(235, 110, 115, 0.42)';
      ctx.beginPath();
      ctx.arc(5.5 * s, -30.5 * s, 2.3 * s, 0, Math.PI * 2);
      ctx.fill();
      // Tiny eye glancing skyward toward kite
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(5.8 * s, -33.6 * s, 1.15 * s, 0, Math.PI * 2);
      ctx.fill();

      // Knit Beanie Hat
      ctx.fillStyle = cfg.hat;
      ctx.beginPath();
      ctx.arc(0.5 * s, -34.5 * s, 9.2 * s, Math.PI * 0.96, Math.PI * 2.08);
      ctx.closePath();
      ctx.fill();
      // Hat cuff
      ctx.fillStyle = cfg.trim;
      ctx.beginPath();
      ctx.roundRect(-9 * s, -36.5 * s, 19.5 * s, 4.2 * s, 2 * s);
      ctx.fill();
      // Pom-pom
      ctx.fillStyle = cfg.trim;
      ctx.beginPath();
      ctx.arc(-6.5 * s, -42.5 * s, 3.8 * s, 0, Math.PI * 2);
      ctx.fill();

      // Raised front arm holding kite spool
      ctx.strokeStyle = cfg.coat;
      ctx.lineWidth = 6 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4 * s, -18 * s);
      ctx.lineTo(13 * s, -27 * s);
      ctx.lineTo(17 * s, -36 * s);
      ctx.stroke();

      // Mitten & small spool
      ctx.fillStyle = cfg.hat;
      ctx.beginPath();
      ctx.arc(17.5 * s, -37 * s, 3.8 * s, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();

      // Approximate world-space hand & head coordinates for kite string + breath puff
      const handX = x + dir * 18.5 * s;
      const handY = y - bounce - 56 * s;
      const headX = x + dir * 8.5 * s;
      const headY = y - bounce - 51 * s;
      return { handX, handY, headX, headY };
    };

    const drawDiamondKite = (
      cfg: KidConfig,
      ks: KiteState,
      handX: number,
      handY: number,
      horizonY: number,
      time: number,
      wind: number,
      nightFactor: number,
      mirrorOnly: boolean,
    ) => {
      const s = cfg.kiteScale * Math.min(1.12, Math.max(0.7, Math.min(width / 1280, height / 760) * 1.05));

      ctx.save();
      if (mirrorOnly) {
        ctx.translate(0, horizonY * 2);
        ctx.scale(1, -0.52);
        ctx.globalAlpha = 0.14;
      } else {
        // Curved catenary kite string
        const midX = (handX + ks.x) * 0.5 - wind * 14;
        const midY = (handY + ks.y) * 0.5 + 34;
        ctx.strokeStyle =
          nightFactor > 0.45 ? 'rgba(235, 244, 255, 0.58)' : 'rgba(24, 52, 92, 0.42)';
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.moveTo(handX, handY);
        ctx.quadraticCurveTo(midX, midY, ks.x, ks.y + 4 * s);
        ctx.stroke();
      }

      // Fluttering tail line & ribbon bows
      if (ks.tailPts.length > 1) {
        ctx.strokeStyle = mirrorOnly ? cfg.kiteSecondary : 'rgba(255, 245, 232, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(ks.tailPts[0].x, ks.tailPts[0].y);
        for (let i = 1; i < ks.tailPts.length - 1; i++) {
          const xc = (ks.tailPts[i].x + ks.tailPts[i + 1].x) * 0.5;
          const yc = (ks.tailPts[i].y + ks.tailPts[i + 1].y) * 0.5;
          ctx.quadraticCurveTo(ks.tailPts[i].x, ks.tailPts[i].y, xc, yc);
        }
        ctx.stroke();

        // Tiny colorful bow ties along the fluttering tail
        for (let i = 2; i < ks.tailPts.length; i += 2) {
          const pt = ks.tailPts[i];
          const prev = ks.tailPts[i - 1];
          const ang = Math.atan2(pt.y - prev.y, pt.x - prev.x) + Math.sin(time * 7 + i) * 0.25;
          const bowS = (1 - i / (ks.tailPts.length + 4)) * 6.5 * s;
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(ang);
          ctx.fillStyle = cfg.tailColors[(i / 2) % cfg.tailColors.length | 0];
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-bowS, -bowS * 0.75);
          ctx.lineTo(-bowS, bowS * 0.75);
          ctx.closePath();
          ctx.moveTo(0, 0);
          ctx.lineTo(bowS, -bowS * 0.75);
          ctx.lineTo(bowS, bowS * 0.75);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Diamond kite body
      ctx.translate(ks.x, ks.y);
      ctx.rotate(ks.tilt);

      const topY = -28 * s;
      const botY = 34 * s;
      const sideX = 23 * s;

      // Subtle glow halo around kite (stronger at dusk/night)
      if (!mirrorOnly && nightFactor > 0.2) {
        const haloAlpha = Math.round(nightFactor * 68).toString(16).padStart(2, '0');
        const glow = ctx.createRadialGradient(0, 2 * s, 2, 0, 2 * s, 52 * s);
        glow.addColorStop(0, `${cfg.kiteSecondary}${haloAlpha}`);
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 2 * s, 52 * s, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4 diamond quadrants
      // Top-left
      ctx.fillStyle = cfg.kitePrimary;
      ctx.beginPath();
      ctx.moveTo(0, topY);
      ctx.lineTo(-sideX, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      // Top-right
      ctx.fillStyle = cfg.kiteSecondary;
      ctx.beginPath();
      ctx.moveTo(0, topY);
      ctx.lineTo(sideX, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      // Bottom-left
      ctx.fillStyle = cfg.kiteSecondary;
      ctx.beginPath();
      ctx.moveTo(0, botY);
      ctx.lineTo(-sideX, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      // Bottom-right
      ctx.fillStyle = cfg.kitePrimary;
      ctx.beginPath();
      ctx.moveTo(0, botY);
      ctx.lineTo(sideX, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      // Inner accent diamond
      ctx.fillStyle = cfg.kiteAccent;
      ctx.globalAlpha *= 0.65;
      ctx.beginPath();
      ctx.moveTo(0, -10 * s);
      ctx.lineTo(7 * s, 0);
      ctx.lineTo(0, 12 * s);
      ctx.lineTo(-7 * s, 0);
      ctx.closePath();
      ctx.fill();

      // Frame sticks & crisp rim highlight
      ctx.globalAlpha = mirrorOnly ? 0.14 : 0.9;
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, topY);
      ctx.lineTo(sideX, 0);
      ctx.lineTo(0, botY);
      ctx.lineTo(-sideX, 0);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(40, 32, 48, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, topY);
      ctx.lineTo(0, botY);
      ctx.moveTo(-sideX, 0);
      ctx.lineTo(sideX, 0);
      ctx.stroke();

      ctx.restore();
    };

    const drawSnowflakeCrystal = (x: number, y: number, r: number, rot: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.lineWidth = 0.85;
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -r * 1.45);
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawPassengerFlight = (
      horizonY: number,
      time: number,
      pxOffset: number,
      pyOffset: number,
      nightFactor: number,
      mirrorOnly: boolean,
    ) => {
      // Smooth continuous flight path across the top sky (starts visibly left-of-center)
      const cycleSec = 26;
      const startOffset = 0.22; // immediately visible on first frame
      const rawT = reducedMotion ? 0.36 : ((time / cycleSec + startOffset) % 1);
      const spanX = width + 360;
      const planeX = -160 + rawT * spanX - pxOffset * 0.25;
      const s = Math.min(1.22, Math.max(0.78, width / 1280));
      const climbAngle = -0.012; // near-level cruise just below the top screen edge
      const planeY = Math.max(40 * s, height * (0.078 - rawT * 0.01)) - pyOffset * 0.12;

      // Authentic aviation light blink timings
      const strobeCycle = time % 1.55;
      const whiteStrobe =
        (strobeCycle > 0.0 && strobeCycle < 0.09) ||
        (strobeCycle > 0.18 && strobeCycle < 0.26)
          ? 1
          : 0;
      const beaconCycle = (time + 0.55) % 1.3;
      const redBeacon = Math.max(0, Math.pow(Math.max(0, Math.sin(beaconCycle * Math.PI * 1.5)), 6));
      const lightIntensity = 0.52 + nightFactor * 0.48;

      ctx.save();
      if (mirrorOnly) {
        ctx.translate(0, horizonY * 2);
        ctx.scale(1, -0.58);
        ctx.globalAlpha = 0.22;
      }

      // Soft twin contrail tapering behind the aircraft (crisper white in daylight)
      if (!mirrorOnly) {
        const tailLen = (210 + (1 - nightFactor) * 45) * s;
        const trailAlpha = 0.24 + (1 - nightFactor) * 0.24;
        const trailBase: RGB = lerpRgb([255, 255, 255], [246, 224, 214], nightFactor);
        const contrailGrad = ctx.createLinearGradient(
          planeX - 24 * s,
          planeY + 4 * s,
          planeX - tailLen,
          planeY + 4 * s + Math.tan(-climbAngle) * tailLen,
        );
        contrailGrad.addColorStop(0, rgba(trailBase, trailAlpha));
        contrailGrad.addColorStop(0.35, rgba(lerpRgb([245, 250, 255], [205, 220, 246], nightFactor), trailAlpha * 0.52));
        contrailGrad.addColorStop(1, rgba([220, 232, 248], 0));
        ctx.strokeStyle = contrailGrad;
        ctx.lineCap = 'round';
        ctx.lineWidth = (3.2 + (1 - nightFactor) * 0.8) * s;
        ctx.beginPath();
        ctx.moveTo(planeX - 18 * s, planeY + 4 * s);
        ctx.lineTo(planeX - tailLen, planeY + 4 * s + tailLen * 0.012);
        ctx.stroke();

        ctx.lineWidth = (2.1 + (1 - nightFactor) * 0.6) * s;
        ctx.beginPath();
        ctx.moveTo(planeX - 12 * s, planeY + 7.5 * s);
        ctx.lineTo(planeX - tailLen * 0.85, planeY + 7.5 * s + tailLen * 0.85 * 0.012);
        ctx.stroke();
      }

      ctx.translate(planeX, planeY);
      ctx.rotate(climbAngle);

      // Subtle forward landing light cone (more visible at dusk/night)
      if (!mirrorOnly && nightFactor > 0.12) {
        const beamAlpha = 0.06 + nightFactor * 0.24;
        const beamGrad = ctx.createLinearGradient(34 * s, 1 * s, 125 * s, 6 * s);
        beamGrad.addColorStop(0, rgba([255, 245, 214], beamAlpha));
        beamGrad.addColorStop(1, 'rgba(255, 245, 214, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(32 * s, 0.5 * s);
        ctx.lineTo(122 * s, -8 * s);
        ctx.lineTo(122 * s, 13 * s);
        ctx.closePath();
        ctx.fill();
      }

      // Vertical tail stabilizer
      ctx.fillStyle = nightFactor > 0.5 ? '#D4DFED' : '#F4F8FC';
      ctx.beginPath();
      ctx.moveTo(-26 * s, -2.5 * s);
      ctx.lineTo(-37 * s, -17 * s);
      ctx.lineTo(-30.5 * s, -17 * s);
      ctx.lineTo(-15.5 * s, -3 * s);
      ctx.closePath();
      ctx.fill();

      // Tail fin navy/teal airline accent
      ctx.fillStyle = '#164E87';
      ctx.beginPath();
      ctx.moveTo(-30.5 * s, -17 * s);
      ctx.lineTo(-33.5 * s, -17 * s);
      ctx.lineTo(-22.5 * s, -3 * s);
      ctx.lineTo(-17.5 * s, -3 * s);
      ctx.closePath();
      ctx.fill();

      // Far-side wing hint
      ctx.fillStyle = '#8FA4BE';
      ctx.beginPath();
      ctx.moveTo(4 * s, 1 * s);
      ctx.lineTo(-11 * s, -6 * s);
      ctx.lineTo(-6 * s, -6 * s);
      ctx.lineTo(12 * s, 1 * s);
      ctx.closePath();
      ctx.fill();

      // Fuselage body
      const bodyGrad = ctx.createLinearGradient(0, -5 * s, 0, 5.5 * s);
      bodyGrad.addColorStop(0, nightFactor > 0.45 ? '#FFF2E6' : '#FFFFFF');
      bodyGrad.addColorStop(0.45, nightFactor > 0.45 ? '#DCE5F0' : '#EBF2FA');
      bodyGrad.addColorStop(1, nightFactor > 0.45 ? '#485A78' : '#7389A8');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(35 * s, 1.5 * s); // nose cone
      ctx.quadraticCurveTo(33 * s, -4.6 * s, 18 * s, -5 * s);
      ctx.lineTo(-24 * s, -4.2 * s);
      ctx.quadraticCurveTo(-34 * s, -3.5 * s, -37.5 * s, -1.2 * s);
      ctx.lineTo(-26 * s, 3.6 * s);
      ctx.lineTo(22 * s, 4.4 * s);
      ctx.quadraticCurveTo(34 * s, 4.2 * s, 35 * s, 1.5 * s);
      ctx.closePath();
      ctx.fill();

      // Cockpit windshield
      ctx.fillStyle = '#142642';
      ctx.beginPath();
      ctx.moveTo(28.5 * s, -2.5 * s);
      ctx.lineTo(31.8 * s, -0.5 * s);
      ctx.lineTo(28 * s, -0.1 * s);
      ctx.closePath();
      ctx.fill();

      // Passenger cabin windows (warm glow at night, subtle dark glass by day)
      ctx.fillStyle = rgbStr(lerpRgb([45, 74, 110], [255, 228, 163], Math.max(0.25, nightFactor)));
      for (let w = -18; w <= 21; w += 3.3) {
        ctx.fillRect(w * s, -1.6 * s, 1.45 * s, 1.45 * s);
      }

      // Near-side swept main wing
      ctx.fillStyle = nightFactor > 0.45 ? '#B8C6D9' : '#D5E0EE';
      ctx.beginPath();
      ctx.moveTo(8 * s, 2.2 * s);
      ctx.lineTo(-14 * s, 8.2 * s);
      ctx.lineTo(-18 * s, 7.6 * s);
      ctx.lineTo(-4 * s, 1.6 * s);
      ctx.closePath();
      ctx.fill();

      // Underwing jet engine nacelle
      ctx.fillStyle = '#364A68';
      ctx.beginPath();
      ctx.roundRect(-2 * s, 4.2 * s, 10.5 * s, 4.2 * s, 2 * s);
      ctx.fill();
      ctx.fillStyle = '#C7D6E8';
      ctx.fillRect(7.4 * s, 4.7 * s, 1.2 * s, 3.2 * s);

      // Horizontal rear tailplane
      ctx.fillStyle = '#9FB1C8';
      ctx.beginPath();
      ctx.moveTo(-26 * s, 0.5 * s);
      ctx.lineTo(-39 * s, 2.8 * s);
      ctx.lineTo(-36 * s, 0.2 * s);
      ctx.closePath();
      ctx.fill();

      // Draw crisp glowing aviation point light helper
      const drawLightGlow = (lx: number, ly: number, color: string, core: string, radius: number, alpha: number) => {
        if (alpha <= 0.02) return;
        const g = ctx.createRadialGradient(lx, ly, 0.4, lx, ly, radius);
        g.addColorStop(0, core);
        g.addColorStop(0.28, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(lx, ly, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(lx, ly, Math.max(1.2, radius * 0.14), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      // Steady green starboard navigation light on wingtip
      drawLightGlow(-16 * s, 8 * s, 'rgba(74, 246, 150, 0.72)', '#DCFFEB', 7.5 * s, 0.9 * lightIntensity);
      // Warm nose landing light
      drawLightGlow(34.5 * s, 1.6 * s, 'rgba(255, 240, 194, 0.75)', '#FFFFFF', 8.5 * s, 0.92 * lightIntensity);
      // Pulsing red anti-collision beacons (top & belly)
      if (redBeacon > 0.05) {
        drawLightGlow(2 * s, -5.2 * s, 'rgba(255, 58, 58, 0.88)', '#FFE5E5', 14 * s, redBeacon * (0.7 + nightFactor * 0.3));
        drawLightGlow(-2 * s, 4.8 * s, 'rgba(255, 58, 58, 0.82)', '#FFE5E5', 12 * s, redBeacon * (0.65 + nightFactor * 0.25));
      }
      // Crisp double-flash white anti-collision strobe (wingtip & tail tip)
      if (whiteStrobe > 0.1) {
        drawLightGlow(-16 * s, 8 * s, 'rgba(220, 242, 255, 0.95)', '#FFFFFF', 18 * s, 1);
        drawLightGlow(-34 * s, -17 * s, 'rgba(220, 242, 255, 0.9)', '#FFFFFF', 15 * s, 0.92);
      }

      ctx.restore();
    };

    let rafId = 0;
    let prevTime = performance.now();
    let elapsed = 0;
    let smoothDisplayHour = getLocalClockHour();

    const getTargetHour = (): number => {
      const mode = timeModeRef.current;
      const preset = TIME_MODES.find((m) => m.id === mode);
      return preset && preset.hour !== null ? preset.hour : getLocalClockHour();
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      if (!reducedMotion) {
        elapsed += dt;
      }

      // Smoothly transition between Auto clock hour and manual preview modes
      const targetHour = getTargetHour();
      if (reducedMotion) {
        smoothDisplayHour = targetHour;
      } else {
        let deltaH = targetHour - smoothDisplayHour;
        if (deltaH > 12) deltaH -= 24;
        if (deltaH < -12) deltaH += 24;
        smoothDisplayHour = ((smoothDisplayHour + deltaH * Math.min(1, dt * 3.8)) % 24 + 24) % 24;
      }
      const palette = sampleTimePalette(smoothDisplayHour);

      // Smooth interactive parallax & wind gusts
      const targetPX = pointer.active ? pointer.nx * 18 : Math.sin(elapsed * 0.14) * 5;
      const targetPY = pointer.active ? pointer.ny * 8 : Math.cos(elapsed * 0.11) * 2.5;
      smoothParallaxX += (targetPX - smoothParallaxX) * Math.min(1, dt * 3.5);
      smoothParallaxY += (targetPY - smoothParallaxY) * Math.min(1, dt * 3.5);

      const targetWind =
        0.38 +
        Math.sin(elapsed * 0.42) * 0.16 +
        (pointer.active ? pointer.nx * 0.45 + pointer.vx * 0.35 : 0) +
        gustPulse * 0.65;
      windBias += (targetWind - windBias) * Math.min(1, dt * 3.0);
      gustPulse = Math.max(0, gustPulse - dt * 1.15);

      const horizonY = height * 0.56;
      const moonX = width * 0.66 - smoothParallaxX * 0.35;
      const moonY = height * 0.175 - smoothParallaxY * 0.25;
      const sunX = width * palette.sunX - smoothParallaxX * 0.3;
      const sunY = height * palette.sunY - smoothParallaxY * 0.2;

      // 1. Time-Based Sky Gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0.0, rgbStr(palette.sky[0]));
      skyGrad.addColorStop(0.28, rgbStr(palette.sky[1]));
      skyGrad.addColorStop(0.56, rgbStr(palette.sky[2]));
      skyGrad.addColorStop(0.78, rgbStr(palette.sky[3]));
      skyGrad.addColorStop(0.92, rgbStr(palette.sky[4]));
      skyGrad.addColorStop(1.0, rgbStr(palette.sky[5]));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 2);

      // Atmospheric horizon glow dome
      const horizonGlow = ctx.createRadialGradient(
        width * palette.horizonGlowX - smoothParallaxX * 0.2,
        horizonY,
        10,
        width * palette.horizonGlowX - smoothParallaxX * 0.2,
        horizonY,
        Math.max(width, height) * 0.52,
      );
      horizonGlow.addColorStop(0, rgba(palette.horizonGlow, palette.horizonGlowAlpha));
      horizonGlow.addColorStop(0.35, rgba(palette.horizonGlowOuter, palette.horizonGlowOuterAlpha));
      horizonGlow.addColorStop(1, rgba(palette.horizonGlowOuter, 0));
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, width, horizonY + 2);

      // 2. Twinkling stars (fade cleanly during daylight)
      if (palette.starAlpha > 0.01) {
        for (const st of stars) {
          const twinkle = 0.68 + 0.32 * Math.sin(elapsed * st.speed + st.phase);
          const fadeNearHorizon = Math.max(0, 1 - st.y / (horizonY * 0.85));
          ctx.globalAlpha = st.baseAlpha * twinkle * fadeNearHorizon * palette.starAlpha;
          ctx.fillStyle = st.tint;
          ctx.beginPath();
          ctx.arc(st.x - smoothParallaxX * 0.12, st.y - smoothParallaxY * 0.1, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // 3a. Winter Sun + delicate ice-crystal parhelion halo (dawn / day / golden hour)
      if (palette.sunAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = palette.sunAlpha;
        const sunHalo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
        sunHalo.addColorStop(0, rgba(palette.sunColor, 0.88));
        sunHalo.addColorStop(0.18, rgba(palette.sunHaloColor, 0.42));
        sunHalo.addColorStop(0.55, rgba(palette.sunHaloColor, 0.12));
        sunHalo.addColorStop(1, rgba(palette.sunHaloColor, 0));
        ctx.fillStyle = sunHalo;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 150, 0, Math.PI * 2);
        ctx.fill();

        // Faint crisp alpine sun dog ring in bright winter air
        if (palette.nightFactor < 0.35) {
          ctx.strokeStyle = rgba([255, 255, 255], (0.35 - palette.nightFactor) * 0.48);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(sunX, sunY, 56, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = rgbStr(palette.sunColor);
        ctx.beginPath();
        ctx.arc(sunX, sunY, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 3b. Delicate crescent moon + soft halo (shadow cutout matched to live sky color)
      if (palette.moonAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = palette.moonAlpha;
        if (palette.moonHaloAlpha > 0.01) {
          const moonHalo = ctx.createRadialGradient(moonX, moonY, 6, moonX, moonY, 76);
          moonHalo.addColorStop(0, rgba([255, 246, 226], palette.moonHaloAlpha));
          moonHalo.addColorStop(0.4, rgba([186, 214, 255], palette.moonHaloAlpha * 0.35));
          moonHalo.addColorStop(1, 'rgba(186, 214, 255, 0)');
          ctx.fillStyle = moonHalo;
          ctx.beginPath();
          ctx.arc(moonX, moonY, 76, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = '#FFF8E8';
        ctx.beginPath();
        ctx.arc(moonX, moonY, 15, 0, Math.PI * 2);
        ctx.fill();
        // Match crescent shadow dynamically to the interpolated sky behind the moon
        const moonSkyColor = sampleSkyColorAt(palette, moonY / horizonY);
        ctx.fillStyle = rgbStr(moonSkyColor);
        ctx.beginPath();
        ctx.arc(moonX + 6.5, moonY - 3.5, 13.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Soft drifting clouds / cirrus wisps
      ctx.save();
      ctx.fillStyle = rgba(palette.cloudColor, palette.cloudAlpha);
      for (let i = 0; i < 3; i++) {
        const cx = ((width * (0.18 + i * 0.34) + elapsed * (4 + i * 2) - smoothParallaxX * 0.4) % (width + 320)) - 160;
        const cy = height * (0.28 + i * 0.065);
        ctx.beginPath();
        ctx.ellipse(cx, cy, 130 + i * 28, 12 + i * 3, 0, 0, Math.PI * 2);
        ctx.fill();
        if (palette.nightFactor < 0.45) {
          // Soft puffier alpine cloud crest during daylight
          ctx.beginPath();
          ctx.ellipse(cx - 28, cy - 6, 48 + i * 10, 11 + i * 2, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 32, cy - 5, 42 + i * 8, 9 + i * 2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Passenger flight gliding across the top of the sky with blinking lights
      drawPassengerFlight(horizonY, elapsed, smoothParallaxX, smoothParallaxY, palette.nightFactor, false);

      // 4. Reflective Frozen Mountain Lake Base Gradient
      const lakeGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      lakeGrad.addColorStop(0.0, rgbStr(palette.lake[0]));
      lakeGrad.addColorStop(0.14, rgbStr(palette.lake[1]));
      lakeGrad.addColorStop(0.36, rgbStr(palette.lake[2]));
      lakeGrad.addColorStop(0.70, rgbStr(palette.lake[3]));
      lakeGrad.addColorStop(1.0, rgbStr(palette.lake[4]));
      ctx.fillStyle = lakeGrad;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // Soft sun/moon & horizon shimmer path across ice
      const shimmerCenter = palette.sunAlpha > 0.35 ? sunX : width * palette.horizonGlowX;
      const iceShimmer = ctx.createRadialGradient(
        shimmerCenter + smoothParallaxX * 0.3,
        horizonY + (height - horizonY) * 0.16,
        12,
        shimmerCenter + smoothParallaxX * 0.3,
        horizonY + (height - horizonY) * 0.25,
        width * 0.44,
      );
      iceShimmer.addColorStop(0, rgba(palette.shimmerPrimary, palette.shimmerPrimaryAlpha));
      iceShimmer.addColorStop(0.45, rgba(palette.shimmerSecondary, palette.shimmerSecondaryAlpha));
      iceShimmer.addColorStop(1, rgba(palette.shimmerSecondary, 0));
      ctx.fillStyle = iceShimmer;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // 5. Inverted Mountain, Pine & Flight Reflections in the Ice
      drawMountainLayer(farRange, horizonY, -smoothParallaxX * 0.35, rgbStr(palette.mtnFarReflect), '', 0, true, 0.22);
      drawMountainLayer(midRange, horizonY, -smoothParallaxX * 0.65, rgbStr(palette.mtnMidReflect), '', 0, true, 0.28);
      drawMountainLayer(nearRange, horizonY, -smoothParallaxX * 1.0, rgbStr(palette.mtnNearReflect), '', 0, true, 0.32);
      drawPineLine(horizonY, -smoothParallaxX * 1.05, rgbStr(palette.pineFront), rgbStr(palette.pineBack), true);
      drawPassengerFlight(horizonY, elapsed, smoothParallaxX, smoothParallaxY, palette.nightFactor, true);

      // Subtle horizontal glassy sheen bands across the frozen surface
      ctx.save();
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        const sy = horizonY + 8 + t * t * (height - horizonY - 12);
        const sheenBoost = 1 + (1 - palette.nightFactor) * 0.65;
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(255, 255, 255, ${(0.045 * sheenBoost).toFixed(3)})`
            : `rgba(186, 220, 255, ${(0.035 * sheenBoost).toFixed(3)})`;
        ctx.fillRect(0, sy, width, 1.5 + t * 2.5);
      }
      ctx.restore();

      // Delicate diagonal skating fissures / ice cracks
      ctx.save();
      ctx.strokeStyle = rgbStr(palette.crackColor);
      for (const c of iceCracks) {
        ctx.globalAlpha = c.alpha * (0.85 + (1 - palette.nightFactor) * 0.35);
        ctx.lineWidth = c.width;
        ctx.beginPath();
        ctx.moveTo(c.x1 + smoothParallaxX * 0.5, c.y1);
        ctx.quadraticCurveTo(c.cx + smoothParallaxX * 0.5, c.cy, c.x2 + smoothParallaxX * 0.5, c.y2);
        ctx.stroke();
      }
      ctx.restore();

      // 6. Real Alpine Mountains + Shoreline Pines
      const farGrad = ctx.createLinearGradient(0, height * 0.28, 0, horizonY);
      farGrad.addColorStop(0, rgbStr(palette.mtnFar[0]));
      farGrad.addColorStop(1, rgbStr(palette.mtnFar[1]));
      drawMountainLayer(
        farRange,
        horizonY,
        -smoothParallaxX * 0.35,
        farGrad,
        rgbStr(palette.ridgeFar),
        palette.ridgeFarAlpha,
      );

      const midGrad = ctx.createLinearGradient(0, height * 0.35, 0, horizonY);
      midGrad.addColorStop(0, rgbStr(palette.mtnMid[0]));
      midGrad.addColorStop(1, rgbStr(palette.mtnMid[1]));
      drawMountainLayer(
        midRange,
        horizonY,
        -smoothParallaxX * 0.65,
        midGrad,
        rgbStr(palette.ridgeMid),
        palette.ridgeMidAlpha,
      );

      const nearGrad = ctx.createLinearGradient(0, height * 0.42, 0, horizonY);
      nearGrad.addColorStop(0, rgbStr(palette.mtnNear[0]));
      nearGrad.addColorStop(1, rgbStr(palette.mtnNear[1]));
      drawMountainLayer(
        nearRange,
        horizonY,
        -smoothParallaxX * 1.0,
        nearGrad,
        rgbStr(palette.ridgeNear),
        palette.ridgeNearAlpha,
      );

      drawPineLine(horizonY, -smoothParallaxX * 1.05, rgbStr(palette.pineFront), rgbStr(palette.pineBack), false);

      // Gentle atmospheric mist kissing the horizon shoreline
      const mist = ctx.createLinearGradient(0, horizonY - 24, 0, horizonY + 26);
      mist.addColorStop(0, rgba(palette.mistTop, 0));
      mist.addColorStop(0.5, rgba(palette.mistMid, palette.mistMidAlpha));
      mist.addColorStop(1, rgba(palette.shimmerSecondary, 0));
      ctx.fillStyle = mist;
      ctx.fillRect(0, horizonY - 24, width, 50);

      // Compute running kids positions + dynamic kite physics
      const kidPositions = KIDS.map((cfg, i) => {
        const patrolSpan = Math.min(width * 0.14, 170);
        const orbit = Math.sin(elapsed * cfg.speed * Math.PI + cfg.phase);
        const dOrbit = Math.cos(elapsed * cfg.speed * Math.PI + cfg.phase);
        const dir: 1 | -1 = dOrbit >= 0 ? 1 : -1;

        const kx = width * cfg.laneOffset + orbit * patrolSpan * 0.62;
        const ky =
          horizonY +
          (height - horizonY) * cfg.baseYRatio +
          Math.sin(elapsed * cfg.speed * Math.PI * 2 + cfg.phase) * 14;

        const runFreq = 7.8 + (cfg.id === 0 ? 0.6 : cfg.id === 1 ? -0.4 : 0.2);
        const runPhase = elapsed * runFreq + cfg.phase;

        // Add subtle skate trail marks on the ice
        if (!reducedMotion && Math.random() < dt * 18) {
          kidTrails[i].push({ x: kx, y: ky + 1.5, alpha: 0.3 });
          if (kidTrails[i].length > 26) kidTrails[i].shift();
        }

        // Occasional tiny cold-air breath puff
        if (!reducedMotion && Math.sin(elapsed * 2.4 + cfg.phase) > 0.96 && Math.random() < 0.35) {
          puffs.push({
            x: kx + dir * 10 * cfg.scale,
            y: ky - 50 * cfg.scale,
            vx: windBias * 18 + dir * 4,
            vy: -12 - Math.random() * 6,
            r: 2.2,
            life: 0,
            maxLife: 0.85,
          });
        }

        return { cfg, kx, ky, dir, runPhase, i };
      });

      // Draw fading ice skate/boot trails
      ctx.save();
      for (const trail of kidTrails) {
        for (let t = trail.length - 1; t >= 0; t--) {
          const pt = trail[t];
          pt.alpha -= dt * 0.14;
          if (pt.alpha <= 0) {
            trail.splice(t, 1);
            continue;
          }
          ctx.fillStyle = `rgba(220, 238, 255, ${pt.alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y, 4.5, 1.3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Update kite states with smooth spring + breeze + tail wave chain
      const handAnchors = kidPositions.map(({ cfg, kx, ky, dir, runPhase }) => {
        const s = cfg.scale * Math.min(1.15, Math.max(0.72, height / 780));
        const bounce = Math.abs(Math.sin(runPhase)) * 4.5 * s;
        return {
          handX: kx + dir * 18.5 * s,
          handY: ky - bounce - 56 * s,
        };
      });

      for (let i = 0; i < KIDS.length; i++) {
        const cfg = KIDS[i];
        const ks = kiteStates[i];
        const { handX, handY } = handAnchors[i];

        const bobX = Math.sin(elapsed * 1.15 + cfg.phase) * 26 + windBias * 58;
        const bobY =
          Math.cos(elapsed * 1.6 + cfg.phase * 1.3) * 18 -
          gustPulse * 24 -
          Math.abs(windBias) * 12;

        // Keep kite tethered visibly near its assigned quadrant of the twilight sky
        const targetX = Math.max(
          54,
          Math.min(width - 54, width * cfg.kiteAnchorX + bobX + (handX - width * cfg.laneOffset) * 0.35),
        );
        const targetY = Math.max(46, Math.min(horizonY - 58, height * cfg.kiteAnchorY + bobY));

        if (reducedMotion) {
          ks.x = targetX;
          ks.y = targetY;
        } else {
          ks.vx += (targetX - ks.x) * 3.8 * dt;
          ks.vy += (targetY - ks.y) * 3.8 * dt;
          ks.vx *= Math.pow(0.24, dt);
          ks.vy *= Math.pow(0.24, dt);
          ks.x += ks.vx * dt;
          ks.y += ks.vy * dt;
        }

        const targetTilt = 0.22 * (windBias >= 0 ? 1 : -1) + ks.vx * 0.003 + Math.sin(elapsed * 2.2 + i) * 0.11;
        ks.tilt += (targetTilt - ks.tilt) * Math.min(1, dt * 6);

        // Tail ribbon physics chain anchored to bottom tip of kite
        const kScale = cfg.kiteScale * Math.min(1.12, Math.max(0.7, Math.min(width / 1280, height / 760) * 1.05));
        const attachX = ks.x - Math.sin(ks.tilt) * 34 * kScale;
        const attachY = ks.y + Math.cos(ks.tilt) * 34 * kScale;
        ks.tailPts[0].x = attachX;
        ks.tailPts[0].y = attachY;

        const segLen = 9.5 * kScale;
        for (let j = 1; j < ks.tailPts.length; j++) {
          const prev = ks.tailPts[j - 1];
          const curr = ks.tailPts[j];
          const wave = Math.sin(elapsed * 7.2 - j * 0.65 + i * 1.9) * (16 + gustPulse * 22);
          curr.x += (-windBias * 42 + wave * 0.4) * dt;
          curr.y += (32 + wave * 0.55) * dt;

          const dx = curr.x - prev.x;
          const dy = curr.y - prev.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          curr.x = prev.x + (dx / dist) * segLen;
          curr.y = prev.y + (dy / dist) * segLen;
        }

        // Draw faint kite reflection on the ice lake first (behind real kids)
        drawDiamondKite(cfg, ks, handX, handY, horizonY, elapsed, windBias, palette.nightFactor, true);
      }

      // 7. Sort kids back-to-front by Y so depth overlaps look natural
      const sortedKids = [...kidPositions].sort((a, b) => a.ky - b.ky);

      // Draw kids' ice reflections first
      for (const kp of sortedKids) {
        drawKid(kp.cfg, kp.kx, kp.ky, kp.dir, kp.runPhase, elapsed, windBias, true);
      }

      // Draw actual kites + strings in the sky
      for (let i = 0; i < KIDS.length; i++) {
        drawDiamondKite(
          KIDS[i],
          kiteStates[i],
          handAnchors[i].handX,
          handAnchors[i].handY,
          horizonY,
          elapsed,
          windBias,
          palette.nightFactor,
          false,
        );
      }

      // Draw running bundled-up kids on the ice
      for (const kp of sortedKids) {
        drawKid(kp.cfg, kp.kx, kp.ky, kp.dir, kp.runPhase, elapsed, windBias, false);
      }

      // 8. Cold air breath puffs
      ctx.save();
      for (let i = puffs.length - 1; i >= 0; i--) {
        const pf = puffs[i];
        pf.life += dt;
        if (pf.life >= pf.maxLife) {
          puffs.splice(i, 1);
          continue;
        }
        pf.x += pf.vx * dt;
        pf.y += pf.vy * dt;
        pf.r += dt * 7;
        const a = (1 - pf.life / pf.maxLife) * 0.28;
        ctx.fillStyle = `rgba(235, 245, 255, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 9. Multi-depth drifting snowflakes with subtle cursor deflection
      ctx.save();
      ctx.fillStyle = rgbStr(palette.snowTint);
      ctx.strokeStyle = rgbStr(palette.snowTint);
      for (const f of snowflakes) {
        if (!reducedMotion) {
          const sway = Math.sin(elapsed * f.swayFreq + f.phase) * f.swayAmp;
          f.y += f.vy * dt;
          f.x += (f.vxBias * (0.4 + windBias * 0.9) + sway * 0.22) * dt;

          // Gentle swirl away from moving cursor
          if (pointer.active) {
            const dx = f.x - pointer.x;
            const dy = f.y - pointer.y;
            const distSq = dx * dx + dy * dy;
            const radius = 110;
            if (distSq < radius * radius && distSq > 1) {
              const dist = Math.sqrt(distSq);
              const force = (1 - dist / radius) * 90 * (0.35 + f.depth) * dt;
              f.x += (dx / dist) * force;
              f.y += (dy / dist) * force;
            }
          }

          if (f.y > height + 8) {
            f.y = -8;
            f.x = Math.random() * width;
          }
          if (f.x > width + 10) f.x = -10;
          if (f.x < -10) f.x = width + 10;
        }

        ctx.globalAlpha = f.alpha;
        if (f.isCrystal) {
          drawSnowflakeCrystal(f.x, f.y, f.r, elapsed * 0.5 + f.phase);
        } else {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 10. Interactive click ice-sparkle bursts
      ctx.save();
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.life += dt;
        if (b.life >= b.maxLife) {
          bursts.splice(i, 1);
          continue;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vy += 45 * dt;
        const a = (1 - b.life / b.maxLife) * 0.85;
        ctx.globalAlpha = a;
        ctx.fillStyle = '#E8F6FF';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * (1 - b.life / b.maxLife * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (!reducedMotion) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full select-none"
      />
      <div
        data-time-controls
        className="fixed right-4 bottom-4 z-20 flex items-center gap-0.5 rounded-lg border border-white/25 bg-[#0B1E38]/40 px-1.5 py-1 text-[11px] text-white/80 backdrop-blur-md shadow-sm"
        role="group"
        aria-label="Sky lighting time"
      >
        {TIME_MODES.map((mode) => {
          const active = timeMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => setTimeMode(mode.id)}
              title={
                mode.id === 'auto'
                  ? `Follows your local clock (currently ${autoPhaseLabel})`
                  : `Preview ${mode.label} lighting`
              }
              className={`rounded-md px-2 py-0.5 transition-colors ${
                active
                  ? 'bg-white/25 font-medium text-white'
                  : 'text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              {mode.id === 'auto' ? `Auto (${autoPhaseLabel})` : mode.label}
            </button>
          );
        })}
      </div>
    </>
  );
});
