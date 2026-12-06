import { Environment, Preload, useGLTF, useTexture } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo } from "react";
import { ACESFilmicToneMapping, Color, MathUtils } from "three";
import type { Chapter } from "../sell-cards-data";
import { chapters, SCROLL_SECTIONS } from "../sell-cards-data";
import { CollectibleSlab } from "./collectible-slab";

interface SellCardsCanvasProps {
  onReady: () => void;
  progress: number;
  reducedMotion: boolean;
}

type ViewportProfile = "desktop" | "tablet" | "mobile";

function computeSceneState(progress: number) {
  const {
    charizard,
    transitionFireShadow,
    gengar,
    transitionShadowCloud,
    luffy,
    cta,
  } = SCROLL_SECTIONS;

  // Intro — Charizard is invisible initially, fades in when entering Chapter 1
  if (progress < charizard[0]) {
    return {
      activeIndex: 0,
      chapterProgress: 0,
      transitionProgress: 0,
    };
  }
  if (progress < charizard[1]) {
    return {
      activeIndex: 0,
      chapterProgress:
        (progress - charizard[0]) / (charizard[1] - charizard[0]),
      transitionProgress: 0,
    };
  }
  // Fire → Shadow transition (Charizard -> Gengar)
  if (progress < gengar[0]) {
    return {
      activeIndex: 0,
      chapterProgress: 1,
      transitionProgress:
        (progress - transitionFireShadow[0]) /
        (transitionFireShadow[1] - transitionFireShadow[0]),
    };
  }
  if (progress < gengar[1]) {
    return {
      activeIndex: 1,
      chapterProgress: (progress - gengar[0]) / (gengar[1] - gengar[0]),
      transitionProgress: 0,
    };
  }
  // Shadow → Cloud transition (Gengar -> Luffy)
  if (progress < luffy[0]) {
    return {
      activeIndex: 1,
      chapterProgress: 1,
      transitionProgress:
        (progress - transitionShadowCloud[0]) /
        (transitionShadowCloud[1] - transitionShadowCloud[0]),
    };
  }
  if (progress < cta[0]) {
    return {
      activeIndex: 2,
      chapterProgress: (progress - luffy[0]) / (luffy[1] - luffy[0]),
      transitionProgress: 0,
    };
  }

  // CTA phase
  const ctaProgress = Math.min(1, (progress - cta[0]) / 0.06);
  return {
    activeIndex: 2,
    chapterProgress: 1,
    transitionProgress: ctaProgress,
  };
}

function getChapterBaseX(
  activeIndex: number,
  profile: ViewportProfile
): number {
  if (profile === "mobile") {
    return 0;
  }
  if (profile === "tablet") {
    return activeIndex === 1 ? 0.48 : -0.52;
  }
  if (activeIndex === 0) {
    return -1.06;
  }
  if (activeIndex === 1) {
    return 1.06;
  }
  return -1.02;
}

function getBaseScale(profile: ViewportProfile): number {
  if (profile === "mobile") {
    return 0.0058;
  }
  if (profile === "tablet") {
    return 0.0078;
  }
  return 0.0102;
}

function getBaseY(profile: ViewportProfile): number {
  if (profile === "mobile") {
    return -0.22;
  }
  if (profile === "tablet") {
    return -0.04;
  }
  return -0.02;
}

function getTransitionBaseY(profile: ViewportProfile): number {
  if (profile === "mobile") {
    return -0.24;
  }
  if (profile === "tablet") {
    return -0.16;
  }
  return -0.14;
}

function computeChapterHold(
  activeIndex: number,
  chapterProgress: number,
  profile: ViewportProfile,
  baseScale: number
) {
  const chapterBaseX = getChapterBaseX(activeIndex, profile);
  const baseY = getBaseY(profile);

  if (activeIndex === 0) {
    const rotY = 0.06 + (chapterProgress - 0.5) * 0.04;
    return {
      position: [chapterBaseX, baseY, 0] as [number, number, number],
      rotationX: 0.04,
      rotationY: rotY,
      rotationZ: -0.015,
      scale: baseScale,
    };
  }

  if (activeIndex === 1) {
    const rotY = -0.06 - (chapterProgress - 0.5) * 0.04;
    return {
      position: [chapterBaseX, baseY, 0] as [number, number, number],
      rotationX: 0.03,
      rotationY: rotY,
      rotationZ: 0.015,
      scale: baseScale,
    };
  }

  // Luffy Gear 5
  const rotY = 0.04 + (chapterProgress - 0.5) * 0.03;
  return {
    position: [chapterBaseX, baseY + 0.01, 0] as [number, number, number],
    rotationX: 0.03,
    rotationY: rotY,
    rotationZ: -0.01,
    scale: baseScale,
  };
}

interface SlabPose {
  opacity: number;
  position: [number, number, number];
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  scale: number;
}

/** Charizard fades in from here up to the start of its chapter */
const INTRO_ENTER_START = 0.04;
/** Edge-on to the camera, in turns: the card hand-off happens here */
const EDGE_ON_TURNS = 0.25;
const CHAPTER_RANGES = [
  SCROLL_SECTIONS.charizard,
  SCROLL_SECTIONS.gengar,
  SCROLL_SECTIONS.luffy,
] as const;
const CHAPTER_TRANSITIONS = [
  SCROLL_SECTIONS.transitionFireShadow,
  SCROLL_SECTIONS.transitionShadowCloud,
] as const;

function segment(progress: number, from: number, to: number): number {
  return MathUtils.clamp((progress - from) / (to - from), 0, 1);
}

/** 0 = not entered yet, 1 = resting in its chapter */
function getEnterT(index: number, progress: number): number {
  if (index === 0) {
    return segment(progress, INTRO_ENTER_START, SCROLL_SECTIONS.charizard[0]);
  }
  const [from, to] = CHAPTER_TRANSITIONS[index - 1];
  return segment(progress, (from + to) / 2, to);
}

/** 0 = resting in its chapter, 1 = gone (the last card never leaves) */
function getExitT(index: number, progress: number): number {
  const range = CHAPTER_TRANSITIONS[index];
  if (!range) {
    return 0;
  }
  const [from, to] = range;
  return segment(progress, from, (from + to) / 2);
}

function getCtaPose(
  rest: SlabPose,
  progress: number,
  profile: ViewportProfile
): SlabPose {
  const t = Math.min(1, (progress - SCROLL_SECTIONS.cta[0]) / 0.06);
  const isMobile = profile === "mobile";
  let targetX = 1.06;
  if (isMobile) {
    targetX = 0.15;
  } else if (profile === "tablet") {
    targetX = 0.44;
  }
  return {
    opacity: isMobile ? MathUtils.lerp(1, 0.45, t) : 1,
    position: [
      MathUtils.lerp(rest.position[0], targetX, t),
      isMobile ? MathUtils.lerp(rest.position[1], -0.34, t) : rest.position[1],
      0,
    ],
    rotationX: 0.04,
    rotationY: MathUtils.lerp(rest.rotationY, -0.04, t),
    rotationZ: -0.01,
    scale: isMobile ? rest.scale * MathUtils.lerp(1, 0.68, t) : rest.scale,
  };
}

/**
 * Pose of one card for the current scroll position. Hand-off between cards is
 * a continuous spin: the outgoing card accelerates to edge-on at the centre,
 * the incoming one leaves edge-on at the same speed, so the model swap is
 * hidden by the card's own thickness.
 */
function computeSlabPose(
  index: number,
  progress: number,
  profile: ViewportProfile,
  reducedMotion: boolean
): SlabPose {
  const [chapterFrom, chapterTo] = CHAPTER_RANGES[index];
  const hold = computeChapterHold(
    index,
    segment(progress, chapterFrom, chapterTo),
    profile,
    getBaseScale(profile)
  );
  const rest: SlabPose = { ...hold, opacity: 1 };

  if (index === chapters.length - 1 && progress >= SCROLL_SECTIONS.cta[0]) {
    return getCtaPose(rest, progress, profile);
  }

  const enterT = getEnterT(index, progress);
  const exitT = getExitT(index, progress);
  const isExiting = exitT > 0;

  if (reducedMotion) {
    return { ...rest, opacity: isExiting ? 1 - exitT : enterT };
  }

  // ease-in on exit, ease-out on enter: equal speed at the hand-off
  const away = isExiting ? exitT * exitT : (1 - enterT) * (1 - enterT);
  const edgeTurns = isExiting ? EDGE_ON_TURNS : -EDGE_ON_TURNS;

  return {
    // fade starts early so the bridge quote in the centre stays readable
    opacity: 1 - MathUtils.smoothstep(away, 0.3, 1),
    position: [
      MathUtils.lerp(rest.position[0], 0, away),
      MathUtils.lerp(rest.position[1], getTransitionBaseY(profile), away),
      -0.4 * away,
    ],
    rotationX: rest.rotationX,
    rotationY: MathUtils.lerp(rest.rotationY, edgeTurns, away),
    rotationZ: rest.rotationZ * (1 - away),
    scale: rest.scale * (1 - 0.1 * away),
  };
}

function lerpColor(a: string, b: string, t: number): string {
  const ca = new Color(a);
  const cb = new Color(b);
  ca.lerp(cb, t);
  return `#${ca.getHexString()}`;
}

function computeLighting(
  currentChapter: Chapter,
  nextChapter: Chapter,
  isTransitioning: boolean,
  transitionProgress: number
) {
  const t = isTransitioning ? transitionProgress : 0;
  const envColor = lerpColor(
    currentChapter.env.accent,
    nextChapter.env.accent,
    t
  );
  const ambientIntensity = MathUtils.lerp(
    currentChapter.env.ambientIntensity,
    nextChapter.env.ambientIntensity,
    t
  );
  const rimColor = lerpColor(
    currentChapter.env.rimLight,
    nextChapter.env.rimLight,
    t
  );
  return { ambientIntensity, envColor, rimColor };
}

function SceneLights({
  envColor,
  ambientIntensity,
  rimColor,
}: {
  envColor: string;
  ambientIntensity: number;
  rimColor: string;
}) {
  return (
    <>
      <ambientLight color={envColor} intensity={ambientIntensity * 1.5} />
      <directionalLight
        castShadow
        color="#ffffff"
        intensity={1.5}
        position={[3, 4, 5]}
      />
      <pointLight
        color={rimColor}
        distance={15}
        intensity={2.8}
        position={[-3, 2, -3]}
      />
      <pointLight
        color={envColor}
        distance={10}
        intensity={0.9}
        position={[1, -3, 2]}
      />
    </>
  );
}

/** Mounts only once every model, texture and the HDR above it has loaded */
function SceneReady({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

function SceneContent({
  progress,
  reducedMotion,
  onReady,
}: {
  progress: number;
  reducedMotion: boolean;
  onReady: () => void;
}) {
  const size = useThree((state) => state.size);
  let profile: ViewportProfile = "desktop";
  if (size.width < 640) {
    profile = "mobile";
  } else if (size.width < 1024) {
    profile = "tablet";
  }

  const { activeIndex, transitionProgress } = computeSceneState(progress);
  const isCtaPhase = progress >= SCROLL_SECTIONS.cta[0];
  const isTransitioning =
    !isCtaPhase && transitionProgress > 0 && transitionProgress < 1;
  const nextIndex = Math.min(activeIndex + 1, chapters.length - 1);

  const { envColor, ambientIntensity, rimColor } = useMemo(
    () =>
      computeLighting(
        chapters[activeIndex],
        chapters[nextIndex],
        isTransitioning,
        transitionProgress
      ),
    [activeIndex, nextIndex, isTransitioning, transitionProgress]
  );

  return (
    <>
      <SceneLights
        ambientIntensity={ambientIntensity}
        envColor={envColor}
        rimColor={rimColor}
      />

      {/* All cards stay mounted so nothing loads or compiles mid-scroll */}
      <Suspense fallback={null}>
        {chapters.map((chapter, index) => {
          const pose = computeSlabPose(index, progress, profile, reducedMotion);
          return (
            <CollectibleSlab
              disableFloat={reducedMotion}
              key={chapter.id}
              opacity={pose.opacity}
              position={pose.position}
              rotationX={pose.rotationX}
              rotationY={pose.rotationY}
              rotationZ={pose.rotationZ}
              scale={pose.scale}
              textures={chapter.textures}
              url={chapter.model}
            />
          );
        })}

        <Environment
          environmentIntensity={0.22}
          files="/hdri/potsdamer_platz_1k.hdr"
        />
        <Preload all />
        <SceneReady onReady={onReady} />
      </Suspense>
    </>
  );
}

export function SellCardsCanvas({
  progress,
  reducedMotion,
  onReady,
}: SellCardsCanvasProps) {
  return (
    <Canvas
      camera={{
        fov: 38,
        position: [0, 0, 3.5],
      }}
      className="!fixed !h-svh !w-full inset-0"
      dpr={[1, 1.5]}
      gl={{
        antialias: true,
        toneMapping: ACESFilmicToneMapping,
        toneMappingExposure: 1.15,
      }}
      style={{ pointerEvents: "none" }}
    >
      <SceneContent
        onReady={onReady}
        progress={progress}
        reducedMotion={reducedMotion}
      />
    </Canvas>
  );
}

for (const chapter of chapters) {
  useGLTF.preload(chapter.model);
  useTexture.preload(Object.values(chapter.textures));
}
