import type { LevelData, RingDefinition, ShapeName } from '#game/levels/LevelData';
import { solve } from '../check/solve';
import { validate } from '../check/validate';
import { freeId, isStick, lockAngle, round, SHAPES } from './elements';
import { fitLatches } from './sticks';

export interface RandomOptions {
    min: number;
    max: number;
    /** How much of the level each shape takes, relative to the others. 0 leaves it out. */
    percents: Partial<Record<ShapeName, number>>;
    /** Draws new percents for every level, among the shapes that are not left out. */
    shuffle: boolean;
    /** The ring skins to use; at least two, so linked elements can differ. */
    colors: number[];
}

/** As many as the screen holds at the campaign's size: 3 across, 5 down. */
export const MOST = 15;
const COLUMNS = 3, ROWS = 5;
const CELL = 340, WIDTH = 1040, HEIGHT = 1700;
/** The ring skins the game has. */
export const SKINS = [1, 2, 3, 4, 5, 6, 7, 8];
const SOLVE_MILLIS = 2500;

interface Cell { column: number; row: number }
interface Node extends Cell { shape: ShapeName; parent?: Node }

const between = (low: number, high: number) => low + Math.floor(Math.random() * (high - low + 1));
const any = <T>(list: T[]): T => list[between(0, list.length - 1)];

function shuffled<T>(list: T[]): T[] {
    for (let i = list.length - 1; i > 0; i--) {
        const j = between(0, i);
        [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
}

/** A colour other than `avoid`, among those the level has used least, so all of them turn up. */
function colour(level: LevelData, colors: number[], avoid?: number): number {
    const used = (skin: number) => level.rings.filter(ring => ring.skinId === skin).length;
    const allowed = colors.filter(skin => skin !== avoid);
    const least = Math.min(...allowed.map(used));
    return any(allowed.filter(skin => used(skin) === least));
}

/** How many of each shape, by percent; the leftovers go to the largest remainders. */
export function share(options: RandomOptions, count: number): ShapeName[] {
    const used = SHAPES.filter(shape => (options.percents[shape] ?? 0) > 0);
    const weights = used.map(shape => options.shuffle ? Math.random() + 0.05 : options.percents[shape]!);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const exact = weights.map(weight => weight / total * count);
    const taken = exact.map(Math.floor);
    // Shuffled first, so equal shares take turns at the leftovers.
    const order = shuffled(exact.map((value, i) => [Math.round((value - Math.floor(value)) * 1000), i])).sort((a, b) => b[0] - a[0]);
    const left = count - taken.reduce((sum, value) => sum + value, 0);
    for (const [, i] of order.slice(0, left)) taken[i]++;
    return used.flatMap((shape, i) => Array<ShapeName>(taken[i]).fill(shape));
}

/** The smallest grid for `count`, and so the largest cells. */
function grid(count: number): { columns: number; rows: number; size: number } {
    let best = { columns: COLUMNS, rows: ROWS, size: 0 };
    for (let columns = 1; columns <= COLUMNS; columns++) {
        const rows = Math.ceil(count / columns);
        const size = Math.min(CELL, WIDTH / columns, HEIGHT / rows);
        if (rows <= ROWS && size > best.size) best = { columns, rows, size };
    }
    return best;
}

/**
 * Grows the rings as trees over neighbouring cells: each parent holds its children with a lock. Circles and
 * beziers can only be let go by their holder, so they start trees or end them; arcs can be anywhere.
 */
function plant(shapes: ShapeName[], free: Cell[]): Node[] | null {
    if (!shapes.length) return [];
    const arcs = shapes.filter(shape => shape === 'arc');
    const others = shuffled(shapes.filter(shape => shape !== 'arc'));
    // Every tree needs an arc to turn, or nothing in it can start.
    const trees = others.length ? Math.min(others.length, arcs.length) : 1;
    if (!trees) return null;
    const roots = others.length ? others.splice(0, trees) : arcs.splice(0, 1);
    if (others.includes('bezier')) return null;
    const nodes: Node[] = [];
    const take = (cell: Cell, shape: ShapeName, parent?: Node) => {
        free.splice(free.indexOf(cell), 1);
        nodes.push({ ...cell, shape, parent });
    };
    const beside = (node: Node) => free.filter(cell => Math.abs(cell.column - node.column) + Math.abs(cell.row - node.row) === 1);
    for (const shape of roots) take(any(free), shape);
    const childless = (node: Node) => !nodes.some(other => other.parent === node);
    // Arcs first, so there are branches to hang the rest on.
    for (const shape of [...arcs, ...others]) {
        let parents = nodes.filter(node => (!node.parent || node.shape === 'arc') && beside(node).length);
        const bare = parents.filter(node => !node.parent && childless(node));
        if (bare.length) parents = bare;
        if (!parents.length) return null;
        const parent = any(parents);
        take(any(beside(parent)), shape, parent);
    }
    return nodes;
}

function build(options: RandomOptions): LevelData | null {
    const shapes = share(options, between(options.min, options.max));
    const { columns, rows, size } = grid(shapes.length);
    const free: Cell[] = [];
    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) free.push({ column, row });
    }
    const nodes = plant(shapes.filter(shape => !isStick(shape)), free);
    if (!nodes) return null;
    const level: LevelData = { version: 1, id: 'random', mode: 'ring-release', rings: [] };
    const at = ({ column, row }: Cell) =>
        ({ x: round((column - (columns - 1) / 2) * size), y: round(((rows - 1) / 2 - row) * size) });
    const radius = round(size * 0.386);
    /** `holder` is the element with a lock on this one: the two never share a colour. */
    const add = (ring: RingDefinition, holder?: RingDefinition) => {
        level.rings.push({ ...ring, rotationMode: 'drag', skinId: colour(level, options.colors, holder?.skinId), solid: true });
        return level.rings[level.rings.length - 1];
    };
    const made = new Map<Node, RingDefinition>();
    // Owners come before what they hold, so their locks are painted over it.
    for (const node of nodes) {
        const ring = add({ id: freeId(level, node.shape), shape: node.shape, position: at(node), angle: 0 },
            node.parent && made.get(node.parent));
        made.set(node, ring);
        if (node.shape === 'bezier') {
            // An S through the middle, where the lock handles start.
            ring.curveStart = { x: -radius, y: 0 };
            ring.control1 = { x: round(-radius / 3), y: radius };
            ring.control2 = { x: round(radius / 3), y: -radius };
            ring.curveEnd = { x: radius, y: 0 };
        } else {
            ring.radiusX = radius;
        }
        if (!node.parent) {
            if (node.shape === 'arc') Object.assign(ring, { startAngle: between(0, 359), sweepAngle: 294 });
            continue;
        }
        const owner = made.get(node.parent)!;
        const dx = ring.position.x - owner.position.x, dy = ring.position.y - owner.position.y;
        const reach = (Math.hypot(dx, dy) - radius) / Math.hypot(dx, dy);
        const position = { x: round(dx * reach), y: round(dy * reach) };
        (owner.locks ??= []).push({ targetId: ring.id, position, angle: lockAngle(position) });
        if (node.shape === 'arc') {
            // The gap starts turned away from the lock, so the arc is held.
            const toOwner = Math.atan2(-dy, -dx) * 180 / Math.PI;
            const gap = toOwner + between(70, 290);
            Object.assign(ring, { startAngle: Math.round((gap + 33 + 720) % 360), sweepAngle: 294 });
        }
    }
    for (const shape of shuffled(shapes.filter(isStick))) {
        const cell = any(free);
        free.splice(free.indexOf(cell), 1);
        const ring = add({ id: freeId(level, shape), shape, position: at(cell), angle: any([0, 90, 180, 270]) });
        ring.length = Math.round(size * 0.66);
        if (shape !== 'line') ring.legLength = Math.round(size * 0.3);
        fitLatches(level, ring);
    }
    return level;
}

/** One try: a level with nothing to report that the solver can clear, or null. */
export function attempt(options: RandomOptions, number: number): LevelData | null {
    const level = build(options);
    if (!level || validate(level, number).length) return null;
    return solve(level, SOLVE_MILLIS).solved ? level : null;
}
