import type { LevelData } from '#game/levels/LevelData';
import { isStick } from '../edit/elements';

/** What the level list can be narrowed to, besides a number. */
export interface Listed {
    /** Undefined while the level is still being read. */
    data?: LevelData;
    dirty: boolean;
    problem: string;
}

const KINDS: [string, (level: Listed) => boolean][] = [
    ['All levels', () => true],
    ['Valid', level => !!level.data && !level.problem],
    ['Invalid', level => !!level.problem],
    ['Unsaved', level => level.dirty],
    ['With sticks', level => !!level.data?.rings.some(ring => isStick(ring.shape))],
    ['With locks', level => !!level.data?.rings.some(ring => ring.locks?.length)],
    ['With latches', level => !!level.data?.singleLatches?.length],
];

/** A number to search for and a kind to show. */
export class LevelFilter {
    private readonly search = document.createElement('input');
    private readonly kind = document.createElement('select');

    constructor(root: HTMLElement, changed: () => void) {
        this.search.type = 'search';
        this.search.placeholder = 'Level number';
        this.search.setAttribute('aria-label', 'Search by level number');
        this.search.oninput = changed;
        this.kind.setAttribute('aria-label', 'Filter levels');
        KINDS.forEach(([name], i) => this.kind.add(new Option(name, String(i))));
        this.kind.onchange = () => {
            // Left focused, it would swallow the shortcuts.
            this.kind.blur();
            changed();
        };
        root.append(this.search, this.kind);
    }

    matches(n: number, level: Listed): boolean {
        const wanted = this.search.value.trim();
        return (!wanted || String(n).startsWith(wanted)) && KINDS[Number(this.kind.value)][1](level);
    }
}
