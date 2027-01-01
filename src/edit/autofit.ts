import type { LevelData, PointData, RingDefinition } from '#game/levels/LevelData';
import { solve } from '../check/solve';
import { validate } from '../check/validate';
import { buildScene } from '../game/scene';
import { round } from './elements';
import { bounds, centerOf, moveLevel, scaleRing } from './scale';

/** What was done to a level to make it work: gaps between element centres and element sizes, 1 being as drawn. */
export interface Fit { level: LevelData; spacing: number; size: number }

const STEP = 0.05;
const range = (low: number, high: number) =>
    Array.from({ length: Math.round((high - low) / STEP) + 1 }, (_, i) => round(low + i * STEP));
/** Every pair to try, the smallest change first. */
const TRIES = range(0.7, 2.6).flatMap(spacing => range(0.5, 2).map(size => ({ spacing, size })))
    .sort((a, b) => cost(a) - cost(b));

function cost({ spacing, size }: { spacing: number; size: number }): number {
    return Math.log(spacing) ** 2 + Math.log(size) ** 2;
}

/** Nothing reported at all: no broken lock, no overlap, nothing off the screen. */
const clean = (level: LevelData, number: number) =>
    !validate(level, number).some(issue => issue.severity === 'error' || /overlap|outside the screen/.test(issue.message));

/**
 * The level with its elements spread and resized. A lock or latch stays on the same spot of what it holds,
 * so the angles, and with them the puzzle, are unchanged.
 */
export function adjust(source: LevelData, spacing: number, size: number): LevelData {
    const level = structuredClone(source);
    const before = new Map(source.rings.map(ring => [ring.id, ring]));
    const spread = ({ x, y }: PointData) => ({ x: round(x * spacing), y: round(y * spacing) });
    /** A point on an element keeps its place on it. */
    const carried = (point: PointData, ring: RingDefinition) => {
        const at = spread(ring.position);
        return { x: at.x + (point.x - ring.position.x) * size, y: at.y + (point.y - ring.position.y) * size };
    };
    level.rings.forEach((ring, index) => {
        const owner = source.rings[index];
        const angle = (owner.angle ?? 0) * Math.PI / 180;
        const c = Math.cos(angle), s = Math.sin(angle);
        scaleRing(ring, size);
        ring.position = spread(ring.position);
        for (const lock of ring.locks ?? []) {
            const { x, y } = lock.position;
            const world = carried({ x: owner.position.x + x * c - y * s, y: owner.position.y + x * s + y * c },
                before.get(lock.targetId)!);
            const dx = world.x - ring.position.x, dy = world.y - ring.position.y;
            lock.position = { x: round(dx * c + dy * s), y: round(dy * c - dx * s) };
        }
    });
    for (const pin of level.singleLatches ?? []) {
        const { x, y } = carried(pin.position, before.get(pin.targetId)!);
        pin.position = { x: round(x), y: round(y) };
    }
    if (level.markers) level.markers = level.markers.map(spread);
    // Spreading can push one side off the screen while the other has room.
    const box = bounds(level, buildScene(level));
    if (box) {
        const { x, y } = centerOf(box);
        moveLevel(level, -x, -y);
    }
    return level;
}

/**
 * Looks for the smallest change of spacing and size that leaves the level free of conflicts and solvable.
 * The level as it is counts, unmoved. Null when nothing tried works in time.
 */
export function autoFit(source: LevelData, number: number, millis = 60000): Fit | null {
    const began = Date.now();
    if (clean(source, number) && solve(source).solved) return { level: source, spacing: 1, size: 1 };
    for (const { spacing, size } of TRIES) {
        const left = millis - (Date.now() - began);
        if (left <= 0) break;
        const level = adjust(source, spacing, size);
        if (clean(level, number) && solve(level, Math.min(3000, left)).solved) return { level, spacing, size };
    }
    return null;
}
