/** Types for the game modules the editor runs. vite.config.ts maps each to the real file. */

declare module '#game/levels/LevelData' {
    export interface PointData { x: number; y: number }
    export interface SegmentData {
        shape: 'arc' | 'line' | 'bezier';
        center?: PointData; start?: PointData; end?: PointData; control1?: PointData; control2?: PointData;
        radiusX?: number; radiusY?: number; startAngle?: number; sweepAngle?: number;
        [key: string]: unknown;
    }
    export interface LockDefinition { targetId: string; position: PointData; angle: number }
    export type ShapeName = 'circle' | 'arc' | 'line' | 'bezier' | 'composite' | 'l-stick' | 'u-stick';
    export interface RingDefinition {
        id: string;
        shape: ShapeName;
        position: PointData;
        angle?: number;
        radiusX?: number;
        radiusY?: number;
        startAngle?: number;
        sweepAngle?: number;
        length?: number;
        legLength?: number;
        rightLegLength?: number;
        bendRadius?: number;
        latchPosition?: number;
        curveStart?: PointData;
        curveEnd?: PointData;
        control1?: PointData;
        control2?: PointData;
        segments?: SegmentData[];
        rotationMode?: 'fixed' | 'drag' | 'auto';
        rotationSpeed?: number;
        direction?: -1 | 1;
        stopAtPins?: boolean;
        minAngle?: number;
        maxAngle?: number;
        snapStep?: number;
        skinId?: number;
        color?: [number, number, number, number];
        solid?: boolean;
        colliderStep?: number;
        locks?: LockDefinition[];
        stops?: StopDefinition[];
    }
    export interface StopDefinition { angle: number; length?: number; inward?: boolean }
    export interface LevelData {
        version: 1;
        id: string;
        mode?: 'ball' | 'ring-release';
        chapter?: number;
        thickness?: number;
        singleLatches?: LockDefinition[];
        markers?: PointData[];
        rings: RingDefinition[];
    }
}

declare module '#game/levels/LevelParser' {
    import type { LevelData } from '#game/levels/LevelData';
    export function parseLevelData(raw: unknown): LevelData;
}

declare module '#game/levels/RingBuilder' {
    import type { RingDefinition } from '#game/levels/LevelData';
    import type { RingObject } from '#game/RingObject';
    export class RingBuilder { configure(ring: RingObject, data: RingDefinition, thickness?: number): void; }
}

declare module '#game/themes/RingSkin' {
    export enum RingSkinId { Orange = 1, Cyan = 2, Green = 3, Blue = 4, Purple = 5, Red = 6, DarkGreen = 7, DarkBlue = 8 }
    export function ringSkinColor(id: number): { r: number; g: number; b: number; a: number };
}

declare module '#game/config/GameSettings' {
    export const GameSettings: { readonly ring: { readonly thickness: number; readonly stopLength: number } };
}

declare module '#game/gameplay/elements/ring/geometry/RingStops' {
    import type { Vec2 } from 'cc';
    export interface RingStop { angle: number; length: number; inward: boolean }
    export function stopPaths(config: object): Vec2[][];
}

declare module '#game/gameplay/elements/ring/interaction/ElementLinks' {
    import type { LevelData } from '#game/levels/LevelData';
    import type { RingObject } from '#game/RingObject';
    import type { RingLock } from '#game/RingLock';
    export class ElementLinks {
        constructor(level: LevelData, rings: RingObject[]);
        readonly hasSingles: boolean;
        canRelease(ring: RingObject): boolean;
        letGo(moved: RingObject): RingObject[];
        detach(source: RingObject): (RingObject | RingLock)[];
    }
}

declare module '#game/gameplay/elements/ring/interaction/RingPinStops' {
    import type { RingObject } from '#game/RingObject';
    export function pinStops(ring: RingObject, rings: RingObject[]): { min: number; max: number };
}

declare module '#game/gameplay/elements/ring/geometry/RingGeometry' {
    import type { Vec2 } from 'cc';
    export enum RingShape { Circle, Arc, Line, Bezier, Composite, LStick, UStick }
    export enum SegmentShape { Arc, Line, Bezier }
    export function distanceToBand(paths: Vec2[][], point: Vec2, thickness: number): number;
}

declare module '#game/gameplay/elements/ring/geometry/RingSegment' {
    export class RingSegment { }
}

declare module '#game/gameplay/elements/ring/geometry/RingShapes' {
    import type { Vec2 } from 'cc';
    export const RING_SHAPE_COMPONENTS: (new () => { buildPaths(config: object): Vec2[][] })[];
}
