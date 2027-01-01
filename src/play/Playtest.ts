import { Vec2 } from 'cc';
import type { LevelData } from '#game/levels/LevelData';
import { RingObject, RingRotation } from '#game/RingObject';
import { buildScene, locksOf, type Scene } from '../game/scene';
import type { Point } from '../view/camera';

/** Plays a level with the game's collision and release code. */
export class Playtest {
    readonly scene: Scene;
    moves = 0;
    collision: Point | null = null;
    private active: RingObject | null = null;
    private previous: Point = { x: 0, y: 0 };
    private frame = 0;
    private last = 0;

    constructor(readonly level: LevelData, private readonly changed: () => void, animate = true) {
        this.scene = buildScene(level);
        this.scene.board.on('elementCollision', (point: Point) => { this.collision = point; });
        if (animate && this.scene.rings.some(ring => ring.rotationMode === RingRotation.Auto)) {
            this.frame = requestAnimationFrame(time => this.spin(time));
        }
    }

    get cleared(): boolean {
        return !this.scene.rings.some(ring => ring.node.active) && !this.scene.links.hasSingles;
    }

    stop(): void { cancelAnimationFrame(this.frame); }

    down(point: Point): void {
        let nearest = Infinity;
        this.collision = null;
        for (const ring of this.scene.rings) {
            if (!ring.node.active || !ring.canDrag()) continue;
            const distance = ring.distanceTo(point);
            if (distance > ring.hitPadding || distance >= nearest) continue;
            nearest = distance;
            this.active = ring;
        }
        this.previous = point;
    }

    move(point: Point): void {
        const ring = this.active;
        // A held ring cannot turn.
        if (!ring || (ring.blocked && !ring.slide)) return;
        if (ring.slide) {
            ring.slide(new Vec2(point.x - this.previous.x, point.y - this.previous.y));
        } else {
            const { x, y } = ring.node.position;
            const delta = Math.atan2(point.y - y, point.x - x) - Math.atan2(this.previous.y - y, this.previous.x - x);
            ring.setAngle(ring.node.angle + ((delta * 180 / Math.PI + 540) % 360) - 180);
        }
        this.previous = point;
        this.changed();
    }

    up(): void {
        const ring = this.active;
        this.active = null;
        this.collision = null;
        if (!ring) return;
        this.moves++;
        if (!ring.slide && ring.snapStep > 0) ring.setAngle(Math.round(ring.node.angle / ring.snapStep) * ring.snapStep);
        this.tryRelease(ring);
        this.changed();
    }

    /** Locks that still hold something. */
    get holding(): number {
        return locksOf(this.scene).filter(lock => lock.holding).length;
    }

    /** Lets go of an element. True when that broke something. */
    tryRelease(ring: RingObject): boolean {
        const free = this.scene.links.letGo(ring);
        if (free.length) this.release(free);
        return free.length > 0;
    }

    /** Breaks the rings, then everything that was only held by what broke. */
    private release(first: RingObject[]): void {
        for (const ring of first) ring.releasing = true;
        let sources = first;
        while (sources.length) {
            const freed = sources.flatMap(source => {
                const items = this.scene.links.detach(source);
                for (const item of items) if (item instanceof RingObject) item.releasing = true;
                source.node.active = false;
                return items;
            });
            sources = [];
            for (const item of freed) {
                if (item instanceof RingObject) sources.push(item);
                else item.node.active = false;
            }
        }
    }

    private spin(time: number): void {
        const seconds = this.last ? Math.min(0.05, (time - this.last) / 1000) : 0;
        this.last = time;
        for (const ring of this.scene.rings) {
            if (ring.node.active && ring.rotationMode === RingRotation.Auto) {
                ring.setAngle(ring.node.angle + ring.rotationSpeed * seconds);
            }
        }
        this.changed();
        this.frame = requestAnimationFrame(next => this.spin(next));
    }
}
