import type { LevelData, RingDefinition } from '#game/levels/LevelData';
import { buildScene, type Scene } from '../game/scene';
import type { Point } from '../view/camera';
import { drawDot, drawScene } from '../view/draw';
import { addRing, moveRing, type Selection } from './elements';
import { scaleLevel } from './scale';
import { magnet, onGrid, targets } from './snap';

/** What a creation tool puts on the board. */
export type Tool = RingDefinition['shape'] | 'marker';

/** A creation tool in hand: a faded element follows the pointer, and a click leaves it there. */
export class Placement {
    tool: Tool | null = null;
    /** Where it would land, or null while the pointer is off the board. */
    at: Point | null = null;
    /** How big the next element is, in percent of the usual size. Kept from one tool to the next. */
    size = 100;

    /** One step of 10% bigger or smaller, within what a corner drag allows. */
    resize(steps: number): void {
        this.size = Math.max(20, Math.min(500, this.size + steps * 10));
    }

    /** Follows the pointer, caught by the magnet and grid as a dragged element is. */
    follow(point: Point, level: LevelData, scene: Scene, reach: number, grid: number): void {
        const caught = magnet(point, [{ x: 0, y: 0 }], targets(level, scene), reach, grid);
        this.at = reach || grid ? caught.point : onGrid(point, 0);
    }

    draw(context: CanvasRenderingContext2D, level: LevelData): void {
        if (!this.tool || !this.at) return;
        context.save();
        context.globalAlpha = 0.5;
        if (this.tool === 'marker') drawDot(context, this.at, 26, '#ffc544');
        else {
            // Added to a copy, so it has the colour and name the real one will get.
            const copy = structuredClone(level);
            const only = this.add(copy);
            const ring = copy.rings[only.index];
            copy.rings = [ring];
            copy.singleLatches = copy.singleLatches?.filter(pin => pin.targetId === ring.id);
            drawScene(context, buildScene(copy), {});
        }
        context.restore();
    }

    /** Creates the element where the ghost is and returns it selected. */
    place(level: LevelData): Selection {
        if (!this.tool || !this.at) return null;
        if (this.tool !== 'marker') return this.add(level);
        (level.markers ??= []).push({ ...this.at });
        return { kind: 'marker', index: level.markers.length - 1 };
    }

    private add(level: LevelData): { kind: 'ring'; index: number } {
        addRing(level, this.tool as RingDefinition['shape']);
        const index = level.rings.length - 1;
        const ring = level.rings[index];
        if (this.size !== 100) scaleLevel(level, this.size / 100, { ...ring.position }, new Set([ring.id]));
        moveRing(level, index, this.at!.x, this.at!.y);
        return { kind: 'ring', index };
    }
}
