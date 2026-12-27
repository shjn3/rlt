import type { LevelData, PointData, RingDefinition } from '#game/levels/LevelData';
import { buildScene, locksOf, type Scene } from '../game/scene';
import type { Point } from '../view/camera';
import { drawDot, drawScene, type Highlight } from '../view/draw';
import { isStick, localToWorld, lockAngle, moveRing, round, worldToLocal, type Selection } from './elements';
import { bounds, centerOf, moveLevel, scaleLevel, type Box } from './scale';
import { latchStop, seatLatch, turnStick } from './sticks';
import { anchors, contact, magnet, onGrid, seat, targets, type Guide, type Snapped } from './snap';

const BEZIER = ['curveStart', 'control1', 'control2', 'curveEnd'] as const;

type Drag =
    | { kind: 'move'; point: PointData; offset: Point }
    | { kind: 'latch'; index: number; offset: Point }
    | { kind: 'ring'; ring: number; offset: Point }
    | { kind: 'turn'; ring: number; offset: number }
    | { kind: 'bezier'; ring: number; key: typeof BEZIER[number] }
    | { kind: 'stop'; ring: number; index: number }
    | { kind: 'lock'; ring: number; index: number }
    /** Resizing elements, always from the level as it was when the corner was taken. */
    | { kind: 'scale'; from: LevelData; center: Point; distance: number; ids?: Set<string> }
    | { kind: 'group'; ids: Set<string>; last: Point };

export interface BoardHost {
    level(): LevelData;
    /** Elements with a problem, outlined in red. */
    invalid(): Selection[];
    snap(): number;
    /** How close, in level units, the magnet catches. 0 turns it off. */
    reach(): number;
    select(selection: Selection): void;
    /** The level changed during a drag. */
    preview(): void;
    commit(): void;
}

/** Selecting and dragging elements on the board. */
export class BoardEditor {
    selection: Selection = null;
    /** While on, a plain click adds or removes elements, as Shift+click does. */
    picking = false;
    /** While on, a selected element shows corners that resize it, in place of the turn dot. */
    scaling = false;
    private drag: Drag | null = null;
    private guides: Guide[] = [];
    private scene: Scene | null = null;

    constructor(private readonly host: BoardHost) { }

    /** The level as built for the board. */
    get shown(): Scene { return this.scene!; }

    rebuild(): void { this.scene = buildScene(this.host.level()); }

    draw(context: CanvasRenderingContext2D): void {
        const level = this.host.level();
        const s = this.selection;
        const highlight: Highlight = {};
        if (s?.kind === 'group') highlight.group = new Set(s.ids);
        if (s?.kind === 'ring') highlight.ring = level.rings[s.index]?.id;
        if (s?.kind === 'lock') highlight.lock = { owner: level.rings[s.ring]?.id, index: s.index };
        if (s?.kind === 'latch') highlight.latch = s.index;
        highlight.invalid = invalid(level, this.host.invalid());
        drawScene(context, this.scene!, highlight);
        (level.markers ?? []).forEach((marker, i) =>
            drawDot(context, marker, 26, s?.kind === 'marker' && s.index === i ? '#00ebff' : '#ffc544'));
        for (const guide of this.guides) drawGuide(context, guide);
        const box = s?.kind === 'all' || s?.kind === 'group' ? bounds(level, this.scene!, chosen(s)) : null;
        if (box) drawBox(context, box);
        if (s?.kind !== 'ring' || !level.rings[s.index]) return;
        const ring = level.rings[s.index];
        if (this.scaling) {
            const frame = bounds(level, this.scene!, new Set([ring.id]));
            if (frame) drawBox(context, frame);
            drawDot(context, ring.position, 10, '#fff');
            return;
        }
        drawDot(context, ring.position, 10, '#fff');
        drawDot(context, this.turnHandle(s.index), 18, '#00ebff');
        for (const tip of this.stopTips(ring)) drawDot(context, tip, 14, '#fff');
        if (ring.shape !== 'bezier') return;
        for (const key of BEZIER) if (ring[key]) drawDot(context, localToWorld(ring, ring[key]), 14, '#fff');
    }

    /** `add` puts the element under the pointer into the selection, or takes it out. */
    down(point: Point, add = false): void {
        const handle = this.handleAt(point);
        if (handle) this.drag = handle;
        else if (add || this.picking) this.toggle(point);
        else this.drag = this.memberAt(point) ?? this.elementAt(point);
        this.host.select(this.selection);
    }

    /** `free` holds the magnet off for this movement. */
    move(point: Point, free = false): void {
        const drag = this.drag;
        if (!drag) return;
        const level = this.host.level();
        const grid = this.host.snap();
        const reach = free ? 0 : this.host.reach();
        this.guides = [];
        const take = (snapped: Snapped) => {
            this.guides = snapped.guides;
            return snapped.point;
        };
        if (drag.kind === 'move') {
            const wanted = { x: point.x - drag.offset.x, y: point.y - drag.offset.y };
            Object.assign(drag.point, take(magnet(wanted, [{ x: 0, y: 0 }], targets(level, this.scene!), reach, grid)));
        } else if (drag.kind === 'latch') {
            // A latch never leaves its stick.
            const pin = level.singleLatches![drag.index];
            const wanted = { x: point.x - drag.offset.x, y: point.y - drag.offset.y };
            seatLatch(level, pin, wanted);
            const stick = level.rings.find(ring => ring.id === pin.targetId);
            const others = targets(level, this.scene!, pin.targetId)
                .concat(level.singleLatches!.filter(item => item !== pin && item.targetId === pin.targetId)
                    .map(item => item.position));
            const stop = stick && reach ? latchStop(stick, pin, others, reach) : null;
            if (stop) {
                pin.position = stop.point;
                this.guides = [{ from: stop.from, to: stop.point }];
            } else {
                seatLatch(level, pin, onGrid(wanted, grid));
            }
        } else if (drag.kind === 'ring') {
            const ring = level.rings[drag.ring];
            const built = this.built(ring.id)!;
            const own = anchors(built).map(anchor => ({
                x: anchor.x - built.node.position.x, y: anchor.y - built.node.position.y,
            }));
            const wanted = { x: point.x - drag.offset.x, y: point.y - drag.offset.y };
            // Keeping a lock on its band matters more than lining centres up.
            const next = take((reach ? contact(wanted, level, this.scene!, drag.ring, reach * 2) : null)
                ?? magnet(wanted, own, targets(level, this.scene!, ring.id), reach, grid));
            moveRing(level, drag.ring, next.x, next.y);
        } else if (drag.kind === 'turn') {
            const ring = level.rings[drag.ring];
            const raw = Math.atan2(point.y - ring.position.y, point.x - ring.position.x) * 180 / Math.PI - drag.offset;
            const angle = ((raw % 360) + 540) % 360 - 180;
            const corner = Math.round(angle / 45) * 45;
            const step = grid ? 5 : 0.1;
            const next = reach && Math.abs(angle - corner) < 12 ? corner : round(Math.round(angle / step) * step);
            if (isStick(ring.shape)) turnStick(level, ring, next);
            else ring.angle = next;
        } else if (drag.kind === 'group') {
            const next = onGrid({ x: point.x - drag.last.x, y: point.y - drag.last.y }, grid);
            moveLevel(level, next.x, next.y, drag.ids);
            drag.last = { x: drag.last.x + next.x, y: drag.last.y + next.y };
        } else if (drag.kind === 'scale') {
            const reached = Math.hypot(point.x - drag.center.x, point.y - drag.center.y) / drag.distance;
            const factor = Math.round(Math.max(0.2, Math.min(5, reached)) * 100) / 100;
            Object.assign(level, structuredClone(drag.from));
            scaleLevel(level, factor, drag.center, drag.ids);
        } else if (drag.kind === 'stop') {
            const ring = level.rings[drag.ring];
            const stop = ring.stops![drag.index];
            const local = worldToLocal(ring, point);
            const radiusX = ring.radiusX ?? 180, radiusY = ring.radiusY ?? radiusX;
            // The angle the stop is built from, which on an ellipse is not the bearing from the centre.
            const raw = Math.atan2(local.y / radiusY, local.x / radiusX) * 180 / Math.PI;
            const corner = Math.round(raw / 45) * 45;
            const step = grid ? 5 : 0.1;
            const angle = reach && Math.abs(raw - corner) < 6 ? corner : Math.round(raw / step) * step;
            stop.angle = round((angle + 360) % 360);
            // Dragged inside the band, it points inward.
            if (Math.hypot(local.x / radiusX, local.y / radiusY) < 1) stop.inward = true;
            else delete stop.inward;
        } else if (drag.kind === 'bezier') {
            level.rings[drag.ring][drag.key] = onGrid(worldToLocal(level.rings[drag.ring], point), grid);
        } else {
            const ring = level.rings[drag.ring];
            const lock = ring.locks![drag.index];
            const target = this.built(lock.targetId);
            const caught = target && reach ? seat(point, ring.position, target, reach * 2) : null;
            if (caught) this.guides = caught.guides;
            const local = worldToLocal(ring, caught ? caught.point : point);
            const position = caught ? { x: round(local.x), y: round(local.y) } : onGrid(local, grid);
            Object.assign(lock, { position, angle: lockAngle(position) });
        }
        this.host.preview();
    }

    /** Moves the selection by an exact step, free of the magnet and grid. The host commits. */
    nudge(dx: number, dy: number): void {
        const s = this.selection;
        if (!s || this.drag) return;
        const level = this.host.level();
        const by = (p: PointData) => ({ x: round(p.x + dx), y: round(p.y + dy) });
        if (s.kind === 'all' || s.kind === 'group') {
            moveLevel(level, dx, dy, chosen(s));
        } else if (s.kind === 'ring') {
            const { x, y } = by(level.rings[s.index].position);
            moveRing(level, s.index, x, y);
        } else if (s.kind === 'marker') {
            Object.assign(level.markers![s.index], by(level.markers![s.index]));
        } else if (s.kind === 'latch') {
            const pin = level.singleLatches![s.index];
            seatLatch(level, pin, by(pin.position));
        } else {
            const ring = level.rings[s.ring];
            const lock = ring.locks![s.index];
            const position = worldToLocal(ring, by(localToWorld(ring, lock.position)));
            lock.position = { x: round(position.x), y: round(position.y) };
            lock.angle = lockAngle(lock.position);
        }
        this.host.preview();
    }

    up(): void {
        if (!this.drag) return;
        this.drag = null;
        this.guides = [];
        this.host.commit();
    }

    private built(id: string) { return this.scene!.rings.find(ring => ring.objectId === id); }

    private turnHandle(index: number): Point {
        const ring = this.host.level().rings[index];
        const built = this.scene!.rings.find(item => item.objectId === ring.id);
        return localToWorld(ring, { x: 0, y: (built?.bandReach ?? 100) + 46 });
    }

    /** The far end of each stop pin; dragging one moves its stop round the ring. */
    private stopTips(ring: RingDefinition): Point[] {
        const built = this.built(ring.id);
        if (!built) return [];
        return built.centerlines.slice(built.bandPaths.length).map(path => localToWorld(ring, path[1]));
    }

    private handleAt(point: Point): Drag | null {
        const s = this.selection;
        if (s?.kind === 'all' || s?.kind === 'group') return this.cornerAt(point, chosen(s));
        if (s?.kind !== 'ring') return null;
        const ring = this.host.level().rings[s.index];
        if (!ring) return null;
        if (this.scaling) return this.cornerAt(point, new Set([ring.id]), ring.position);
        const near = (other: Point) => Math.hypot(point.x - other.x, point.y - other.y) < 26;
        if (near(this.turnHandle(s.index))) {
            const angle = Math.atan2(point.y - ring.position.y, point.x - ring.position.x) * 180 / Math.PI;
            return { kind: 'turn', ring: s.index, offset: angle - (ring.angle ?? 0) };
        }
        const stop = this.stopTips(ring).findIndex(near);
        if (stop >= 0) return { kind: 'stop', ring: s.index, index: stop };
        if (ring.shape !== 'bezier') return null;
        const key = BEZIER.find(name => ring[name] && near(localToWorld(ring, ring[name]!)));
        return key ? { kind: 'bezier', ring: s.index, key } : null;
    }

    /** A press on one of several chosen elements drags them together. */
    private memberAt(point: Point): Drag | null {
        const s = this.selection;
        if (s?.kind !== 'group') return null;
        const hit = this.scene!.rings.some(ring => s.ids.includes(ring.objectId) && ring.distanceTo(point) <= 8);
        return hit ? { kind: 'group', ids: new Set(s.ids), last: point } : null;
    }

    private toggle(point: Point): void {
        const before = this.selection;
        this.elementAt(point);
        const id = this.idOf(this.selection);
        const first = this.idOf(before);
        const ids = before?.kind === 'group' ? [...before.ids]
            : before?.kind === 'all' ? this.host.level().rings.map(ring => ring.id)
                : first ? [first] : [];
        if (id) {
            const at = ids.indexOf(id);
            if (at < 0) ids.push(id);
            else ids.splice(at, 1);
        }
        this.selection = ids.length ? { kind: 'group', ids } : null;
    }

    /** The element a selection belongs to: a lock counts as its owner, a latch as its stick. */
    private idOf(s: Selection): string | undefined {
        const level = this.host.level();
        if (s?.kind === 'ring') return level.rings[s.index]?.id;
        if (s?.kind === 'lock') return level.rings[s.ring]?.id;
        if (s?.kind === 'latch') return level.singleLatches?.[s.index]?.targetId;
        return undefined;
    }

    /** The frame's corners resize about `around`, or the middle of the frame. */
    private cornerAt(point: Point, ids?: Set<string>, around?: Point): Drag | null {
        const level = this.host.level();
        const box = bounds(level, this.scene!, ids);
        if (!box || !corners(box).some(at => Math.hypot(point.x - at.x, point.y - at.y) < 30)) return null;
        const center = around ? { ...around } : centerOf(box);
        const distance = Math.hypot(point.x - center.x, point.y - center.y);
        return { kind: 'scale', from: structuredClone(level), center, distance, ids };
    }

    /** Picks what is painted on top first: markers, latches, then each ring and its locks. */
    private elementAt(point: Point): Drag | null {
        const level = this.host.level();
        const grab = (target: PointData) => ({
            kind: 'move' as const, point: target, offset: { x: point.x - target.x, y: point.y - target.y },
        });
        const marker = (level.markers ?? []).findIndex(m => Math.hypot(point.x - m.x, point.y - m.y) < 30);
        if (marker >= 0) {
            this.selection = { kind: 'marker', index: marker };
            return grab(level.markers![marker]);
        }
        const locks = locksOf(this.scene!);
        const hits = (lock: typeof locks[number]) => {
            const world = lock.node.worldPosition;
            return Math.hypot(point.x - world.x, point.y - world.y) < lock.bandWidth;
        };
        const singles = locks.filter(lock => lock.standalone);
        const latch = singles.findIndex(hits);
        if (latch >= 0) {
            // The scene skips latches without a stick, so match by position and target.
            const node = singles[latch].node;
            const index = (level.singleLatches ?? []).findIndex(pin => pin.targetId === singles[latch].targetId
                && pin.position.x === node.position.x && pin.position.y === node.position.y);
            this.selection = { kind: 'latch', index };
            const { offset } = grab(level.singleLatches![index].position);
            return { kind: 'latch', index, offset };
        }
        for (const ring of this.scene!.rings.slice().reverse()) {
            const index = level.rings.findIndex(item => item.id === ring.objectId);
            const lock = locks.filter(item => item.node.parent === ring.node).findIndex(hits);
            const onBand = ring.distanceTo(point) <= 8;
            if (onBand) {
                this.selection = { kind: 'ring', index };
                const { x, y } = level.rings[index].position;
                return { kind: 'ring', ring: index, offset: { x: point.x - x, y: point.y - y } };
            }
            if (lock >= 0) {
                this.selection = { kind: 'lock', ring: index, index: lock };
                return { kind: 'lock', ring: index, index: lock };
            }
        }
        this.selection = null;
        return null;
    }
}

function invalid(level: LevelData, marks: Selection[]): NonNullable<Highlight['invalid']> {
    const result: NonNullable<Highlight['invalid']> = { rings: new Set(), locks: new Set(), latches: [] };
    for (const mark of marks) {
        if (mark?.kind === 'ring' && level.rings[mark.index]) result.rings.add(level.rings[mark.index].id);
        if (mark?.kind === 'lock' && level.rings[mark.ring]) result.locks.add(`${level.rings[mark.ring].id}:${mark.index}`);
        if (mark?.kind === 'latch' && level.singleLatches?.[mark.index]) {
            result.latches.push(level.singleLatches[mark.index].position);
        }
    }
    return result;
}

/** The ids a selection of several covers; undefined is the whole level. */
function chosen(s: Selection): Set<string> | undefined {
    return s?.kind === 'group' ? new Set(s.ids) : undefined;
}

function corners({ left, right, bottom, top }: Box): Point[] {
    return [{ x: left, y: bottom }, { x: right, y: bottom }, { x: right, y: top }, { x: left, y: top }];
}

/** The frame round what is being resized; its corners do it. */
function drawBox(context: CanvasRenderingContext2D, box: Box): void {
    context.strokeStyle = '#2f80ff';
    context.lineWidth = 3;
    context.strokeRect(box.left, box.bottom, box.right - box.left, box.top - box.bottom);
    context.fillStyle = '#fff';
    context.lineWidth = 4;
    for (const { x, y } of corners(box)) {
        context.fillRect(x - 13, y - 13, 26, 26);
        context.strokeRect(x - 13, y - 13, 26, 26);
    }
}

function drawGuide(context: CanvasRenderingContext2D, { from, to }: Guide): void {
    context.strokeStyle = '#ff2fb3';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
    context.beginPath();
    context.arc(from.x, from.y, 16, 0, Math.PI * 2);
    context.stroke();
}
