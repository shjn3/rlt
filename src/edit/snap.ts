import type { LevelData } from '#game/levels/LevelData';
import type { RingObject } from '#game/RingObject';
import { isRound, worldPoints } from '../check/validate';
import type { Scene } from '../game/scene';
import type { Point } from '../view/camera';
import { isInside, localToWorld, round } from './elements';

/** A line shown while something is caught by the magnet. */
export interface Guide { from: Point; to: Point }
export interface Snapped { point: Point; guides: Guide[] }

/** The points of an element that catch on others: its centre, and the two ends of an open band. */
export function anchors(ring: RingObject): Point[] {
    const points = worldPoints(ring, ring.bandPaths);
    const first = points[0], last = points[points.length - 1];
    const open = first && Math.hypot(first.x - last.x, first.y - last.y) > 1;
    return [{ x: ring.node.position.x, y: ring.node.position.y }, ...open ? [first, last] : []];
}

/** Everything that stays still while `moving` is dragged. */
export function targets(level: LevelData, scene: Scene, moving?: string): Point[] {
    return [
        { x: 0, y: 0 },
        ...scene.rings.filter(ring => ring.objectId !== moving).flatMap(anchors),
        ...(level.singleLatches ?? []).filter(pin => pin.targetId !== moving).map(pin => pin.position),
        ...level.markers ?? [],
    ];
}

/**
 * Where the pointer's element should go. `own` are its anchors relative to `point`, centre first.
 * An anchor landing on a target wins; otherwise the centre lines up per axis, else it takes the grid.
 */
export function magnet(point: Point, own: Point[], others: Point[], reach: number, grid: number): Snapped {
    let best = reach, snapped: Snapped | null = null;
    for (const offset of own) {
        for (const target of others) {
            const distance = Math.hypot(point.x + offset.x - target.x, point.y + offset.y - target.y);
            if (distance >= best) continue;
            best = distance;
            const result = { x: round(target.x - offset.x), y: round(target.y - offset.y) };
            const at = { x: target.x, y: target.y };
            snapped = { point: result, guides: [{ from: at, to: at }] };
        }
    }
    if (snapped) return snapped;
    const result = onGrid(point, grid);
    const guides: Guide[] = [];
    for (const axis of ['x', 'y'] as const) {
        let nearest = reach, match: Point | null = null;
        for (const target of others) {
            const distance = Math.abs(point[axis] - target[axis]);
            if (distance < nearest) { nearest = distance; match = target; }
        }
        if (!match) continue;
        result[axis] = round(match[axis]);
        guides.push({ from: { x: match.x, y: match.y }, to: result });
    }
    return { point: result, guides };
}

/**
 * For a dragged ring: the position nearest `wanted` that seats a lock squarely on a band,
 * whether the ring is the one a lock holds or the one that carries it.
 */
export function contact(wanted: Point, level: LevelData, scene: Scene, index: number, reach: number): Snapped | null {
    const moving = level.rings[index];
    let best = reach, snapped: Snapped | null = null;
    for (const owner of level.rings) {
        for (const lock of owner.locks ?? []) {
            const carried = owner === moving;
            if (!carried && lock.targetId !== moving.id) continue;
            const band = scene.rings.find(ring => ring.objectId === (carried ? lock.targetId : moving.id));
            const length = Math.hypot(lock.position.x, lock.position.y);
            const held = level.rings.find(ring => ring.id === lock.targetId);
            if (!band || !isRound(band) || !length || (held && isInside(owner, held))) continue;
            const at = localToWorld(owner, lock.position);
            // From the owner's centre out to the lock, as a unit vector.
            const n = { x: (at.x - owner.position.x) / length, y: (at.y - owner.position.y) / length };
            // The target's centre lies beyond the lock, one radius further along that line.
            const gap = band.radiusX + length;
            const centre = carried ? band.node.position : owner.position;
            const sign = carried ? -1 : 1;
            const goal = { x: centre.x + sign * gap * n.x, y: centre.y + sign * gap * n.y };
            const distance = Math.hypot(wanted.x - goal.x, wanted.y - goal.y);
            if (distance >= best) continue;
            best = distance;
            const point = { x: round(goal.x), y: round(goal.y) };
            const lockAt = carried ? { x: point.x + length * n.x, y: point.y + length * n.y } : at;
            snapped = { point, guides: [{ from: carried ? band.node.position : point, to: lockAt }] };
        }
    }
    return snapped;
}

/** For a dragged lock: the one place on a round target where its band crosses the lock squarely. */
export function seat(point: Point, owner: Point, target: RingObject, reach: number): Snapped | null {
    const caught = onBand(point, target, reach);
    if (!caught) return caught;
    if (!isRound(target)) return squareOn(point, owner, target, reach) ?? caught;
    const centre = target.node.position;
    const distance = Math.hypot(owner.x - centre.x, owner.y - centre.y);
    if (!distance) return caught;
    const scale = target.radiusX / distance;
    const at = {
        x: round(centre.x + (owner.x - centre.x) * scale),
        y: round(centre.y + (owner.y - centre.y) * scale),
    };
    return { point: at, guides: [{ from: centre, to: at }] };
}

/** The place on a stick's straight edge level with the owner's centre, when the pointer is near it. */
function squareOn(point: Point, owner: Point, target: RingObject, reach: number): Snapped | null {
    const path = worldPoints(target, target.bandPaths);
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        const vx = b.x - a.x, vy = b.y - a.y, length = vx * vx + vy * vy;
        // The short pieces of a bend are no place for a lock.
        if (length < 400) continue;
        const t = ((owner.x - a.x) * vx + (owner.y - a.y) * vy) / length;
        if (t < 0 || t > 1) continue;
        const at = { x: round(a.x + vx * t), y: round(a.y + vy * t) };
        if (Math.hypot(point.x - at.x, point.y - at.y) < reach) return { point: at, guides: [{ from: owner, to: at }] };
    }
    return null;
}

/** Catches the point on an element's band, for locks and latches. */
export function onBand(point: Point, ring: RingObject, reach: number): Snapped | null {
    let best = reach, found: Point | null = null;
    const transformed = worldPoints(ring, ring.bandPaths);
    for (let i = 1; i < transformed.length; i++) {
        const a = transformed[i - 1], b = transformed[i];
        const vx = b.x - a.x, vy = b.y - a.y, length = vx * vx + vy * vy;
        if (!length) continue;
        const t = Math.max(0, Math.min(1, ((point.x - a.x) * vx + (point.y - a.y) * vy) / length));
        const x = a.x + vx * t, y = a.y + vy * t;
        const distance = Math.hypot(point.x - x, point.y - y);
        if (distance < best) { best = distance; found = { x: round(x), y: round(y) }; }
    }
    return found ? { point: found, guides: [{ from: found, to: found }] } : null;
}

export function onGrid(point: Point, grid: number): Point {
    const step = grid || 0.1;
    return { x: round(Math.round(point.x / step) * step), y: round(Math.round(point.y / step) * step) };
}
