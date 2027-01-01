import { Color, Component, Vec2, Vec3 } from 'cc';
import { distanceToBand, RingShape } from '#game/gameplay/elements/ring/geometry/RingGeometry';
import { RingSegment } from '#game/gameplay/elements/ring/geometry/RingSegment';
import { stopPaths, type RingStop } from '#game/gameplay/elements/ring/geometry/RingStops';
import { RING_SHAPE_COMPONENTS } from '#game/gameplay/elements/ring/geometry/RingShapes';
import { RingSkinId } from '#game/themes/RingSkin';
import { RingLock } from './RingLock';

export { RingShape, SegmentShape } from '#game/gameplay/elements/ring/geometry/RingGeometry';
export { RingSegment } from '#game/gameplay/elements/ring/geometry/RingSegment';
export { RingSkinId } from '#game/themes/RingSkin';

export enum RingRotation { Fixed, Drag, Auto }

/** The game's RingObject without rendering or input. Keep its movement rules in step with the game's. */
export class RingObject extends Component {
    shapeType = RingShape.Arc;
    radiusX = 180;
    radiusY = 180;
    startAngle = 20;
    sweepAngle = 320;
    length = 360;
    legLength = 120;
    rightLegLength = 0;
    bendRadius = 44;
    latchPosition = 0.5;
    ringMaterial = null;
    curveStart = new Vec2();
    curveEnd = new Vec2();
    control1 = new Vec2();
    control2 = new Vec2();
    segments: RingSegment[] = [];
    stops: RingStop[] = [];
    thickness = 32;
    pivotOffset = new Vec2();
    rotationMode = RingRotation.Drag;
    rotationSpeed = 90;
    pinStops?: { min: number; max: number };
    useAngleLimits = false;
    minAngle = -180;
    maxAngle = 180;
    snapStep = 0;
    skinId = RingSkinId.Orange;
    useCustomColor = false;
    strokeColor = new Color();
    colliderStep = 18;
    hitPadding = 12;
    solid = true;
    objectId = '';
    slide?: (delta: Vec2) => void;
    limitRotation?: (angle: number) => number;
    releasing = false;
    bandReach = 0;
    /** The band and then the stops. */
    centerlines: Vec2[][] = [];
    bandPaths: Vec2[][] = [];

    redraw(): void {
        const shape = new (RING_SHAPE_COMPONENTS[this.shapeType])();
        this.bandPaths = shape.buildPaths(this);
        this.centerlines = this.bandPaths.concat(stopPaths(this));
        this.bandReach = 0;
        for (const path of this.centerlines) {
            for (const point of path) this.bandReach = Math.max(this.bandReach, point.length() + this.thickness / 2);
        }
    }

    get blocked(): boolean {
        return this.node.children.some(child => child.active && child.getComponent(RingLock)?.holding);
    }

    canDrag(): boolean {
        return !this.releasing && (this.rotationMode === RingRotation.Drag || this.blocked);
    }

    distanceTo(world: { x: number; y: number }): number {
        const { x, y } = this.node.position;
        const a = -this.node.angle * Math.PI / 180;
        const dx = world.x - x, dy = world.y - y;
        const local = new Vec2(dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a));
        return distanceToBand(this.centerlines, local, this.thickness);
    }

    distanceToSolidLocal(point: Vec2): number {
        return this.solid ? distanceToBand(this.centerlines, point, this.thickness) : Infinity;
    }

    impactPoint(): Vec3 {
        const path = this.centerlines[0];
        const point = path[Math.floor(path.length / 2)];
        return new Vec3(this.node.position.x + point.x, this.node.position.y + point.y);
    }

    setAngle(value: number): void {
        if (this.pinStops) {
            const limited = Math.max(this.pinStops.min, Math.min(this.pinStops.max, value));
            if (limited !== value) this.node.parent?.emit('elementCollision', this.impactPoint());
            value = limited;
        }
        const clamped = this.useAngleLimits ? Math.max(this.minAngle, Math.min(this.maxAngle, value)) : value;
        if (Math.abs(clamped - this.node.angle) < 0.0001) return;
        this.node.angle = this.limitRotation?.(clamped) ?? clamped;
    }
}
