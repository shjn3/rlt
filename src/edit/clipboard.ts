import type { LevelData, LockDefinition, PointData, RingDefinition } from '#game/levels/LevelData';
import { freeId, isStick, lockAngle, round, type Selection } from './elements';
import { seatLatch } from './sticks';

/** A copy of one element, independent of the level it came from. */
export type Clip =
    | { kind: 'ring'; ring: RingDefinition; latches: LockDefinition[] }
    | { kind: 'lock'; owner: string; lock: LockDefinition }
    | { kind: 'latch'; latch: LockDefinition }
    | { kind: 'marker'; marker: PointData };

/** How far a pasted element lands from one already in its place. */
const STEP = 40;

export function copy(level: LevelData, selection: Selection): Clip | null {
    if (selection?.kind === 'ring') {
        const ring = level.rings[selection.index];
        const latches = (level.singleLatches ?? []).filter(pin => pin.targetId === ring.id);
        return structuredClone({ kind: 'ring', ring, latches });
    }
    if (selection?.kind === 'lock') {
        const owner = level.rings[selection.ring];
        return structuredClone({ kind: 'lock', owner: owner.id, lock: owner.locks![selection.index] });
    }
    if (selection?.kind === 'latch') return structuredClone({ kind: 'latch', latch: level.singleLatches![selection.index] });
    if (selection?.kind === 'marker') return structuredClone({ kind: 'marker', marker: level.markers![selection.index] });
    return null;
}

/** Adds the copy and returns it selected, or null when this level has nowhere to put it. */
export function paste(level: LevelData, clip: Clip, selection: Selection): Selection {
    const chosen = selection?.kind === 'ring' ? level.rings[selection.index] : undefined;
    if (clip.kind === 'ring') {
        const ring = structuredClone(clip.ring);
        // Its locks would hang beside their targets from a new place, so the copy has none.
        delete ring.locks;
        ring.id = freeId(level, ring.id);
        const taken = (x: number, y: number) => level.rings.some(other => other.position.x === x && other.position.y === y);
        let shift = 0;
        while (taken(ring.position.x + shift, ring.position.y - shift)) shift += STEP;
        ring.position = { x: round(ring.position.x + shift), y: round(ring.position.y - shift) };
        level.rings.push(ring);
        for (const pin of clip.latches) {
            (level.singleLatches ??= []).push({
                ...pin, targetId: ring.id,
                position: { x: round(pin.position.x + shift), y: round(pin.position.y - shift) },
            });
        }
        return { kind: 'ring', index: level.rings.length - 1 };
    }
    if (clip.kind === 'marker') {
        const marker = { x: clip.marker.x + STEP, y: clip.marker.y - STEP };
        (level.markers ??= []).push(marker);
        return { kind: 'marker', index: level.markers.length - 1 };
    }
    if (clip.kind === 'latch') {
        // Onto the selected stick, else the one it came from.
        const stick = chosen && isStick(chosen.shape) ? chosen : level.rings.find(ring => ring.id === clip.latch.targetId);
        if (!stick) return null;
        const pins = level.singleLatches ??= [];
        const angle = pins.find(pin => pin.targetId === stick.id)?.angle ?? clip.latch.angle;
        const along = angle * Math.PI / 180;
        const from = stick.id === clip.latch.targetId ? clip.latch.position : stick.position;
        pins.push({
            targetId: stick.id, angle,
            position: { x: round(from.x - STEP * Math.cos(along)), y: round(from.y - STEP * Math.sin(along)) },
        });
        seatLatch(level, pins[pins.length - 1]);
        return { kind: 'latch', index: pins.length - 1 };
    }
    // A lock goes onto the selected ring, else back onto its owner.
    const owner = chosen && !isStick(chosen.shape) && chosen.id !== clip.lock.targetId
        ? chosen : level.rings.find(ring => ring.id === clip.owner);
    if (!owner || !level.rings.some(ring => ring.id === clip.lock.targetId)) return null;
    const locks = owner.locks ??= [];
    const position = { ...clip.lock.position };
    while (locks.some(lock => lock.position.x === position.x && lock.position.y === position.y)) position.y -= STEP;
    locks.push({ targetId: clip.lock.targetId, position, angle: lockAngle(position) });
    return { kind: 'lock', ring: level.rings.indexOf(owner), index: locks.length - 1 };
}
