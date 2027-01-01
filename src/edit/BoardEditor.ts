import { thicknessOf } from './thickness';
import { GameSettings } from '#game/config/GameSettings';
import type { LevelData, PointData, RingDefinition } from '#game/levels/LevelData';
import { worldPoints } from '../check/validate';
import { buildScene, locksOf, type Scene } from '../game/scene';
import type { Point } from '../view/camera';
import { drawDot, drawScene, type Highlight } from '../view/draw';
import { addLock, handleAngle, isInside, isStick, localToWorld, moveRing, round, worldToLocal, type Selection } from './elements';
import { bounds, centerOf, moveLevel, scaleLevel, type Box } from './scale';
import { latchStop, pullStickEnd, seatLatch, stickEnds, turnStick, type StickEnd } from './sticks';
import { anchors, contact, magnet, onGrid, seat, targets, type Guide, type Snapped, onBand } from './snap';

const BEZIER = ['curveStart', 'control1', 'control2', 'curveEnd'] as const;

type Drag =
    | { kind: 'move'; point: PointData; offset: Point }
    | { kind: 'latch'; index: number; offset: Point }
    | { kind: 'ring'; ring: number; offset: Point; axis?: 'x' | 'y' }
    | { kind: 'turn'; ring: number; offset: number }
    | { kind: 'bezier'; ring: number; key: typeof BEZIER[number] }
    | { kind: 'stop'; ring: number; index: number }
    /** Pulling a stick's end, always from the level as it was, so Shift can change midway. */
    | { kind: 'end'; ring: number; end: StickEnd; from: LevelData }
    | { kind: 'lock'; ring: number; index: number }
    /** Resizing elements, always from the level as it was when the corner was taken. */
    | { kind: 'scale'; from: LevelData; center: Point; distance: number; ids?: Set<string> }
    | { kind: 'group'; ids?: Set<string>; last: Point }
    /** A box drawn from empty board; what it touches is added to `base`. */
    | { kind: 'box'; from: Point; to: Point; base: string[]; moved: boolean };

/** What the handles of a selected element do. Dragging its band moves it in any of them. */
export type Transform = 'move' | 'rotate' | 'scale';

export interface BoardHost {
    level(): LevelData;
    /** Elements with a problem, outlined in red. */
    invalid(): Selection[];
    snap(): number;
    /** How close, in level units, the magnet catches. 0 turns it off. */
    reach(): number;
    select(selection: Selection): void;
    /** Only the drawing changed. */
    redraw(): void;
    /** The level changed during a drag. */
    preview(): void;
    commit(): void;
}

/** Selecting and dragging elements on the board. */
export class BoardEditor {
    selection: Selection = null;
    /** While on, a plain click adds or removes elements, as Shift+click does. */
    picking = false;
    mode: Transform = 'move';
    private drag: Drag | null = null;
    private guides: Guide[] = [];
    private scene: Scene | null = null;
    /** The element waiting for a click on what its new lock should hold, and where the pointer is. */
    private from: { id: string; pointer?: Point } | null = null;

    constructor(private readonly host: BoardHost) { }

    /** The level as built for the board. */
    get shown(): Scene { return this.scene!; }

    rebuild(): void { this.scene = buildScene(this.host.level()); }

    /** Whether the next click connects a lock. Selecting something else ends it. */
    get linking(): boolean {
        if (this.from && this.idOf(this.selection) !== this.from.id) this.from = null;
        return !!this.from;
    }

    /** Starts connecting from the selected element, or ends it. Returns why it cannot start. */
    link(): string | null {
        if (this.linking) {
            this.from = null;
            return null;
        }
        const level = this.host.level();
        const id = this.idOf(this.selection);
        const owner = level.rings.find(ring => ring.id === id);
        if (!owner) return 'Select one element first, then press L.';
        if (isStick(owner.shape) || owner.shape === 'composite') return 'Only a circle, arc or bezier can carry a lock.';
        this.sampler = null;
        this.from = { id: owner.id };
        return null;
    }

    /** The selection waiting for a click on the element whose skin it takes. */
    private sampler: Selection = null;

    /** Whether the next click picks up a skin. Selecting something else ends it. */
    get sampling(): boolean {
        if (this.sampler !== this.selection) this.sampler = null;
        return !!this.sampler;
    }

    /** Starts the eyedropper for the selected elements, or ends it. Returns why it cannot start. */
    sample(): string | null {
        if (this.sampling) {
            this.sampler = null;
            return null;
        }
        if (!this.chosenIds().length) return 'Select the elements to colour first, then press I.';
        this.from = null;
        this.sampler = this.selection;
        return null;
    }

    /** Drops a waiting lock connection or eyedropper. */
    cancel(): void {
        this.from = null;
        this.sampler = null;
    }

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
        if (this.linking && this.from!.pointer) {
            const owner = level.rings.find(ring => ring.id === this.from!.id)!;
            drawGuide(context, { from: this.from!.pointer, to: owner.position });
        }
        if (this.drag?.kind === 'box' && this.drag.moved) drawMarquee(context, between(this.drag.from, this.drag.to));
        const box = s?.kind === 'all' || s?.kind === 'group' ? bounds(level, this.scene!, chosen(s)) : null;
        if (box) drawBox(context, box);
        if (s?.kind !== 'ring' || !level.rings[s.index]) return;
        const ring = level.rings[s.index];
        if (this.mode === 'scale') {
            const frame = bounds(level, this.scene!, new Set([ring.id]));
            if (frame) drawBox(context, frame);
            drawDot(context, ring.position, 10, '#fff');
            for (const { at } of stickEnds(ring)) drawDot(context, at, 14, '#ffc544');
            return;
        }
        drawDot(context, ring.position, 10, '#fff');
        if (this.mode === 'rotate') {
            drawTurnRing(context, ring.position, this.turnRadius(ring));
            drawDot(context, this.turnHandle(s.index), 18, '#00ebff');
        } else {
            for (const { axis, tip, color } of this.arrows(ring)) drawArrow(context, ring.position, tip, axis, color);
        }
        for (const tip of this.stopTips(ring)) drawDot(context, tip, 14, '#fff');
        if (ring.shape !== 'bezier') return;
        for (const key of BEZIER) if (ring[key]) drawDot(context, localToWorld(ring, ring[key]), 14, '#fff');
    }

    /** `add` puts the element under the pointer into the selection, or takes it out. */
    down(point: Point, add = false): void {
        if (this.linking) return this.connect(point);
        if (this.sampling) return this.pickSkin(point);
        const handle = this.handleAt(point);
        if (handle) this.drag = handle;
        else if (add || this.picking) {
            if (!this.toggle(point)) this.drag = this.boxFrom(point, this.chosenIds());
        } else this.drag = this.pick(point);
        this.host.select(this.selection);
    }

    /** `free` holds the magnet off for this movement; `oneSide` widens a stick on the pulled side only. */
    move(point: Point, free = false, oneSide = false): void {
        if (this.linking) {
            this.from!.pointer = point;
            return this.host.redraw();
        }
        const drag = this.drag;
        if (!drag) return;
        if (drag.kind === 'box') return this.sweep(drag, point);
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
            // An arrow holds the element to its axis.
            moveRing(level, drag.ring, drag.axis === 'y' ? ring.position.x : next.x,
                drag.axis === 'x' ? ring.position.y : next.y);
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
            // Its distance from the band's centre line is its length.
            const radians = stop.angle * Math.PI / 180;
            const band = Math.hypot(radiusX * Math.cos(radians), radiusY * Math.sin(radians));
            const pulled = Math.abs(Math.hypot(local.x, local.y) - band);
            const usual = GameSettings.ring.stopLength;
            // Never so short that the band hides it.
            const shortest = thicknessOf(level) / 2 + 8;
            const length = reach && Math.abs(pulled - usual) < 8 ? usual
                : Math.max(shortest, Math.min(200, Math.round(pulled / step) * step));
            if (length === usual) delete stop.length;
            else stop.length = round(length);
        } else if (drag.kind === 'end') {
            Object.assign(level, structuredClone(drag.from));
            pullStickEnd(level, level.rings[drag.ring], drag.end, point, grid ? 5 : 1, oneSide);
        } else if (drag.kind === 'bezier') {
            level.rings[drag.ring][drag.key] = onGrid(worldToLocal(level.rings[drag.ring], point), grid);
        } else {
            const ring = level.rings[drag.ring];
            const lock = ring.locks![drag.index];
            const target = this.built(lock.targetId);
            const held = level.rings.find(item => item.id === lock.targetId);
            // Inside its owner a lock can sit anywhere on its target's band.
            const caught = !target || !reach ? null : held && isInside(ring, held)
                ? onBand(point, target, reach * 2) : seat(point, ring.position, target, reach * 2);
            if (caught) this.guides = caught.guides;
            const local = worldToLocal(ring, caught ? caught.point : point);
            const position = caught ? { x: round(local.x), y: round(local.y) } : onGrid(local, grid);
            Object.assign(lock, { position, angle: handleAngle(ring, held, position) });
        }
        this.host.preview();
    }

    /** The skin of the first chosen element, or undefined with none chosen. */
    get skin(): number | undefined {
        const id = this.chosenIds()[0];
        const ring = this.host.level().rings.find(item => item.id === id);
        return ring && (ring.skinId ?? 1);
    }

    /** Gives every chosen element a skin. False when there is nothing to change. The host commits. */
    paint(skin: number): boolean {
        if (this.drag) return false;
        const ids = new Set(this.chosenIds());
        const changed = this.host.level().rings.filter(ring => ids.has(ring.id) && (ring.skinId ?? 1) !== skin);
        for (const ring of changed) ring.skinId = skin;
        return changed.length > 0;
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
            lock.angle = handleAngle(ring, level.rings.find(item => item.id === lock.targetId), lock.position);
        }
        this.host.preview();
    }

    up(): void {
        if (!this.drag) return;
        const boxed = this.drag.kind === 'box';
        this.drag = null;
        this.guides = [];
        // A box only selects, so there is nothing to commit.
        if (boxed) this.host.select(this.selection);
        else this.host.commit();
    }

    /** Gives the selection the skin of the clicked element. A click on empty board gives up. */
    private pickSkin(point: Point): void {
        const hit = this.scene!.rings.slice().reverse().find(ring => ring.distanceTo(point) <= 8)?.objectId;
        const source = this.host.level().rings.find(ring => ring.id === hit);
        this.sampler = null;
        if (source && this.paint(source.skinId ?? 1)) this.host.commit();
        this.host.select(this.selection);
    }

    /** Puts a lock on the clicked element. A click on empty board gives up. */
    private connect(point: Point): void {
        const level = this.host.level();
        const ownerId = this.from!.id;
        const target = this.scene!.rings.slice().reverse().find(ring => ring.distanceTo(point) <= 8)?.objectId;
        // The owner is often on top of what it should hold, so a click on it waits for another.
        if (target === ownerId) return;
        this.from = null;
        if (!target) return this.host.select(this.selection);
        const owner = level.rings.findIndex(ring => ring.id === ownerId);
        const held = level.rings[owner].locks?.findIndex(lock => lock.targetId === target) ?? -1;
        this.selection = held < 0 ? addLock(level, owner, target) : { kind: 'lock', ring: owner, index: held };
        if (held < 0) this.host.commit();
        this.host.select(this.selection);
    }

    private boxFrom(point: Point, base: string[]): Drag {
        return { kind: 'box', from: point, to: point, base, moved: false };
    }

    /** Selects the elements the box touches, on top of those it started with. */
    private sweep(drag: Extract<Drag, { kind: 'box' }>, point: Point): void {
        drag.to = point;
        // A click that wobbles is still a click.
        drag.moved ||= Math.hypot(point.x - drag.from.x, point.y - drag.from.y) > 8;
        if (!drag.moved) return;
        const box = between(drag.from, point);
        const hit = this.scene!.rings.filter(ring => touches(ring, box)).map(ring => ring.objectId);
        const ids = [...new Set([...drag.base, ...hit])];
        const only = ids.length === 1 ? this.host.level().rings.findIndex(ring => ring.id === ids[0]) : -1;
        this.selection = only >= 0 ? { kind: 'ring', index: only } : ids.length ? { kind: 'group', ids } : null;
        this.host.select(this.selection);
    }

    private built(id: string) { return this.scene!.rings.find(ring => ring.objectId === id); }

    private turnHandle(index: number): Point {
        const ring = this.host.level().rings[index];
        return localToWorld(ring, { x: 0, y: this.turnRadius(ring) });
    }

    /** Where the turn dot and the arrow heads sit: clear of the element. */
    private turnRadius(ring: RingDefinition): number {
        return (this.built(ring.id)?.bandReach ?? 100) + 46;
    }

    /** The move arrows, along the level's axes however the element is turned. */
    private arrows(ring: RingDefinition) {
        const { x, y } = ring.position, reach = this.turnRadius(ring);
        return [
            { axis: 'x' as const, tip: { x: x + reach, y }, color: '#ff4d4d' },
            { axis: 'y' as const, tip: { x, y: y + reach }, color: '#2fbf4a' },
        ];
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
        const near = (other: Point) => Math.hypot(point.x - other.x, point.y - other.y) < 26;
        if (this.mode === 'scale') {
            // One end of a bent stick comes before the frame's corner beside it.
            const pulled = stickEnds(ring).find(({ at }) => near(at));
            if (pulled) {
                return { kind: 'end', ring: s.index, end: pulled.end, from: structuredClone(this.host.level()) };
            }
            return this.cornerAt(point, new Set([ring.id]), ring.position);
        }
        const stop = this.stopTips(ring).findIndex(near);
        if (stop >= 0) return { kind: 'stop', ring: s.index, index: stop };
        if (ring.shape === 'bezier') {
            const key = BEZIER.find(name => ring[name] && near(localToWorld(ring, ring[name]!)));
            if (key) return { kind: 'bezier', ring: s.index, key };
        }
        const dx = point.x - ring.position.x, dy = point.y - ring.position.y;
        if (this.mode === 'rotate') {
            // Anywhere on the dashed circle turns, as the dot does.
            if (!near(this.turnHandle(s.index)) && Math.abs(Math.hypot(dx, dy) - this.turnRadius(ring)) > 14) return null;
            return { kind: 'turn', ring: s.index, offset: Math.atan2(dy, dx) * 180 / Math.PI - (ring.angle ?? 0) };
        }
        // An arrow's shaft gives way to any element under the pointer; its head does not.
        const bare = !this.scene!.rings.some(item => item.distanceTo(point) <= 8);
        const arrow = this.arrows(ring).find(({ axis, tip }) => near(tip) || bare && (axis === 'x'
            ? Math.abs(dy) < 14 && dx > 0 && point.x < tip.x
            : Math.abs(dx) < 14 && dy > 0 && point.y < tip.y));
        return arrow ? { kind: 'ring', ring: s.index, offset: { x: dx, y: dy }, axis: arrow.axis } : null;
    }

    /**
     * Several chosen elements drag together, by one of them or by the empty board inside their frame.
     * An element outside the selection is still picked from inside the frame.
     */
    private pick(point: Point): Drag {
        const s = this.selection;
        if (s?.kind !== 'group' && s?.kind !== 'all') return this.elementAt(point) ?? this.boxFrom(point, []);
        const ids = chosen(s);
        const move: Drag = { kind: 'group', ids, last: point };
        if (this.scene!.rings.some(ring => (!ids || ids.has(ring.objectId)) && ring.distanceTo(point) <= 8)) return move;
        const other = this.elementAt(point);
        if (other) return other;
        const frame = bounds(this.host.level(), this.scene!, ids);
        if (!frame || !crosses(point, point, frame, 0)) return this.boxFrom(point, []);
        this.selection = s;
        return move;
    }

    /** Returns false when there is nothing under the pointer. */
    private toggle(point: Point): boolean {
        const before = this.selection;
        const hit = this.elementAt(point) !== null;
        const id = this.idOf(this.selection);
        const ids = this.chosenIds(before);
        if (id) {
            const at = ids.indexOf(id);
            if (at < 0) ids.push(id);
            else ids.splice(at, 1);
        }
        this.selection = ids.length ? { kind: 'group', ids } : null;
        return hit;
    }

    /** The ids of the elements a selection covers. */
    chosenIds(s = this.selection): string[] {
        if (s?.kind === 'group') return [...s.ids];
        if (s?.kind === 'all') return this.host.level().rings.map(ring => ring.id);
        const id = this.idOf(s);
        return id ? [id] : [];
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

function drawTurnRing(context: CanvasRenderingContext2D, center: PointData, radius: number): void {
    context.save();
    context.setLineDash([14, 10]);
    context.lineWidth = 5;
    context.strokeStyle = '#00a9c4';
    context.beginPath();
    context.arc(center.x, center.y, radius, 0, Math.PI * 2);
    context.stroke();
    context.restore();
}

function drawArrow(context: CanvasRenderingContext2D, from: PointData, tip: Point, axis: 'x' | 'y', color: string): void {
    // Along the axis, then across it.
    const along = axis === 'x' ? { x: 1, y: 0 } : { x: 0, y: 1 };
    const at = (back: number, side: number) =>
        [tip.x - along.x * back + along.y * side, tip.y - along.y * back + along.x * side] as const;
    context.save();
    context.strokeStyle = context.fillStyle = color;
    context.lineWidth = 6;
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(...at(20, 0));
    context.stroke();
    context.beginPath();
    context.moveTo(...at(-8, 0));
    context.lineTo(...at(24, 16));
    context.lineTo(...at(24, -16));
    context.fill();
    context.restore();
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

const between = (a: Point, b: Point): Box => ({
    left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), bottom: Math.min(a.y, b.y), top: Math.max(a.y, b.y),
});

/** Whether any of an element's band or stops lies in the box. */
function touches(ring: Scene['rings'][number], box: Box): boolean {
    const half = ring.thickness / 2;
    return ring.centerlines.some(path => worldPoints(ring, [path]).some((point, i, points) =>
        crosses(points[i - 1] ?? point, point, box, half)));
}

/** Whether the segment enters the box grown by `pad`: a straight run has points only at its ends. */
function crosses(a: Point, b: Point, box: Box, pad: number): boolean {
    let enter = 0, leave = 1;
    for (const [start, step, low, high] of [
        [a.x, b.x - a.x, box.left - pad, box.right + pad],
        [a.y, b.y - a.y, box.bottom - pad, box.top + pad],
    ]) {
        if (!step) {
            if (start < low || start > high) return false;
            continue;
        }
        const first = (low - start) / step, second = (high - start) / step;
        enter = Math.max(enter, Math.min(first, second));
        leave = Math.min(leave, Math.max(first, second));
    }
    return enter <= leave;
}

function drawMarquee(context: CanvasRenderingContext2D, box: Box): void {
    const width = box.right - box.left, height = box.top - box.bottom;
    context.fillStyle = 'rgba(47, 128, 255, 0.15)';
    context.fillRect(box.left, box.bottom, width, height);
    context.strokeStyle = '#2f80ff';
    context.lineWidth = 2;
    context.strokeRect(box.left, box.bottom, width, height);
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
