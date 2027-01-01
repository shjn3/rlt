import type { LevelData, LockDefinition, PointData, RingDefinition } from '#game/levels/LevelData';
import { buildScene } from '../game/scene';
import { freeId, localToWorld, round, worldToLocal, type Selection } from './elements';
import { bounds } from './scale';

/** The way the line runs: a copy across a vertical line is flipped left to right. */
export type MirrorLine = 'vertical' | 'horizontal';

/** How far the copy is kept from the selection when the board's centre line runs through it. */
const GAP = 20;

const degrees = (angle: number) => round(((angle % 360) + 360) % 360) % 360;
/** An element's own angle, written from -180 to 180 as the turn dot leaves it. */
const heading = (angle: number) => {
    const turned = degrees(angle);
    return turned > 180 ? round(turned - 360) : turned;
};
const along = (angle: number, length: number): PointData =>
    ({ x: Math.cos(angle * Math.PI / 180) * length, y: Math.sin(angle * Math.PI / 180) * length });

/** Turns `ring`, a copy of `source`, into its reflection. `flip` reflects a point of the level. */
function reflect(ring: RingDefinition, source: RingDefinition, line: MirrorLine,
    flip: (point: PointData) => PointData): void {
    const vertical = line === 'vertical';
    const angle = source.angle ?? 0;
    ring.position = flip(source.position);
    if (ring.shape === 'l-stick') {
        // A reflected L is an L with its arm and leg exchanged.
        const length = source.length ?? 360, leg = source.legLength ?? 120;
        const corner = flip(localToWorld(source, { x: length / 2, y: 0 }));
        ring.length = leg;
        ring.legLength = length;
        ring.angle = heading(vertical ? 90 - angle : -90 - angle);
        const half = along(ring.angle, leg / 2);
        ring.position = { x: round(corner.x - half.x), y: round(corner.y - half.y) };
        return;
    }
    if (ring.shape === 'u-stick') {
        if (ring.rightLegLength !== undefined) {
            [ring.legLength, ring.rightLegLength] = [ring.rightLegLength, ring.legLength ?? 120];
        }
        ring.angle = heading(vertical ? -angle : 180 - angle);
        return;
    }
    ring.angle = heading(-angle);
    // The rest is flipped in the element's own coordinates.
    const local = ({ x, y }: PointData) => vertical ? { x: round(-x), y } : { x, y: round(-y) };
    const arc = (start: number, sweep: number) => degrees((vertical ? 180 : 0) - start - sweep);
    if (ring.shape === 'arc') ring.startAngle = arc(ring.startAngle ?? 20, ring.sweepAngle ?? 320);
    for (const stop of ring.stops ?? []) stop.angle = degrees((vertical ? 180 : 0) - stop.angle);
    if (ring.shape === 'bezier') {
        ring.curveStart = local(ring.curveStart ?? { x: -180, y: 0 });
        ring.control1 = local(ring.control1 ?? { x: -90, y: 140 });
        ring.control2 = local(ring.control2 ?? { x: 90, y: 140 });
        ring.curveEnd = local(ring.curveEnd ?? { x: 180, y: 0 });
    }
    for (const segment of ring.segments ?? []) {
        if (segment.shape === 'arc') {
            segment.center = local(segment.center ?? { x: 0, y: 0 });
            segment.startAngle = arc(segment.startAngle ?? 0, segment.sweepAngle ?? 90);
        } else {
            segment.start = local(segment.start ?? { x: -100, y: 0 });
            segment.end = local(segment.end ?? { x: 100, y: 0 });
            if (segment.shape === 'bezier') {
                segment.control1 = local(segment.control1 ?? { x: -50, y: 100 });
                segment.control2 = local(segment.control2 ?? { x: 50, y: 100 });
            }
        }
    }
}

/**
 * Adds a reflected copy of the chosen elements, with their latches and the locks between them, and returns
 * it selected. The line is the board's centre line, or beside the selection when that runs through it.
 */
export function mirrorCopy(level: LevelData, ids: string[], line: MirrorLine): Selection {
    const chosen = new Set(ids);
    const box = bounds(level, buildScene(level), chosen);
    const sources = level.rings.filter(ring => chosen.has(ring.id));
    if (!box || !sources.length) return null;
    const vertical = line === 'vertical';
    const clear = vertical ? box.left > 0 || box.right < 0 : box.bottom > 0 || box.top < 0;
    const at = clear ? 0 : vertical ? box.right + GAP : box.bottom - GAP;
    const flip = ({ x, y }: PointData) => vertical
        ? { x: round(2 * at - x), y }
        : { x, y: round(2 * at - y) };
    const pins = (level.singleLatches ?? []).filter(pin => chosen.has(pin.targetId));
    const renamed = new Map<string, string>();
    const copies = sources.map(source => {
        const ring = structuredClone(source);
        reflect(ring, source, line, flip);
        ring.id = freeId(level, source.id);
        renamed.set(source.id, ring.id);
        // Added at once, so the next copy is given another name.
        level.rings.push(ring);
        return ring;
    });
    copies.forEach((ring, i) => {
        const source = sources[i];
        const locks: LockDefinition[] = (source.locks ?? []).filter(lock => renamed.has(lock.targetId)).map(lock => {
            const local = worldToLocal(ring, flip(localToWorld(source, lock.position)));
            return {
                targetId: renamed.get(lock.targetId)!,
                position: { x: round(local.x), y: round(local.y) },
                angle: degrees((vertical ? 0 : 180) - lock.angle),
            };
        });
        if (locks.length) ring.locks = locks;
        else delete ring.locks;
    });
    for (const pin of pins) {
        level.singleLatches!.push({
            targetId: renamed.get(pin.targetId)!, position: flip(pin.position),
            angle: degrees((vertical ? 180 : 0) - pin.angle),
        });
    }
    const added = [...renamed.values()];
    return added.length > 1 ? { kind: 'group', ids: added } : { kind: 'ring', index: level.rings.length - 1 };
}
