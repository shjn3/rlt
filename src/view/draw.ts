import { ringSkinColor } from '#game/themes/RingSkin';
import { locksOf, type Scene } from '../game/scene';
import type { RingLock } from '#game/RingLock';
import type { RingObject } from '#game/RingObject';
import { DESIGN, type Point } from './camera';

const DEG = Math.PI / 180;

export function drawBackground(context: CanvasRenderingContext2D, grid: number): void {
    const { width, height } = DESIGN;
    context.fillStyle = '#eef1fb';
    context.fillRect(-width / 2, -height / 2, width, height);
    if (grid >= 10) {
        context.strokeStyle = '#d9def0';
        context.lineWidth = 1;
        context.beginPath();
        for (let x = -Math.floor(width / 2 / grid) * grid; x <= width / 2; x += grid) {
            context.moveTo(x, -height / 2);
            context.lineTo(x, height / 2);
        }
        for (let y = -Math.floor(height / 2 / grid) * grid; y <= height / 2; y += grid) {
            context.moveTo(-width / 2, y);
            context.lineTo(width / 2, y);
        }
        context.stroke();
    }
    context.strokeStyle = '#aab3d6';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, -height / 2);
    context.lineTo(0, height / 2);
    context.moveTo(-width / 2, 0);
    context.lineTo(width / 2, 0);
    context.stroke();
}

function css(ring: RingObject): string {
    const { r, g, b, a } = ring.useCustomColor ? ring.strokeColor : ringSkinColor(ring.skinId);
    return `rgba(${r},${g},${b},${a / 255})`;
}

function trace(context: CanvasRenderingContext2D, ring: RingObject): void {
    context.beginPath();
    for (const path of ring.centerlines) {
        path.forEach((point, i) => i ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
    }
}

const INVALID = '#ff2d2d';

function drawRing(context: CanvasRenderingContext2D, ring: RingObject, selected: boolean, invalid: boolean): void {
    context.save();
    context.translate(ring.node.position.x, ring.node.position.y);
    context.rotate(ring.node.angle * DEG);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    trace(context, ring);
    if (invalid) {
        // Wider than the selection, so both show.
        context.strokeStyle = INVALID;
        context.lineWidth = ring.thickness + (selected ? 30 : 16);
        context.stroke();
    }
    if (selected) {
        context.strokeStyle = '#00ebff';
        context.lineWidth = ring.thickness + 14;
        context.stroke();
    }
    context.strokeStyle = css(ring);
    context.lineWidth = ring.thickness;
    context.globalAlpha *= ring.solid ? 1 : 0.4;
    context.stroke();
    context.restore();
}

/** Boxes matching the collision shapes the game uses. */
function drawLock(context: CanvasRenderingContext2D, lock: RingLock, color: string, selected: boolean,
    invalid: boolean): void {
    const world = lock.node.worldPosition;
    const width = lock.bandWidth;
    context.save();
    context.translate(world.x, world.y);
    context.rotate((lock.node.angle + (lock.node.parent?.angle ?? 0)) * DEG);
    context.fillStyle = color;
    context.strokeStyle = selected ? '#00ebff' : invalid ? INVALID : 'rgba(0,0,0,.35)';
    context.lineWidth = selected || invalid ? 8 : 3;
    if (!lock.standalone) {
        context.beginPath();
        context.roundRect(-width * 0.475, -lock.reach, width * 0.95, lock.reach, width * 0.3);
        context.fill();
        context.stroke();
    }
    context.beginPath();
    context.roundRect(-width * 0.86, -width * 0.75, width * 1.72, width * 1.5, width * 0.35);
    context.fillStyle = lock.standalone ? '#f4c542' : color;
    context.fill();
    context.stroke();
    if (lock.standalone) {
        // The latch's y axis is the way its stick slides.
        context.strokeStyle = '#6b4a00';
        context.lineWidth = 6;
        context.beginPath();
        context.moveTo(0, -width * 0.45);
        context.lineTo(0, width * 0.45);
        context.moveTo(-width * 0.3, width * 0.15);
        context.lineTo(0, width * 0.45);
        context.lineTo(width * 0.3, width * 0.15);
        context.stroke();
    }
    context.restore();
}

export type Highlight = {
    ring?: string; group?: Set<string>; lock?: { owner: string; index: number }; latch?: number;
    /** What has a problem: element ids, "owner:index" for locks, and latch positions. */
    invalid?: { rings: Set<string>; locks: Set<string>; latches: Point[] };
};

export function drawScene(context: CanvasRenderingContext2D, scene: Scene, highlight: Highlight): void {
    const locks = locksOf(scene);
    const singles = locks.filter(lock => lock.standalone);
    for (const ring of scene.rings) {
        if (!ring.node.active) continue;
        const own = locks.filter(lock => lock.node.parent === ring.node);
        // A lock sits under its owner's band and over its target.
        own.forEach((lock, index) => drawLock(context, lock, css(ring),
            highlight.lock?.owner === ring.objectId && highlight.lock.index === index,
            !!highlight.invalid?.locks.has(`${ring.objectId}:${index}`)));
        drawRing(context, ring,
            highlight.ring === ring.objectId || !!highlight.group?.has(ring.objectId), !!highlight.invalid?.rings.has(ring.objectId));
    }
    singles.forEach((pin, index) => drawLock(context, pin, '#f4c542', highlight.latch === index,
        !!highlight.invalid?.latches.some(at => at.x === pin.node.position.x && at.y === pin.node.position.y)));
}

/** Each element's id, the same size on screen at any zoom. `scale` is screen pixels per level unit. */
export function drawLabels(context: CanvasRenderingContext2D, scene: Scene, scale: number): void {
    context.save();
    context.font = `600 ${12 / scale}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.lineWidth = 4 / scale;
    context.strokeStyle = '#fff';
    context.fillStyle = '#263050';
    for (const ring of scene.rings) {
        if (!ring.node.active) continue;
        const { x, y } = ring.node.position;
        context.save();
        // Below the centre, clear of a selected ring's dot and a stick's latch. Level y is up, text is not.
        context.translate(x, y - ring.thickness - 12);
        context.scale(1, -1);
        context.strokeText(ring.objectId, 0, 0);
        context.fillText(ring.objectId, 0, 0);
        context.restore();
    }
    context.restore();
}

export function drawDot(context: CanvasRenderingContext2D, point: Point, radius: number, color: string): void {
    context.beginPath();
    context.arc(point.x, point.y, radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.lineWidth = 3;
    context.strokeStyle = '#263050';
    context.stroke();
}
