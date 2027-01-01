import { UITransform, Vec2, Vec3 } from 'cc';
import type { LevelData, LockDefinition, RingDefinition } from '#game/levels/LevelData';
import { parseLevelData } from '#game/levels/LevelParser';
import { RingShape, type RingObject } from '#game/RingObject';
import { isInside, isStick, type Selection } from '../edit/elements';
import { across, isAlong } from '../edit/sticks';
import { buildScene, type Scene } from '../game/scene';
import { DESIGN } from '../view/camera';
import { solve, type Solution } from './solve';

/** How far a lock may sit from the middle of its target's band. The campaign locks are exactly on it. */
const OFF_BAND = 3;

/** The most a band may slant through a lock, in degrees. The campaign locks are all square. */
const MAX_SKEW = 3;

export interface Issue {
    /** An error stops saving: the level would not load, or would look or play broken. */
    severity: 'error' | 'warning';
    message: string;
    selection?: Selection;
    /** Every element the board outlines. */
    marks: Selection[];
}

/** The fast checks, run after every change. */
export function validate(level: LevelData, number: number): Issue[] {
    const issues: Issue[] = [];
    const add = (severity: Issue['severity'], message: string, marks: Selection[]) =>
        issues.push({ severity, message, selection: marks[0], marks });
    const error = (message: string, ...marks: Selection[]) => add('error', message, marks);
    const warn = (message: string, ...marks: Selection[]) => add('warning', message, marks);
    if (!level.rings.length) error('The level has no elements.');
    level.rings.forEach((ring, index) => {
        // It slides on its latch pin, or without one through the ring lock that holds it.
        if (isStick(ring.shape) && !level.singleLatches?.some(pin => pin.targetId === ring.id)
            && !level.rings.some(owner => owner.locks?.some(lock => lock.targetId === ring.id))) {
            error(`Stick "${ring.id}" needs a latch, or a lock from a ring.`, { kind: 'ring', index });
        }
    });
    try {
        // The game adds the chapter on load, which turns on the campaign checks.
        parseLevelData({ ...structuredClone(level), chapter: number });
    } catch (caught) {
        const message = caught instanceof Error ? caught.message : String(caught);
        if (message.startsWith('Single latch') || message.startsWith('Latches on one stick')) {
            error(message, ...badLatches(level));
        } else if (!message.startsWith('Missing slide axis')) {
            error(message, ...named(level, message));
        }
    }
    if (issues.length) return issues;

    const scene = buildScene(level);
    const built = (id: string) => scene.rings.find(ring => ring.objectId === id)!;
    level.rings.forEach((ring, index) => {
        const selection: Selection = { kind: 'ring', index };
        if (offScreen(built(ring.id))) warn(`"${ring.id}" reaches outside the screen.`, selection);
        for (let other = index + 1; other < level.rings.length; other++) {
            const id = level.rings[other].id;
            if (overlap(built(ring.id), built(id))) {
                warn(`"${ring.id}" and "${id}" overlap at the start.`, selection, { kind: 'ring', index: other });
            }
        }
        for (const stop of ring.stops ?? []) {
            const along = (((stop.angle - (ring.startAngle ?? 20)) % 360) + 360) % 360;
            if (ring.shape === 'arc' && along > (ring.sweepAngle ?? 320)) {
                error(`The stop at ${stop.angle}° on "${ring.id}" is in its gap, off the band.`, selection);
            }
        }
        (ring.locks ?? []).forEach((lock, i) => {
            const world = built(ring.id).node.getComponent(UITransform)!
                .convertToWorldSpaceAR(new Vec3(lock.position.x, lock.position.y));
            const target = built(lock.targetId);
            const at: Selection = { kind: 'lock', ring: index, index: i };
            // An owner inside its target reaches outward to it, so its handle points the other way.
            const aim = level.rings.find(item => item.id === lock.targetId)!;
            const held: Selection = { kind: 'ring', index: level.rings.findIndex(item => item.id === lock.targetId) };
            if (!holds(target, world)) {
                error(`The lock on "${ring.id}" is not on "${lock.targetId}", so it holds nothing.`, at, held);
            } else if (floats(target, world)) {
                // The game only reads the direction from the target's centre: it plays, but looks broken.
                error(`The lock on "${ring.id}" is off the band of "${lock.targetId}".`, at, held);
            } else if (slanted(aim, world, (ring.angle ?? 0) + lock.angle)) {
                error(`The lock on "${ring.id}" is not square on "${lock.targetId}". Drag it to straighten it.`, at, held);
            } else if (skew(target, world, (ring.angle ?? 0) + lock.angle + (isInside(aim, ring) ? 180 : 0)) > MAX_SKEW) {
                error(`"${lock.targetId}" crosses the lock on "${ring.id}" at a slant. `
                    + 'Its centre must be in line with the lock\'s handle.', at, held);
            }
        });
        if (!linked(level, ring.id)) warn(`"${ring.id}" has no lock or latch: it breaks on the first touch.`, selection);
    });
    (level.singleLatches ?? []).forEach((pin, index) => {
        const stick = level.rings.find(item => item.id === pin.targetId)!;
        if (!isAlong(stick, built(pin.targetId), pin)) {
            error(`A latch on "${pin.targetId}" sits across its edge. Drag it to line it up.`,
                { kind: 'latch', index }, { kind: 'ring', index: level.rings.indexOf(stick) });
        }
        if (!holds(built(pin.targetId), new Vec3(pin.position.x, pin.position.y))) {
            error(`A latch is not on "${pin.targetId}", so it holds nothing.`, { kind: 'latch', index },
                { kind: 'ring', index: level.rings.findIndex(item => item.id === pin.targetId) });
        }
    });
    return issues;
}

/** The fast checks, then a search for moves that clear the level, handed to `solved`. */
export function fullCheck(level: LevelData, number: number, solved?: (solution: Solution) => void): Issue[] {
    const issues = validate(level, number);
    if (issues.some(issue => issue.severity === 'error')) return issues;
    if (level.mode !== 'ring-release') {
        issues.push({ severity: 'warning', message: 'Ball levels cannot be played here.', marks: [] });
        return issues;
    }
    const solution = solve(level);
    solved?.(solution);
    const { left } = solution;
    if (!solution.solved) {
        issues.push({
            severity: 'warning',
            marks: level.rings.flatMap((ring, index): Selection[] => left.includes(ring.id) ? [{ kind: 'ring', index }] : []),
            message: `No solution found${solution.gaveUp ? ' before the search limit' : ''}: ${left.join(', ')} `
                + 'stayed held. Playtest it to make sure it can be done.',
        });
    }
    return issues;
}

/** The elements a parser message names. */
function named(level: LevelData, message: string): Selection[] {
    const words = message.split(/\s+/);
    return level.rings.flatMap((ring, index): Selection[] => words.includes(ring.id) ? [{ kind: 'ring', index }] : []);
}

/** Latches off a stick, at an odd angle, or disagreeing with the first one on the same stick. */
function badLatches(level: LevelData): Selection[] {
    const pins = level.singleLatches ?? [];
    return pins.flatMap((pin, index): Selection[] => {
        const stick = level.rings.find(ring => ring.id === pin.targetId);
        const first = pins.find(other => other.targetId === pin.targetId)!;
        const valid = stick && isStick(stick.shape) && pin.angle % 90 === 0 && (pin.angle - first.angle) % 360 === 0;
        return valid ? [] : [{ kind: 'latch', index }];
    });
}

function linked(level: LevelData, id: string): boolean {
    const links: LockDefinition[] = [...level.singleLatches ?? [], ...level.rings.flatMap(ring => ring.locks ?? [])];
    return links.some(link => link.targetId === id) || !!level.rings.find(ring => ring.id === id)?.locks?.length;
}

/** Whether a lock at this point keeps the target in place: the same test the game releases by. */
function holds(target: RingObject, world: Vec3): boolean {
    const local = target.node.getComponent(UITransform)!.convertToNodeSpaceAR(world);
    const sample = new Vec2(local.x, local.y);
    if (target.shapeType === RingShape.Circle || target.shapeType === RingShape.Arc) {
        const radius = Math.hypot(local.x / target.radiusX, local.y / target.radiusY);
        if (radius < 0.001) return true;
        sample.multiplyScalar(1 / radius);
    }
    return target.distanceToSolidLocal(sample) < 12;
}

/** A circle or arc lock drawn clear of the band it holds. */
function floats(target: RingObject, world: Vec3): boolean {
    if (target.shapeType !== RingShape.Circle && target.shapeType !== RingShape.Arc) return false;
    const local = target.node.getComponent(UITransform)!.convertToNodeSpaceAR(world);
    const radius = Math.hypot(local.x / target.radiusX, local.y / target.radiusY);
    return Math.abs(radius - 1) * Math.min(target.radiusX, target.radiusY) > OFF_BAND;
}

/** A lock on a stick whose handle does not run straight across the edge under it. */
function slanted(target: RingDefinition, world: Vec3, lockWorldAngle: number): boolean {
    if (!isStick(target.shape)) return false;
    const off = (lockWorldAngle - 90 - across(target, world, world)) * Math.PI / 180;
    // Either way across will do.
    return Math.abs(Math.sin(off)) > Math.sin(MAX_SKEW * Math.PI / 180);
}

/** The angle between a lock's handle and the radius of the band it holds. */
function skew(target: RingObject, world: Vec3, lockWorldAngle: number): number {
    if (!isRound(target)) return 0;
    const radial = Math.atan2(world.y - target.node.position.y, world.x - target.node.position.x);
    // The handle runs down the lock's own y axis.
    const handle = (lockWorldAngle - 90) * Math.PI / 180;
    return Math.abs(Math.atan2(Math.sin(radial - handle), Math.cos(radial - handle))) * 180 / Math.PI;
}

/** A true circle or arc, where the square crossing is along a radius. */
export function isRound(ring: RingObject): boolean {
    return (ring.shapeType === RingShape.Circle || ring.shapeType === RingShape.Arc) && ring.radiusX === ring.radiusY;
}

/** The centre lines in level coordinates: the band and stops, unless given fewer. */
export function worldPoints(ring: RingObject, paths = ring.centerlines): Vec3[] {
    const transform = ring.node.getComponent(UITransform)!;
    return paths.flat().map(point => transform.convertToWorldSpaceAR(new Vec3(point.x, point.y)));
}

function offScreen(ring: RingObject): boolean {
    const half = ring.thickness / 2;
    return worldPoints(ring).some(point =>
        Math.abs(point.x) + half > DESIGN.width / 2 || Math.abs(point.y) + half > DESIGN.height / 2);
}

function overlap(a: RingObject, b: RingObject): boolean {
    if (!a.solid || !b.solid) return false;
    return worldPoints(a).some(point => b.distanceTo(point) < a.thickness / 2 - 2);
}
