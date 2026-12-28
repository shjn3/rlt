import type { LevelData } from '#game/levels/LevelData';
import { buildScene } from '../game/scene';
import { bounds, centerOf, moveLevel, type Box } from './scale';

/** Lining elements up with each other, as Photoshop does layers. An element takes its latches along. */

export type Edge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type Axis = 'x' | 'y';

const AT: Record<Edge, { axis: Axis; of: (box: Box) => number }> = {
    left: { axis: 'x', of: box => box.left },
    center: { axis: 'x', of: box => centerOf(box).x },
    right: { axis: 'x', of: box => box.right },
    top: { axis: 'y', of: box => box.top },
    middle: { axis: 'y', of: box => centerOf(box).y },
    bottom: { axis: 'y', of: box => box.bottom },
};

/** Each element with the box round what is drawn of it. */
function boxes(level: LevelData, ids: string[]) {
    const scene = buildScene(level);
    return ids.flatMap(id => {
        const box = bounds(level, scene, new Set([id]));
        return box ? [{ id, box }] : [];
    });
}

function shift(level: LevelData, id: string, axis: Axis, by: number): void {
    moveLevel(level, axis === 'x' ? by : 0, axis === 'y' ? by : 0, new Set([id]));
}

/** Moves every element to that edge, or middle, of the box round them all. */
export function align(level: LevelData, ids: string[], edge: Edge): void {
    const items = boxes(level, ids);
    if (!items.length) return;
    const all: Box = {
        left: Math.min(...items.map(item => item.box.left)),
        right: Math.max(...items.map(item => item.box.right)),
        bottom: Math.min(...items.map(item => item.box.bottom)),
        top: Math.max(...items.map(item => item.box.top)),
    };
    const { axis, of } = AT[edge];
    for (const { id, box } of items) shift(level, id, axis, of(all) - of(box));
}

/** Spaces the middles evenly between the first and the last, which stay where they are. */
export function distribute(level: LevelData, ids: string[], axis: Axis): void {
    const items = boxes(level, ids)
        .map(({ id, box }) => ({ id, at: centerOf(box)[axis] }))
        .sort((a, b) => a.at - b.at);
    if (items.length < 3) return;
    const first = items[0].at, step = (items[items.length - 1].at - first) / (items.length - 1);
    items.forEach(({ id, at }, i) => shift(level, id, axis, first + step * i - at));
}
