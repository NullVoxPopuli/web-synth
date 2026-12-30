import { SOURCES } from "#synth/patch.ts";

import { type Effect, type Modulations } from "./moving.ts";
import { POLY, STACCATO, TIGHT } from "./phat.ts";
import {
  bars,
  type Recipe,
  SAW,
  SINE,
  TO_FILTER,
  TO_MAIN,
  TRIANGLE,
  type Values,
} from "./recipe.ts";
import { line } from "./speech.ts";
import { SEMITONE } from "./vocals.ts";

import type { Curve } from "#synth/curve.ts";

const { lfo, macro, modWheel, velocity } = SOURCES;

type Point = [x: number, y: number];

const BEAT = 480;
const DIVE = 24;
const KICK_DIVE: Point[] = [
  [0, 1],
  [6, 0.9],
  [11, 0.77],
  [18, 0.45],
  [26, 0.35],
  [36, 0.25],
  [46, 0.15],
  [60, 0.05],
  [90, 0],
];
const BASS_DIVE: Point[] = [
  [0, 1],
  [4, 0.95],
  [9, 0.57],
  [15, 0.49],
  [24, 0.15],
  [39, 0],
];
const PUSHED: Point[] = [
  [0, 0.06],
  [72, 0.08],
  [220, 0.21],
  [240, 0.36],
  [345, 0.29],
  [470, 0.22],
  [480, 0],
];

interface Layer {
  shape?: number;
  octave?: number;
  volume?: number;
  more?: Values;
  warp?: [name: string, amount: number];
  filter?: [type: string, cutoff: number, resonance?: number, drive?: number];
  opens?: number;
  envelope?: Point[];
}

export interface Rubber {
  kick?: number;
  bass?: number;
  isOnce?: boolean;
  isPoly?: boolean;
  slowness?: number;
  sustain?: number;
  octave?: number;
  knock?: [volume: number, semitones: number, length?: number];
  click?: number;
  clap?: number;
  layer?: Layer;
  second?: Pick<Layer, "shape" | "octave" | "volume" | "more" | "warp">;
  drive?: [mode: string, amount: number, wet: number];
  tone?: [high: number, gain: number];
  fx?: Effect[];
  release?: number;
  set?: Recipe["settings"];
  curves?: Record<number, Curve>;
  moves?: Modulations;
}

const trace = (points: Point[], total: number) => {
  const inside = points.filter(([x], i) => x <= total && x !== points[i + 1]?.[0]);
  const last = inside.at(-1)?.[1] ?? 0;

  return line(...inside.map(([x, y]): Point => [x / total, y]), [1, last]);
};
const from = (start: number, points: Point[]) => points.map(([x, y]): Point => [start + x, y]);
const slower = (points: Point[], slowness: number) =>
  points.map(([x, y]): Point => [x * slowness, y]);

export const rubber =
  (genre: string) =>
  (
    name: string,
    tags: string[],
    volume: number,
    {
      kick = 0,
      bass = 0,
      isOnce = false,
      isPoly = false,
      slowness = 1,
      sustain = 0.82,
      octave = 0.49,
      knock = [0, 39],
      click = 0,
      clap = 0,
      layer,
      second,
      drive = ["kSoftSat", 52, 69],
      tone = [2150, 2],
      fx = [],
      release = 0.05,
      set = {},
      curves = {},
      moves = [],
    }: Rubber,
  ): Recipe => {
    const snap = isOnce ? 0 : BEAT / 2;
    const total = BEAT;
    const hasLows = kick > 0 || bass > 0;
    const [knocks, height, ring = 48] = knock;
    const rate: Values = isOnce
      ? { kParamBeatSync: false, kParamRate: 1000 / BEAT, kParamMode: "Envelope" }
      : { kParamRate: bars(1 / 4) };
    const end = isOnce ? 400 : 236;
    const pitch: Point[] = [
      ...(kick > 0 ? slower(KICK_DIVE, slowness) : [[0, 0] as Point]),
      ...(bass > 0
        ? [
            ...(snap > 0 ? [[snap - 1, 0] as Point] : []),
            ...from(snap, slower(BASS_DIVE, slowness)),
          ]
        : []),
    ];
    const lows: Point[] = [
      [0, 0],
      ...(kick > 0
        ? ([
            [3, kick],
            [35, kick * 0.95],
            [110, kick * 0.66],
            [190, kick * 0.34],
            [222, 0],
          ] as Point[])
        : []),
      ...(bass > 0
        ? from(snap, [
            [0, 0],
            [4, bass],
            [50, bass],
            [100, bass * sustain],
            [end - 8, bass * sustain * (isOnce ? 0.6 : 1)],
            [end, 0],
          ])
        : []),
    ];
    const octaves: Point[] = [
      [0, 0],
      ...(bass > 0
        ? from(snap, [
            [0, 0],
            [5, octave],
            [60, octave * 0.77],
            [end - 10, octave * (isOnce ? 0.3 : 0.7)],
            [end, 0],
          ])
        : []),
    ];
    const strike = (level: number, length: number): Point[] => [
      [0, 0],
      [2, level],
      [length * 0.4, level * 0.4],
      [length, 0],
    ];
    const knocking: Point[] = [
      ...(kick > 0 || isOnce ? strike(knocks * (kick > 0 ? 0.86 : 1), ring) : [[0, 0] as Point]),
      ...(isOnce ? [] : [[snap - 1, 0] as Point, ...from(snap, strike(knocks, ring))]),
    ];
    const hiss = (at: number, level: number): Point[] =>
      from(at, [
        [0, 0],
        [1, level],
        [20, level * 0.35],
        [70, 0],
      ]);
    const noise: Point[] = isOnce
      ? hiss(0, click)
      : [
          ...(kick > 0 ? hiss(0, click * 1.4) : [[0, 0] as Point]),
          ...hiss(BEAT / 2, click),
          ...(clap > 0
            ? from(BEAT, [
                [0, 0],
                [1, clap],
                [60, clap * 0.5],
                [165, 0],
              ])
            : []),
          ...hiss(BEAT * 1.5, click),
        ];
    const tick: Values = { ...rate, kParamSmooth: 0 };
    const plain = (id: number, { shape = SAW, octave: at = 1, more = {}, warp }: Layer) => ({
      [`Oscillator ${id}`]: {
        kParamEnable: true,
        kParamVolume: 0,
        kParamOctave: at,
        ...more,
      },
      [`WTOsc ${id}`]: {
        kParamTablePos: shape,
        ...(shape === SINE ? { kParamRandomPhase: 0 } : {}),
        ...(warp ? { kParamWarpMenu: warp[0], kParamWarp: warp[1] } : {}),
      },
      [`RoutingSlot ${id}`]: { kParamRoutingDest: layer?.filter ? TO_FILTER : TO_MAIN },
    });
    const [type, cutoff, resonance = 0, push = 0] = layer?.filter ?? ["MgL12", 1];
    const space = fx.length + 2;

    return {
      name,
      tags: [genre, ...tags, ...(isOnce ? [] : ["125 BPM"])],
      macros: ["Open", "Room", "Bounce"],
      settings: {
        Global: { kParamMasterVolume: volume, ...(isPoly ? POLY : STACCATO) },
        "Env 0": { kParamAttack: 0, kParamSustain: 1, kParamRelease: release },
        ...(hasLows
          ? {
              "Oscillator 0": { kParamEnable: true, kParamVolume: 0, kParamOctave: 1 },
              "WTOsc 0": {
                kParamTablePos: SINE,
                kParamRandomPhase: 0,
                kParamWarpMenu: "kBendPos",
                kParamWarp: 0.07,
              },
              "RoutingSlot 0": { kParamRoutingDest: TO_MAIN },
              "Oscillator 4": { kParamEnable: true, kParamVolume: 0, kParamOctave: 0 },
              "RoutingSlot 4": { kParamRoutingDest: TO_MAIN },
              "LFO 0": { ...tick, kParamSmooth: 1 },
              "LFO 1": tick,
              "LFO 4": { ...tick, kParamSmooth: 2 },
            }
          : { "Oscillator 0": { kParamEnable: false } }),
        ...(second
          ? plain(1, second)
          : knocks > 0
            ? {
                "Oscillator 1": {
                  kParamEnable: true,
                  kParamVolume: 0,
                  kParamOctave: 0,
                  kParamCoarsePit: height,
                  kParamUnison: 3,
                  kParamDetune: 0.5,
                },
                "WTOsc 1": { kParamTablePos: TRIANGLE, kParamRandomPhase: 0 },
                "RoutingSlot 1": { kParamRoutingDest: TO_MAIN },
                "LFO 2": { ...tick, kParamSmooth: 1 },
              }
            : {}),
        ...(layer ? { ...plain(2, layer), "LFO 5": { ...rate, kParamSmooth: 3 } } : {}),
        ...(layer?.filter
          ? {
              "VoiceFilter 0": {
                kParamEnable: true,
                kParamType: type,
                kParamFreq: cutoff,
                kParamReso: resonance,
                kParamDrive: push,
              },
            }
          : {}),
        ...(click > 0 || clap > 0
          ? {
              "Oscillator 3": { kParamEnable: true, kParamVolume: 0 },
              "NoiseOsc 3": { kParamNoiseType: "White", kParamColor: 0.36 },
              "RoutingSlot 3": { kParamRoutingDest: TO_MAIN },
              "LFO 3": isOnce ? tick : { kParamRate: bars(1 / 2), kParamSmooth: 0 },
            }
          : {}),
        ...set,
      },
      curves: {
        0: trace(lows, total),
        1: trace(pitch, total),
        2: trace(knocking, total),
        3: trace(noise, isOnce ? total : BEAT * 2),
        4: trace(octaves, total),
        5: trace(layer?.envelope ?? PUSHED, total),
        ...curves,
      },
      effects: [
        ["FXDistortion", { kParamMode: drive[0], kParamDrive: drive[1], kParamWet: drive[2] }],
        ...fx,
        [
          "FXEQ",
          { kParamFreq1: 90, kParamGain1: -1.5, kParamFreq2: tone[0], kParamGain2: tone[1] },
        ],
        ["FXReverb", { kParamType: "kHall", kParamSize: 35, kParamWet: 0 }],
        TIGHT,
      ],
      modulations: [
        ...(hasLows
          ? ([
              [lfo, "Oscillator 4", "kParamVolume", 100],
              [lfo + 1, "Oscillator 4", "kParamCoarsePit", DIVE * SEMITONE],
              [lfo + 1, "Oscillator 0", "kParamCoarsePit", 8 * SEMITONE],
              [lfo + 4, "Oscillator 0", "kParamVolume", 100],
              [macro + 2, "Oscillator 4", "kParamCoarsePit", 6 * SEMITONE, lfo + 1],
            ] satisfies Modulations)
          : []),
        ...(second
          ? ([
              [lfo + 5, "Oscillator 1", "kParamVolume", (second.volume ?? 1) * 100],
            ] satisfies Modulations)
          : knocks > 0
            ? ([[lfo + 2, "Oscillator 1", "kParamVolume", 100]] satisfies Modulations)
            : []),
        ...(click > 0 || clap > 0
          ? ([[lfo + 3, "Oscillator 3", "kParamVolume", 100]] satisfies Modulations)
          : []),
        ...(layer
          ? ([
              [lfo + 5, "Oscillator 2", "kParamVolume", (layer.volume ?? 1) * 100],
              [macro + 2, "Oscillator 2", "kParamVolume", 60, lfo + 5],
            ] satisfies Modulations)
          : []),
        ...(layer?.filter
          ? ([
              [lfo + 5, "VoiceFilter 0", "kParamFreq", layer.opens ?? 32],
              [macro, "VoiceFilter 0", "kParamFreq", 25],
              [modWheel, "VoiceFilter 0", "kParamFreq", 20],
              [velocity, "VoiceFilter 0", "kParamFreq", 6],
            ] satisfies Modulations)
          : ([
              [macro, `FXEQ ${fx.length + 1}`, "kParamGain2", 25],
              [modWheel, `FXEQ ${fx.length + 1}`, "kParamGain2", 20],
            ] satisfies Modulations)),
        [macro + 1, `FXReverb ${space}`, "kParamWet", 45],
        ...moves,
      ],
    };
  };
