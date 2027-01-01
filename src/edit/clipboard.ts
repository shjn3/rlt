import type { LevelData, LockDefinition, PointData, RingDefinition } from '#game/levels/LevelData';
import { freeId, handleAngle, isStick, round, type Selection } from './elements';
import { seatLatch } from './sticks';

/** A copy of one element or several, independent of the level it came from. */
export type Clip =
    | { kind: 'group'; rings: RingDefinition[]; latches: LockDefinition[]; markers: PointData[] }
    | { kind: 'ring'; ring: RingDefinition; latches: LockDefinition[] }
    | { kind: 'lock'; owner: string; lock: LockDefinition }
    | { kind: 'latch'; latch: LockDefinition }
    | { kind: 'marker'; marker: PointData };

/** How far a pasted element lands from one already in its place. */
const STEP = 40;

export function copy(level: LevelData, selection: Selection): Clip | null {
    if (selection?.kind === 'group' || selection?.kind === 'all') {
        const all = selection.kind === 'all';
        const ids = new Set(selection.kind === 'group' ? selection.ids : level.rings.map(ring => ring.id));
        const rings = level.rings.filter(ring => ids.has(ring.id));
        const latches = (level.singleLatches ?? []).filter(pin => ids.has(pin.targetId));
        const markers = all ? level.markers ?? [] : [];
        return rings.length || markers.length ? structuredClone({ kind: 'group', rings, latches, markers }) : null;
    }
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
    if (clip.kind === 'group') return pasteGroup(level, structuredClone(clip));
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
    locks.push({ targetId: clip.lock.targetId, position, angle: handleAngle(owner, level.rings.find(ring => ring.id === clip.lock.targetId), position) });
    return { kind: 'lock', ring: level.rings.indexOf(owner), index: locks.length - 1 };
}

/**
 * Elements land where they were copied from, keeping the locks between them. A lock on something
 * that was not copied is left out. If any would cover an element exactly, they all step aside together.
 */
function pasteGroup(level: LevelData, clip: Extract<Clip, { kind: 'group' }>): Selection {
    const taken = (x: number, y: number) => level.rings.some(ring => ring.position.x === x && ring.position.y === y);
    let shift = 0;
    while (clip.rings.some(ring => taken(ring.position.x + shift, ring.position.y - shift))) {
        shift += STEP;
    }
    const move = ({ x, y }: PointData) => ({ x: round(x + shift), y: round(y - shift) });
    const renamed = new Map<string, string>();
    for (const ring of clip.rings) {
        const id = freeId(level, ring.id);
        renamed.set(ring.id, id);
        ring.id = id;
        ring.position = move(ring.position);
        level.rings.push(ring);
    }
    // Once every element has its new name, so a lock can point at one pasted after its owner.
    for (const ring of clip.rings) {
        const locks = (ring.locks ?? []).filter(lock => renamed.has(lock.targetId));
        for (const lock of locks) lock.targetId = renamed.get(lock.targetId)!;
        if (locks.length) ring.locks = locks;
        else delete ring.locks;
    }
    for (const pin of clip.latches) {
        (level.singleLatches ??= []).push({ ...pin, targetId: renamed.get(pin.targetId)!, position: move(pin.position) });
    }
    for (const marker of clip.markers) (level.markers ??= []).push(move(marker));
    const ids = [...renamed.values()];
    if (ids.length > 1) return { kind: 'group', ids };
    return ids.length ? { kind: 'ring', index: level.rings.length - 1 } : { kind: 'marker', index: level.markers!.length - 1 };
}
