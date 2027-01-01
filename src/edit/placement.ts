import type { LevelData, RingDefinition } from '#game/levels/LevelData';
import { buildScene, type Scene } from '../game/scene';
import type { Point } from '../view/camera';
import { drawDot, drawScene } from '../view/draw';
import { addRing, isStick, moveRing, type Selection } from './elements';
import { scaleLevel } from './scale';
import { magnet, onGrid, targets } from './snap';
import { turnStick } from './sticks';

/** Shapes that can be turned before they are placed; a circle looks the same however it is turned. */
export const turnable = (tool: Tool | null): boolean =>
    tool === 'arc' || tool === 'line' || tool === 'l-stick' || tool === 'u-stick';

/** What a creation tool puts on the board. */
export type Tool = RingDefinition['shape'] | 'marker';

/** A creation tool in hand: a faded element follows the pointer, and a click leaves it there. */
export class Placement {
    tool: Tool | null = null;
    /** Where it would land, or null while the pointer is off the board. */
    at: Point | null = null;
    /** How big the next element is, in percent of the usual size. Kept from one tool to the next. */
    size = 100;
    /** How far the next arc or stick is turned, in degrees. Kept like the size. */
    angle = 0;

    /** One step of 10% bigger or smaller, within what a corner drag allows. */
    resize(steps: number): void {
        this.size = Math.max(20, Math.min(500, this.size + steps * 10));
    }

    /** One step of 45°, anticlockwise for positive steps. */
    turn(steps: number): void {
        this.angle = (this.angle + steps * 45 + 360) % 360;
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
        // Written from -180 to 180, as the turn dot leaves it.
        if (turnable(this.tool) && this.angle) {
            const angle = this.angle > 180 ? this.angle - 360 : this.angle;
            // A stick's latches turn with it.
            if (isStick(ring.shape)) turnStick(level, ring, angle);
            else ring.angle = angle;
        }
        moveRing(level, index, this.at!.x, this.at!.y);
        return { kind: 'ring', index };
    }
}
