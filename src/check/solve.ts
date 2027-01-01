import { Vec2 } from 'cc';
import type { LevelData } from '#game/levels/LevelData';
import { RingRotation, type RingObject } from '#game/RingObject';
import { locksOf } from '../game/scene';
import { Playtest } from '../play/Playtest';

const TURN = 3;
const SLIDE = 6;
/** Every this many increments of a drag, the pose is kept as a place to carry on from. */
const SAMPLE = 10;
const MAX_STATES = 3000;
const MAX_MILLIS = 5000;

/** One drag: `count` increments of an element one way, then let go. A count of 0 is a tap. */
export interface Move { id: string; direction: 1 | -1; count: number }

/** A move of a solution, in words, with what it sets free. */
export interface Step extends Move { text: string; frees: string[] }

export interface Solution {
    solved: boolean;
    /** The search ran out of time or states, so there may still be a way. */
    gaveUp: boolean;
    steps: Step[];
    /** Ids still held at the furthest point reached. */
    left: string[];
}

const active = (play: Playtest) => play.scene.rings.filter(ring => ring.node.active);
const find = (play: Playtest, id: string) => play.scene.rings.find(ring => ring.objectId === id)!;
/** An element that only turns by itself: the player waits for it and taps. */
const waiting = (ring: RingObject) => ring.rotationMode === RingRotation.Auto && !ring.blocked;
const pose = (ring: RingObject) =>
    `${Math.round(ring.node.position.x / 3)},${Math.round(ring.node.position.y / 3)},${Math.round(ring.node.angle / TURN)}`;
const stateKey = (play: Playtest) =>
    `${play.holding}|` + active(play).map(ring => `${ring.objectId}:${pose(ring)}`).join('|');
/** What still stands in the way: elements and the locks between them. */
const remaining = (play: Playtest) => active(play).length + play.holding;
const start = (level: LevelData) => new Playtest(structuredClone(level), () => { }, false);

/** Moves an element one increment at a time, yielding the count, until it can go no further. */
function* drag(play: Playtest, ring: RingObject, direction: 1 | -1): Generator<number> {
    // A stick is pushed along its latch's axis, or the way it runs through a ring's lock. Sideways and upwards
    // pushes would cancel out on a diagonal one.
    const latch = play.level.singleLatches?.find(pin => pin.targetId === ring.objectId);
    const lock = locksOf(play.scene).find(pin => !pin.standalone && pin.holding && pin.targetId === ring.objectId);
    const axis = (latch?.angle ?? (lock ? lock.node.angle + lock.node.parent!.angle : 0)) * Math.PI / 180;
    const push = new Vec2(Math.cos(axis) * SLIDE * direction, Math.sin(axis) * SLIDE * direction);
    const limit = ring.slide ? 400 : 360 / TURN;
    for (let count = 1; count <= limit; count++) {
        const before = pose(ring);
        if (ring.slide) {
            ring.slide(push);
        } else {
            ring.setAngle(ring.node.angle + TURN * direction);
        }
        const { x, y } = ring.node.position;
        // A stick that has left the screen with its latch still on it goes no further.
        if (pose(ring) === before || Math.abs(x) > 1500 || Math.abs(y) > 2000) return;
        yield count;
    }
}

/** Lets go where the element is, as the game does, snapping first. It goes back if that frees nothing. */
function letGo(play: Playtest, ring: RingObject): boolean {
    const angle = ring.node.angle;
    const snaps = !ring.slide && ring.snapStep > 0 && !waiting(ring);
    if (snaps) ring.setAngle(Math.round(angle / ring.snapStep) * ring.snapStep);
    if (play.tryRelease(ring)) return true;
    if (snaps) ring.setAngle(angle);
    return false;
}

/** Plays moves on a board, pausing after each increment so it can be animated. */
export function* replay(play: Playtest, moves: Move[]): Generator<void> {
    for (const move of moves) {
        const ring = find(play, move.id);
        if (move.count) {
            for (const count of drag(play, ring, move.direction)) {
                yield;
                if (count >= move.count) break;
            }
        }
        if (!letGo(play, ring) && !ring.slide && ring.snapStep > 0 && !waiting(ring)) {
            ring.setAngle(Math.round(ring.node.angle / ring.snapStep) * ring.snapStep);
        }
        yield;
    }
}

function after(level: LevelData, moves: Move[]): Playtest {
    const play = start(level);
    for (const _ of replay(play, moves)) { /* to the end */ }
    return play;
}

/** The states one drag away. A drag that releases an element is returned alone: freeing never makes things harder. */
function expand(level: LevelData, moves: Move[], seen: Set<string>): { moves: Move[]; left: number }[] {
    const found: { moves: Move[]; left: number }[] = [];
    for (const { objectId: id } of active(after(level, moves))) {
        for (const direction of [1, -1] as const) {
            const play = after(level, moves);
            const ring = find(play, id);
            if (!ring.node.active) continue;
            const auto = waiting(ring);
            // A ring that carries a lock cannot be turned by hand.
            if (!auto && (!ring.canDrag() || (ring.blocked && !ring.slide))) continue;
            if (auto && direction !== Math.sign(ring.rotationSpeed)) continue;
            const freed = (count: number) => [{ moves: [...moves, { id, direction, count }], left: remaining(play) }];
            if (letGo(play, ring)) return freed(0);
            let last = 0;
            let holding = play.holding;
            const keep = (count: number) => {
                const key = stateKey(play);
                if (!count || seen.has(key)) return;
                seen.add(key);
                found.push({ moves: [...moves, { id, direction, count }], left: remaining(play) });
            };
            for (const count of drag(play, ring, direction)) {
                last = count;
                if (letGo(play, ring)) return freed(count);
                // A lock has just let go or taken hold: a narrow window a sample could step over.
                if (count % SAMPLE === 0 || play.holding !== holding) keep(count);
                holding = play.holding;
            }
            // Where it stopped against something.
            if (last % SAMPLE) keep(last);
        }
    }
    return found;
}

/** What each move does, seen by playing them in order. */
function describe(level: LevelData, moves: Move[]): Step[] {
    const play = start(level);
    return moves.map(move => {
        const ring = find(play, move.id);
        const { x, y } = ring.node.position;
        const angle = ring.node.angle;
        const auto = waiting(ring);
        const slides = !!ring.slide;
        const held = active(play);
        for (const _ of replay(play, [move])) { /* to the end */ }
        const turned = Math.round(Math.abs(ring.node.angle - angle));
        const dx = ring.node.position.x - x, dy = ring.node.position.y - y;
        const way = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'up' : 'down');
        const text = !move.count ? `Tap ${move.id}`
            : auto ? `Wait for ${move.id} to turn ${turned}°, then tap it`
                : slides ? `Slide ${move.id} ${way} ${Math.round(Math.hypot(dx, dy))}`
                    : `Turn ${move.id} ${move.direction > 0 ? 'anticlockwise' : 'clockwise'} ${turned}°`;
        return { ...move, text, frees: held.filter(item => !item.node.active).map(item => item.objectId) };
    });
}

/**
 * Searches for moves that clear the level, preferring positions with the fewest elements left. It tries poses in
 * steps, so finding moves proves the level can be cleared, but finding none is not proof that it cannot.
 */
export function solve(level: LevelData, millis = MAX_MILLIS): Solution {
    const began = Date.now();
    const seen = new Set<string>();
    const first = start(level);
    const queue = [{ moves: [] as Move[], left: remaining(first) }];
    let best = queue[0];
    let states = 0;
    seen.add(stateKey(first));
    const result = (solved: boolean, gaveUp: boolean): Solution => ({
        solved, gaveUp, steps: describe(level, best.moves),
        left: active(after(level, best.moves)).map(ring => ring.objectId),
    });
    while (queue.length) {
        if (states++ >= MAX_STATES || Date.now() - began > millis) return result(false, true);
        // Fewest left, then fewest moves.
        let pick = 0;
        for (let i = 1; i < queue.length; i++) {
            const a = queue[i], b = queue[pick];
            if (a.left < b.left || (a.left === b.left && a.moves.length < b.moves.length)) pick = i;
        }
        const [node] = queue.splice(pick, 1);
        for (const next of expand(level, node.moves, seen)) {
            if (next.left < best.left) best = next;
            if (after(level, next.moves).cleared) {
                best = next;
                return result(true, false);
            }
            queue.push(next);
        }
    }
    return result(false, false);
}
