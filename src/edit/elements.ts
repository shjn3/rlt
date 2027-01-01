import type { LevelData, LockDefinition, RingDefinition, ShapeName } from '#game/levels/LevelData';
import { buildScene } from '../game/scene';
import type { Point } from '../view/camera';
import { across, fitLatches, seatLatch } from './sticks';

export type Selection =
    | { kind: 'ring'; index: number }
    | { kind: 'lock'; ring: number; index: number }
    | { kind: 'latch'; index: number }
    | { kind: 'marker'; index: number }
    | { kind: 'all' }
    /** Some elements, by id. Their locks and latches go with them. */
    | { kind: 'group'; ids: string[] }
    | null;

/** The ring skins by `skinId`, from 1. */
export const SKIN_NAMES = ['orange', 'cyan', 'green', 'blue', 'purple', 'red', 'dark green', 'dark blue'];

export const SHAPES: ShapeName[] = ['circle', 'arc', 'line', 'l-stick', 'u-stick', 'bezier'];
export const isStick = (shape: ShapeName) => shape === 'line' || shape === 'l-stick' || shape === 'u-stick';

const DEG = Math.PI / 180;
export const round = (value: number) => Math.round(value * 10) / 10;

export function freeId(level: LevelData, base: string): string {
    let id = base;
    for (let i = 2; level.rings.some(ring => ring.id === id); i++) id = base + '-' + i;
    return id;
}

/** New circles and arcs share a radius, the game's own default. */
const RADIUS = 180;
/** A new arc runs from 0° to 270°. */
const NEW_ARC = { startAngle: 0, sweepAngle: 270 };
/** What the game reads where an arc leaves these out. */
const ARC = { startAngle: 20, sweepAngle: 320 };

/** Gives a shape the values it is missing. */
function applyDefaults(ring: RingDefinition): void {
    const { shape } = ring;
    if (shape === 'circle' || shape === 'arc') ring.radiusX ??= RADIUS;
    if (shape === 'arc') {
        ring.startAngle ??= NEW_ARC.startAngle;
        ring.sweepAngle ??= NEW_ARC.sweepAngle;
    }
    if (isStick(shape)) ring.length ??= 360;
    if (shape === 'l-stick' || shape === 'u-stick') ring.legLength ??= 135;
    if (shape === 'bezier') {
        ring.curveStart ??= { x: -180, y: 0 };
        ring.control1 ??= { x: -90, y: 140 };
        ring.control2 ??= { x: 90, y: 140 };
        ring.curveEnd ??= { x: 180, y: 0 };
    }
}

export const hasStops = (shape: ShapeName) => shape === 'circle' || shape === 'arc';

/** Adds a stop pin where it lands on the band: a quarter turn apart on a circle, spread along an arc. */
export function addStop(ring: RingDefinition): void {
    const stops = ring.stops ??= [];
    const along = [0.5, 0.25, 0.75][stops.length % 3];
    const angle = ring.shape === 'circle' ? stops.length * 90 % 360
        : round((ring.startAngle ?? ARC.startAngle) + (ring.sweepAngle ?? ARC.sweepAngle) * along);
    stops.push({ angle });
}

/** Switches an element's shape, keeping what the new one shares with the old. */
export function changeShape(ring: RingDefinition, shape: ShapeName): void {
    ring.shape = shape;
    if (!hasStops(shape)) delete ring.stops;
    // A circle has no ends, so an arc made from it again starts from the defaults.
    if (shape === 'circle') {
        delete ring.startAngle;
        delete ring.sweepAngle;
    }
    applyDefaults(ring);
}

/** Adds an element with the values the campaign levels use. A stick gets the latch it must have. */
export function addRing(level: LevelData, shape: ShapeName): Selection {
    const ring: RingDefinition = {
        id: freeId(level, shape), shape, position: { x: 0, y: 0 }, angle: 0,
        rotationMode: 'drag', skinId: level.rings.length % SKIN_NAMES.length + 1, solid: true,
    };
    applyDefaults(ring);
    level.rings.push(ring);
    if (isStick(shape)) fitLatches(level, ring);
    return { kind: 'ring', index: level.rings.length - 1 };
}

export function addLatch(level: LevelData, targetId: string): Selection {
    const stick = level.rings.find(ring => ring.id === targetId)!;
    const pins = level.singleLatches ??= [];
    const others = pins.filter(pin => pin.targetId === targetId).length;
    const pin = { targetId, position: { x: stick.position.x - others * 70, y: stick.position.y }, angle: 0 };
    pins.push(pin);
    seatLatch(level, pin);
    return { kind: 'latch', index: pins.length - 1 };
}

/** The angle that points a lock's handle back at its owner. */
export function lockAngle(position: Point): number {
    return round(Math.atan2(-position.x, position.y) / DEG);
}

export function localToWorld(ring: RingDefinition, point: Point): Point {
    const a = (ring.angle ?? 0) * DEG;
    return {
        x: ring.position.x + point.x * Math.cos(a) - point.y * Math.sin(a),
        y: ring.position.y + point.x * Math.sin(a) + point.y * Math.cos(a),
    };
}

export function worldToLocal(ring: RingDefinition, point: Point): Point {
    const a = -(ring.angle ?? 0) * DEG;
    const x = point.x - ring.position.x, y = point.y - ring.position.y;
    return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
}

const isCurved = (ring: RingDefinition) => ring.shape === 'circle' || ring.shape === 'arc';

/** Whether the target sits within the owner's band, so the owner's lock reaches outward from it. */
export function isInside(owner: RingDefinition, target: RingDefinition): boolean {
    if (!isCurved(owner)) return false;
    const radius = owner.radiusX ?? RADIUS;
    const apart = Math.hypot(target.position.x - owner.position.x, target.position.y - owner.position.y);
    return apart < radius && (!isCurved(target) || (target.radiusX ?? RADIUS) < radius);
}

/** The angle of a lock at `position`: its handle runs from the target to the owner's band. */
export function handleAngle(owner: RingDefinition, target: RingDefinition | undefined, position: Point): number {
    if (target && isStick(target.shape)) {
        // Square on the stick wherever it sits, rather than aimed at the owner's centre.
        const handle = across(target, localToWorld(owner, position), owner.position);
        // The handle runs down the lock's own y axis; written from -180 to 180.
        const turned = (((handle + 90 - (owner.angle ?? 0)) % 360) + 360) % 360;
        return round(turned > 180 ? turned - 360 : turned);
    }
    if (!target || !isInside(owner, target)) return lockAngle(position);
    // Away from the middle of a round target, or else of the owner.
    const from = isCurved(target) ? worldToLocal(owner, target.position) : { x: 0, y: 0 };
    return lockAngle({ x: from.x - position.x, y: from.y - position.y });
}

/** Where a new lock sits on a target inside its owner: on the side nearest the owner's band. */
function innerSeat(owner: RingDefinition, target: RingDefinition): Point {
    if (!isCurved(target)) return { ...target.position };
    let dx = target.position.x - owner.position.x, dy = target.position.y - owner.position.y;
    if (Math.hypot(dx, dy) < 1) {
        // Both share a centre: the middle of the target's band.
        const middle = target.shape === 'arc'
            ? (target.startAngle ?? 20) + (target.sweepAngle ?? 320) / 2 + (target.angle ?? 0) : 90;
        dx = Math.cos(middle * DEG);
        dy = Math.sin(middle * DEG);
    }
    const scale = (target.radiusX ?? RADIUS) / Math.hypot(dx, dy);
    return { x: target.position.x + dx * scale, y: target.position.y + dy * scale };
}

/** How far a new lock keeps from a stick's latches, so the two do not sit on each other. */
const CLEAR = 70;

/** The point of a stick nearest `from`, clear of its latches where the stick has room. */
function onStick(level: LevelData, stick: RingDefinition, from: Point): Point {
    const built = buildScene({ version: 1, id: 'stick', mode: 'ring-release', rings: [stick] }).rings[0];
    const points = built.centerlines.flatMap(path => path.slice(1).flatMap((b, i) => {
        const a = path[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5));
        return Array.from({ length: steps + 1 }, (_, step) =>
            localToWorld(stick, { x: a.x + (b.x - a.x) * step / steps, y: a.y + (b.y - a.y) * step / steps }));
    }));
    const pins = (level.singleLatches ?? []).filter(pin => pin.targetId === stick.id);
    const free = points.filter(point =>
        pins.every(pin => Math.hypot(point.x - pin.position.x, point.y - pin.position.y) >= CLEAR));
    const away = (point: Point) => Math.hypot(point.x - from.x, point.y - from.y);
    return (free.length ? free : points).reduce((best, point) => away(point) < away(best) ? point : best);
}

export function addLock(level: LevelData, ownerIndex: number, targetId: string): Selection {
    const owner = level.rings[ownerIndex];
    const target = level.rings.find(ring => ring.id === targetId)!;
    // Start where the line from the target to the owner crosses the target's band.
    const dx = owner.position.x - target.position.x, dy = owner.position.y - target.position.y;
    const reach = (target.radiusX ?? RADIUS) / (Math.hypot(dx, dy) || 1);
    // A stick has no band to cross: the lock goes on the part of it nearest the owner.
    const local = worldToLocal(owner, isStick(target.shape) ? onStick(level, target, owner.position)
        : isInside(owner, target) ? innerSeat(owner, target)
        : { x: target.position.x + dx * reach, y: target.position.y + dy * reach });
    const position = { x: round(local.x), y: round(local.y) };
    const locks = owner.locks ??= [];
    locks.push({ targetId, position, angle: handleAngle(owner, target, position) });
    return { kind: 'lock', ring: raise(level, owner), index: locks.length - 1 };
}

/**
 * Paints an element, and so its locks, over the rest: the first in the list is painted last. Whatever
 * holds it goes above it, so those locks stay over their targets. Returns where the element ends up.
 */
function raise(level: LevelData, ring: RingDefinition): number {
    const top = [ring];
    for (let i = 0; i < top.length; i++) {
        top.push(...level.rings.filter(other => !top.includes(other)
            && other.locks?.some(lock => lock.targetId === top[i].id)));
    }
    top.reverse();
    level.rings = [...top, ...level.rings.filter(other => !top.includes(other))];
    return level.rings.indexOf(ring);
}

/** Moves an element, taking a stick's latches with it. */
export function moveRing(level: LevelData, index: number, x: number, y: number): void {
    const ring = level.rings[index];
    const dx = x - ring.position.x, dy = y - ring.position.y;
    ring.position = { x, y };
    for (const pin of level.singleLatches ?? []) {
        if (pin.targetId === ring.id) pin.position = { x: round(pin.position.x + dx), y: round(pin.position.y + dy) };
    }
}

/** Renaming an element keeps the locks and latches that point at it. */
export function renameRing(level: LevelData, index: number, id: string): void {
    const old = level.rings[index].id;
    if (!id || level.rings.some(ring => ring.id === id)) return;
    level.rings[index].id = id;
    const links: LockDefinition[] = [...level.singleLatches ?? [], ...level.rings.flatMap(ring => ring.locks ?? [])];
    for (const link of links) if (link.targetId === old) link.targetId = id;
}

export function remove(level: LevelData, selection: Selection): void {
    if (!selection) return;
    if (selection.kind === 'group') {
        for (const id of selection.ids) {
            const index = level.rings.findIndex(ring => ring.id === id);
            if (index >= 0) remove(level, { kind: 'ring', index });
        }
        return;
    }
    if (selection.kind === 'all') {
        level.rings = [];
        delete level.singleLatches;
        delete level.markers;
        return;
    }
    if (selection.kind === 'lock') {
        const owner = level.rings[selection.ring];
        owner.locks!.splice(selection.index, 1);
        if (!owner.locks!.length) delete owner.locks;
        return;
    }
    if (selection.kind === 'latch') level.singleLatches!.splice(selection.index, 1);
    else if (selection.kind === 'marker') level.markers!.splice(selection.index, 1);
    else {
        const [gone] = level.rings.splice(selection.index, 1);
        if (level.singleLatches) level.singleLatches = level.singleLatches.filter(pin => pin.targetId !== gone.id);
        for (const ring of level.rings) {
            if (!ring.locks) continue;
            ring.locks = ring.locks.filter(lock => lock.targetId !== gone.id);
            if (!ring.locks.length) delete ring.locks;
        }
    }
    if (level.singleLatches && !level.singleLatches.length) delete level.singleLatches;
    if (level.markers && !level.markers.length) delete level.markers;
}
