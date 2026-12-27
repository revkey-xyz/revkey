import type { Pose } from "./keyring";

/** Where the key ring stands in each chapter. x and y are shares of half the screen; the copy is on the other side. */
const at = (x: number, y: number, size: number, tilt: number, turn: number, roll = 0, glow = 0.25): Pose => ({ x, y, size, tilt, turn, roll, glow });

export const STORY = {
  wide: [at(0, 0.44, 1, 0.05, -0.35), at(-0.72, 0.3, 0.94, 0.1, 0.65, 0.12), at(0.52, 0.32, 1.25, 0.05, -0.6), at(-0.05, 0.85, 3.1, 0.12, 0.35, 0.1, 0.4), at(-0.5, 0.34, 1.3, 0.05, 0.5), at(0, 0.52, 0.95, 0.35, 0, 0, 1.1)],
  tall: [at(0, 0.42, 0.72, 0.05, -0.35), at(-0.55, 0.36, 0.56, 0.1, 0.6), at(0.05, 0.5, 0.72, 0.05, -0.6), at(-0.1, 0.8, 1.7, 0.1, 0.35, 0.1, 0.4), at(0, 0.5, 0.75, 0.05, 0.5), at(0, 0.5, 0.62, 0.35, 0, 0, 1.1)],
};
export const FINALE = { wide: [at(0, 0.4, 1.75, 0.05, 0.3, 0, 0.7)], tall: [at(0, 0.36, 0.9, 0.05, 0.3, 0, 0.7)] };
/** Inner pages: copy on the right, ring on the left. */
export const INNER = { wide: [at(-0.6, 0.36, 1.18, 0.05, 0.45, 0.06, 0.45)], tall: [at(0.05, 0.5, 0.78, 0.05, 0.4, 0, 0.45)] };
export const PANEL = { wide: [at(0, 0.4, 1.35, 0.05, 0.4, 0, 0.5)], tall: [at(0, 0.4, 1.1, 0.05, 0.4, 0, 0.5)] };
