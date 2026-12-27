import type { LevelData, RingDefinition } from '#game/levels/LevelData';
import { ringSkinColor } from '#game/themes/RingSkin';
import { isStick, SHAPES, SKIN_NAMES } from '../edit/elements';

type Row = [label: string, count: number, sub?: boolean, swatch?: string];

/** How many colours the elements wear, then how many wear each. One with its own `color` counts as custom. */
function byColor(rings: RingDefinition[]): Row[] {
    const rows: Row[] = SKIN_NAMES.map((name, i): Row => {
        const { r, g, b } = ringSkinColor(i + 1);
        const count = rings.filter(ring => !ring.color && (ring.skinId ?? 1) === i + 1).length;
        return [name, count, true, `rgb(${r},${g},${b})`];
    });
    rows.push(['custom', rings.filter(ring => ring.color).length, true]);
    const used = rows.filter(([, count]) => count);
    return [['Colors', used.length], ...used];
}

/** What a level is made of: its rings and sticks by shape, then what holds them, and its colours. */
export function levelStats(level: LevelData): Row[] {
    const sticks = level.rings.filter(ring => isStick(ring.shape));
    const rings = level.rings.filter(ring => !isStick(ring.shape));
    // Shapes without an add button, such as composite, are listed when a level uses them.
    const byShape = (list: RingDefinition[], stick: boolean): Row[] =>
        [...new Set([...SHAPES, ...list.map(ring => ring.shape)])]
            .filter(shape => isStick(shape) === stick)
            .map(shape => [shape, list.filter(ring => ring.shape === shape).length, true] as Row)
            .filter(([, count]) => count);
    return [
        ['Elements', level.rings.length],
        ['Rings', rings.length],
        ...byShape(rings, false),
        ['Sticks', sticks.length],
        ...byShape(sticks, true),
        ['Locks', level.rings.reduce((total, ring) => total + (ring.locks?.length ?? 0), 0)],
        ['Single latches', level.singleLatches?.length ?? 0],
        ['Markers', level.markers?.length ?? 0],
        ...byColor(level.rings),
    ];
}

export function showStats(root: HTMLElement, level: LevelData): void {
    const lines = levelStats(level).map(([label, count, sub, swatch]) => {
        const line = document.createElement('div');
        line.className = sub ? 'stat sub' : 'stat';
        const name = document.createElement('span'), value = document.createElement('span');
        name.textContent = label;
        value.textContent = String(count);
        if (swatch) {
            const dot = document.createElement('i');
            dot.style.background = swatch;
            name.prepend(dot);
        }
        line.append(name, value);
        return line;
    });
    root.replaceChildren(...lines);
}
