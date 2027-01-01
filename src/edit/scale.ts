import { GameSettings } from '#game/config/GameSettings';
import type { LevelData, PointData, RingDefinition } from '#game/levels/LevelData';
import { worldPoints } from '../check/validate';
import type { Scene } from '../game/scene';
import { isStick, round } from './elements';

/** Moving and resizing several elements at once. Without `ids` it is the whole level, markers included. */

export interface Box { left: number; right: number; bottom: number; top: number }

const pinsOf = (level: LevelData, ids?: Set<string>) =>
    (level.singleLatches ?? []).filter(pin => !ids || ids.has(pin.targetId));

/** The smallest box around the chosen elements, or null when there are none. */
export function bounds(level: LevelData, scene: Scene, ids?: Set<string>): Box | null {
    const box: Box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
    const add = ({ x, y }: PointData, pad: number) => {
        box.left = Math.min(box.left, x - pad);
        box.right = Math.max(box.right, x + pad);
        box.bottom = Math.min(box.bottom, y - pad);
        box.top = Math.max(box.top, y + pad);
    };
    for (const ring of scene.rings) {
        if (!ids || ids.has(ring.objectId)) for (const point of worldPoints(ring)) add(point, ring.thickness / 2);
    }
    for (const pin of pinsOf(level, ids)) add(pin.position, 0);
    for (const marker of ids ? [] : level.markers ?? []) add(marker, 0);
    return box.left <= box.right ? box : null;
}

export const centerOf = (box: Box): PointData =>
    ({ x: round((box.left + box.right) / 2), y: round((box.bottom + box.top) / 2) });

/** Sizes left out of a level take the game's defaults, so they are written before scaling. */
export function scaleRing(ring: RingDefinition, factor: number): void {
    const size = (value: number) => round(value * factor);
    const point = ({ x, y }: PointData) => ({ x: size(x), y: size(y) });
    const { shape } = ring;
    if (shape === 'circle' || shape === 'arc') {
        ring.radiusX = size(ring.radiusX ?? 180);
        if (ring.radiusY !== undefined) ring.radiusY = size(ring.radiusY);
    }
    if (isStick(shape)) ring.length = size(ring.length ?? 360);
    if (shape === 'l-stick' || shape === 'u-stick') {
        ring.legLength = size(ring.legLength ?? 120);
        ring.bendRadius = size(ring.bendRadius ?? 44);
        if (ring.rightLegLength !== undefined) ring.rightLegLength = size(ring.rightLegLength);
    }
    if (shape === 'bezier') {
        ring.curveStart = point(ring.curveStart ?? { x: -180, y: 0 });
        ring.control1 = point(ring.control1 ?? { x: -90, y: 140 });
        ring.control2 = point(ring.control2 ?? { x: 90, y: 140 });
        ring.curveEnd = point(ring.curveEnd ?? { x: 180, y: 0 });
    }
    for (const stop of ring.stops ?? []) stop.length = size(stop.length ?? GameSettings.ring.stopLength);
    for (const segment of ring.segments ?? []) {
        for (const key of ['center', 'start', 'end', 'control1', 'control2'] as const) {
            if (segment[key]) segment[key] = point(segment[key]);
        }
        if (segment.radiusX !== undefined) segment.radiusX = size(segment.radiusX);
        if (segment.radiusY !== undefined) segment.radiusY = size(segment.radiusY);
    }
}

/** Moves the chosen positions through `map`. */
function place(level: LevelData, map: (point: PointData) => PointData, ids?: Set<string>): void {
    for (const ring of level.rings) if (!ids || ids.has(ring.id)) ring.position = map(ring.position);
    for (const pin of pinsOf(level, ids)) pin.position = map(pin.position);
    if (!ids && level.markers) level.markers = level.markers.map(map);
}

/** Resizes the chosen elements about `center`. Band thickness is the game's, and stays. */
export function scaleLevel(level: LevelData, factor: number, center: PointData, ids?: Set<string>): void {
    for (const ring of level.rings) {
        if (ids && !ids.has(ring.id)) continue;
        scaleRing(ring, factor);
        const stays = ring.position.x === center.x && ring.position.y === center.y;
        for (const lock of ring.locks ?? []) {
            // Its owner stays put, so a lock on something not being resized is still on that band.
            if (stays && ids && !ids.has(lock.targetId)) continue;
            lock.position = { x: round(lock.position.x * factor), y: round(lock.position.y * factor) };
        }
    }
    place(level, ({ x, y }) => ({
        x: round(center.x + (x - center.x) * factor),
        y: round(center.y + (y - center.y) * factor),
    }), ids);
}

export function moveLevel(level: LevelData, dx: number, dy: number, ids?: Set<string>): void {
    place(level, ({ x, y }) => ({ x: round(x + dx), y: round(y + dy) }), ids);
}
