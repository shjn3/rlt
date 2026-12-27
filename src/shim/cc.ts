/** The few engine types the game's level code needs, without the engine. */

export class Vec2 {
    constructor(public x = 0, public y = 0) { }
    clone(): Vec2 { return new Vec2(this.x, this.y); }
    set(x: number | { x: number; y: number }, y = 0): this {
        if (typeof x === 'number') { this.x = x; this.y = y; } else { this.x = x.x; this.y = x.y; }
        return this;
    }
    length(): number { return Math.hypot(this.x, this.y); }
    lengthSqr(): number { return this.x * this.x + this.y * this.y; }
    normalize(): this { const l = this.length() || 1; this.x /= l; this.y /= l; return this; }
    multiplyScalar(s: number): this { this.x *= s; this.y *= s; return this; }
    static distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }
    static lerp(out: Vec2, a: Vec2, b: Vec2, t: number): Vec2 {
        return out.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    }
}

export class Vec3 {
    constructor(public x = 0, public y = 0, public z = 0) { }
    clone(): Vec3 { return new Vec3(this.x, this.y, this.z); }
    length(): number { return Math.hypot(this.x, this.y, this.z); }
}

export class Color {
    constructor(public r = 0, public g = 0, public b = 0, public a = 255) { }
    static readonly WHITE = new Color(255, 255, 255, 255);
}

export class Component {
    node!: Node;
    getComponent<T>(type: new () => T): T | null { return this.node.getComponent(type); }
}

/** Positions and angles only: the editor never scales a node. */
export class UITransform {
    constructor(private readonly node: Node) { }

    convertToWorldSpaceAR(point: Vec3): Vec3 {
        let { x, y } = point;
        for (let node: Node | null = this.node; node; node = node.parent) {
            const a = node.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
            [x, y] = [node.position.x + x * c - y * s, node.position.y + x * s + y * c];
        }
        return new Vec3(x, y);
    }

    convertToNodeSpaceAR(world: Vec3): Vec3 {
        const chain: Node[] = [];
        for (let node: Node | null = this.node; node; node = node.parent) chain.unshift(node);
        let { x, y } = world;
        for (const node of chain) {
            const a = node.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
            const dx = x - node.position.x, dy = y - node.position.y;
            [x, y] = [dx * c + dy * s, dy * c - dx * s];
        }
        return new Vec3(x, y);
    }
}

type Listener = (...args: any[]) => void;

export class Node {
    parent: Node | null = null;
    children: Node[] = [];
    active = true;
    layer = 0;
    angle = 0;
    position = new Vec3();
    readonly worldScale = new Vec3(1, 1, 1);
    private components: object[] = [];
    private listeners = new Map<string, Listener[]>();

    constructor(public name = '') { }

    get worldPosition(): Vec3 { return new UITransform(this).convertToWorldSpaceAR(new Vec3()); }

    setPosition(x: number | Vec3, y = 0): void {
        this.position = typeof x === 'number' ? new Vec3(x, y) : x.clone();
    }

    addChild(child: Node): void { child.parent = this; this.children.push(child); }

    addComponent<T>(type: new () => T): T {
        const component = new type();
        (component as { node: Node }).node = this;
        this.components.push(component as object);
        return component;
    }

    getComponent<T>(type: new (...args: any[]) => T): T | null {
        if (type as unknown === UITransform) return new UITransform(this) as T;
        return (this.components.find(item => item instanceof type) as T) ?? null;
    }

    on(name: string, listener: Listener): void { this.listeners.set(name, [...this.listeners.get(name) ?? [], listener]); }
    emit(name: string, ...args: unknown[]): void { this.listeners.get(name)?.forEach(listener => listener(...args)); }
    destroy(): void {
        if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
        this.parent = null;
    }
}

export const _decorator = {
    ccclass: (_name: string) => <T>(type: T): T => type,
    property: (..._args: any[]): any => _args.length > 1 && typeof _args[1] === 'string' ? undefined : () => undefined,
};

export const Enum = <T>(value: T): T => value;
