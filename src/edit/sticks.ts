import type { LevelData, LockDefinition, PointData, RingDefinition } from '#game/levels/LevelData';
import type { RingObject } from '#game/RingObject';
import { buildScene } from '../game/scene';
import type { Point } from '../view/camera';
import { localToWorld, round, worldToLocal } from './elements';

/**
 * Latches ride the straight edges of a stick and slide along the edge they are pinned on.
 * A stick may be turned to any angle; its latches turn with it.
 */

const turn = (degrees: number) => round(((degrees % 360) + 360) % 360) % 360;
/** Whether two slide angles lie on one line, either way round. */
const parallel = (a: number, b: number) => Math.abs(Math.sin((a - b) * Math.PI / 180)) < 0.02;
const latchesOn = (level: LevelData, id: string) => (level.singleLatches ?? []).filter(pin => pin.targetId === id);

/** A straight piece of a stick in its own coordinates, and the slide angle of a latch on it. */
interface Edge { a: Point; b: Point; axis: 0 | 270 }

function edges(built: RingObject): Edge[] {
    const found: Edge[] = [];
    for (const path of built.centerlines) {
        for (let i = 1; i < path.length; i++) {
            const a = path[i - 1], b = path[i];
            if (Math.hypot(b.x - a.x, b.y - a.y) < 0.01) continue;
            if (Math.abs(a.y - b.y) < 0.01) found.push({ a, b, axis: 0 });
            else if (Math.abs(a.x - b.x) < 0.01) found.push({ a, b, axis: 270 });
        }
    }
    return found;
}

function nearest(point: Point, list: Edge[]): { at: Point; edge: Edge; distance: number } | null {
    let best: { at: Point; edge: Edge; distance: number } | null = null;
    for (const edge of list) {
        const { a, b } = edge;
        const vx = b.x - a.x, vy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((point.x - a.x) * vx + (point.y - a.y) * vy) / (vx * vx + vy * vy)));
        const at = { x: a.x + vx * t, y: a.y + vy * t };
        const distance = Math.hypot(point.x - at.x, point.y - at.y);
        if (!best || distance < best.distance) best = { at, edge, distance };
    }
    return best;
}

const builtStick = (stick: RingDefinition) =>
    buildScene({ version: 1, id: 'stick', mode: 'ring-release', rings: [stick] }).rings[0];

/** Moves a latch to the point of its stick nearest `wanted`, turned to slide along that edge. */
export function seatLatch(level: LevelData, pin: LockDefinition, wanted: Point = pin.position): void {
    const stick = level.rings.find(ring => ring.id === pin.targetId);
    if (!stick) return;
    const angle = stick.angle ?? 0;
    let list = edges(builtStick(stick));
    // A U-stick slides along its legs. Latches sharing a stick must share a direction.
    const other = latchesOn(level, stick.id).find(item => item !== pin);
    if (stick.shape === 'u-stick') list = list.filter(edge => edge.axis === 270);
    else if (other) list = list.filter(edge => parallel(angle + edge.axis, other.angle));
    const hit = nearest(worldToLocal(stick, wanted), list);
    if (!hit) return;
    const world = localToWorld(stick, hit.at);
    pin.position = { x: round(world.x), y: round(world.y) };
    pin.angle = other ? other.angle : turn(angle + hit.edge.axis);
}

/**
 * The magnet for a latch already seated on its stick: catches the middle and ends of its edge, and lines
 * up with `others` along the way it slides. Returns the spot and what it caught, or null.
 */
export function latchStop(stick: RingDefinition, pin: LockDefinition, others: Point[], reach: number):
    { point: Point; from: Point } | null {
    const hit = nearest(worldToLocal(stick, pin.position), edges(builtStick(stick)));
    if (!hit) return null;
    const { at, edge: { a, b, axis } } = hit;
    const along = axis === 0 ? 'x' : 'y';
    const low = Math.min(a[along], b[along]), high = Math.max(a[along], b[along]);
    const spots = [a, b, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }].map(spot => ({ value: spot[along], mark: spot }))
        .concat(others.map(other => {
            const mark = worldToLocal(stick, other);
            return { value: mark[along], mark };
        }));
    let best = reach, found: { point: Point; from: Point } | null = null;
    for (const { value, mark } of spots) {
        const distance = Math.abs(value - at[along]);
        if (distance >= best || value < low - 0.1 || value > high + 0.1) continue;
        best = distance;
        const world = localToWorld(stick, { ...at, [along]: value });
        found = { point: { x: round(world.x), y: round(world.y) }, from: localToWorld(stick, mark) };
    }
    return found;
}

/** Whether a latch lies along the edge it is on. */
export function isAlong(stick: RingDefinition, built: RingObject, pin: LockDefinition): boolean {
    const hit = nearest(worldToLocal(stick, pin.position), edges(built));
    return !!hit && parallel((stick.angle ?? 0) + hit.edge.axis, pin.angle);
}

/** Turns a stick, taking its latches round with it. */
export function turnStick(level: LevelData, stick: RingDefinition, angle: number): void {
    const delta = angle - (stick.angle ?? 0);
    stick.angle = angle;
    const radians = delta * Math.PI / 180;
    const c = Math.cos(radians), s = Math.sin(radians);
    for (const pin of latchesOn(level, stick.id)) {
        const x = pin.position.x - stick.position.x, y = pin.position.y - stick.position.y;
        pin.position = {
            x: round(stick.position.x + x * c - y * s),
            y: round(stick.position.y + x * s + y * c),
        };
        pin.angle = turn(pin.angle + delta);
    }
}

/** Where a new stick's latches go: one on each leg of a U, otherwise one at its middle. */
function defaultSpots(stick: RingDefinition): PointData[] {
    if (stick.shape !== 'u-stick') return [{ x: 0, y: 0 }];
    const half = (stick.length ?? 360) / 2, up = (stick.legLength ?? 120) * 2 / 3;
    return [{ x: -half, y: up }, { x: half, y: up }];
}

/** Gives a stick the latches a new one has, replacing any it had. */
export function fitLatches(level: LevelData, stick: RingDefinition): void {
    const pins = (level.singleLatches ?? []).filter(pin => pin.targetId !== stick.id);
    const axis = stick.shape === 'u-stick' ? 270 : 0;
    for (const spot of defaultSpots(stick)) {
        pins.push({ targetId: stick.id, position: localToWorld(stick, spot), angle: turn((stick.angle ?? 0) + axis) });
    }
    level.singleLatches = pins;
    for (const pin of latchesOn(level, stick.id)) seatLatch(level, pin);
}
