import { GameSettings } from '#game/config/GameSettings';
import type { LevelData, LockDefinition, RingDefinition } from '#game/levels/LevelData';
import type { Point } from '../view/camera';
import { isInside, lockAngle, moveRing, round, worldToLocal } from './elements';

/**
 * Giving locks between circles and arcs hands of one length. A hand is what shows of a lock
 * between the two bands, so it is set by how far apart the two centres are.
 */

interface Link { owner: RingDefinition; target: RingDefinition; lock: LockDefinition }

const radius = (ring: RingDefinition) => ring.radiusX ?? 180;
const isRound = (ring: RingDefinition) => (ring.shape === 'circle' || ring.shape === 'arc')
    && (ring.radiusY ?? radius(ring)) === radius(ring);

/** Every lock from one true circle or arc to another. */
function links(level: LevelData): Link[] {
    return level.rings.filter(isRound).flatMap(owner => (owner.locks ?? []).flatMap(lock => {
        const target = level.rings.find(ring => ring.id === lock.targetId);
        // A lock reaching inward has no hand to even out: moving it would pull its target outside.
        return target && target !== owner && isRound(target) && !isInside(owner, target) ? [{ owner, target, lock }] : [];
    }));
}

const chosen = (level: LevelData, ids: Set<string>) =>
    links(level).filter(link => ids.has(link.owner.id) && ids.has(link.target.id));

/** The average hand among the chosen elements, or null when no lock joins two of them. */
export function handLength(level: LevelData, ids: Set<string>): number | null {
    const all = chosen(level, ids);
    if (!all.length) return null;
    const total = all.reduce((sum, { owner, target, lock }) =>
        sum + Math.hypot(lock.position.x, lock.position.y) - radius(owner), 0);
    return round(total / all.length);
}

/**
 * Moves the chosen rings until each lock between two of them has a hand this long. The directions
 * between them are kept where that allows it, and each linked set stays centred where it was.
 */
export function equalizeHands(level: LevelData, ids: Set<string>, length: number): void {
    // A shorter hand would push the two bands into each other.
    const hand = Math.max(length, GameSettings.ring.thickness + 1);
    const inside = chosen(level, ids);
    const at = new Map<RingDefinition, Point>();
    for (const { owner, target } of inside) {
        at.set(owner, { ...owner.position });
        at.set(target, { ...target.position });
    }
    const wanted = inside.map(({ owner, target }) => {
        const a = at.get(owner)!, b = at.get(target)!;
        const apart = radius(owner) + radius(target) + hand;
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        return { a, b, apart, x: apart * Math.cos(angle), y: apart * Math.sin(angle) };
    });
    // Both ends give way by half.
    const pull = (a: Point, b: Point, x: number, y: number) => {
        a.x += x / 2;
        a.y += y / 2;
        b.x -= x / 2;
        b.y -= y / 2;
    };
    // First with every direction held, so rows and columns stay straight.
    for (let pass = 0; pass < 500; pass++) {
        for (const { a, b, x, y } of wanted) pull(a, b, b.x - a.x - x, b.y - a.y - y);
    }
    // Then by distance alone, for loops that cannot close at those angles.
    for (let pass = 0; pass < 2000; pass++) {
        for (const { a, b, apart } of wanted) {
            const distance = Math.hypot(b.x - a.x, b.y - a.y);
            if (!distance) continue;
            const over = (distance - apart) / distance;
            pull(a, b, (b.x - a.x) * over, (b.y - a.y) * over);
        }
    }
    recentre(at, inside);
    for (const [ring, point] of at) moveRing(level, level.rings.indexOf(ring), round(point.x), round(point.y));
    // Also a lock to a ring outside the selection, which would otherwise come off.
    for (const link of links(level)) if (at.has(link.owner) || at.has(link.target)) seat(link);
}

/** Puts each linked set's average centre back where it was. */
function recentre(at: Map<RingDefinition, Point>, inside: Link[]): void {
    const left = new Set(at.keys());
    for (const start of at.keys()) {
        if (!left.delete(start)) continue;
        const set = [start];
        for (const ring of set) {
            for (const { owner, target } of inside) {
                const other = owner === ring ? target : target === ring ? owner : null;
                if (other && left.delete(other)) set.push(other);
            }
        }
        for (const axis of ['x', 'y'] as const) {
            const by = set.reduce((sum, ring) => sum + ring.position[axis] - at.get(ring)![axis], 0) / set.length;
            for (const ring of set) at.get(ring)![axis] += by;
        }
    }
}

/** Sets a lock where the line between the two centres crosses the target's band. */
function seat({ owner, target, lock }: Link): void {
    const dx = owner.position.x - target.position.x, dy = owner.position.y - target.position.y;
    const reach = radius(target) / (Math.hypot(dx, dy) || 1);
    const local = worldToLocal(owner, { x: target.position.x + dx * reach, y: target.position.y + dy * reach });
    lock.position = { x: round(local.x), y: round(local.y) };
    lock.angle = lockAngle(lock.position);
}
