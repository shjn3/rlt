import type { LevelData, ShapeName } from '#game/levels/LevelData';
import { ringSkinColor } from '#game/themes/RingSkin';
import { SHAPES, SKIN_NAMES } from '../edit/elements';
import { attempt, MOST, SKINS, type RandomOptions } from '../edit/random';
import { dialogOpen } from './dialog';

const KEY = 'level-editor.random';
/** How long to keep trying before giving up. */
const PATIENCE = 20000;

const DEFAULTS: RandomOptions = {
    min: 3, max: 6, shuffle: false, colors: SKINS,
    percents: { circle: 15, arc: 55, line: 10, 'l-stick': 10, 'u-stick': 10, bezier: 0 },
};

function saved(): RandomOptions {
    try {
        return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
        return DEFAULTS;
    }
}

/** The panel that asks what a random level holds, then makes one. `use` takes the result. */
export function bindRandom(number: () => number, use: (level: LevelData, replace: boolean) => void): void {
    const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
    const dialog = get<HTMLDialogElement>('random');
    const min = get<HTMLInputElement>('random-min'), max = get<HTMLInputElement>('random-max');
    const shuffle = get<HTMLInputElement>('random-shuffle');
    const note = get('random-note');
    const actions = [get<HTMLButtonElement>('random-new'), get<HTMLButtonElement>('random-replace')];
    let run = 0;

    const rows = SHAPES.map(shape => {
        const row = document.createElement('label');
        const include = document.createElement('input');
        include.type = 'checkbox';
        const name = document.createElement('span');
        name.textContent = shape;
        const percent = document.createElement('input');
        percent.type = 'number';
        percent.min = '0';
        percent.max = '100';
        percent.setAttribute('aria-label', `${shape} percent`);
        include.onchange = () => {
            percent.value = include.checked ? percent.value === '0' ? '10' : percent.value : '0';
        };
        percent.oninput = () => { include.checked = Number(percent.value) > 0; };
        row.append(include, name, percent, '%');
        get('random-shapes').append(row);
        return { shape, include, percent };
    });

    const colors = SKINS.map((skin, i) => {
        const row = document.createElement('label');
        const include = document.createElement('input');
        include.type = 'checkbox';
        const swatch = document.createElement('i');
        const { r, g, b } = ringSkinColor(skin);
        swatch.style.background = `rgb(${r},${g},${b})`;
        row.append(include, swatch, SKIN_NAMES[i]);
        get('random-colors').append(row);
        return { skin, include };
    });

    function fill(options: RandomOptions): void {
        min.value = String(options.min);
        max.value = String(options.max);
        shuffle.checked = options.shuffle;
        for (const { skin, include } of colors) include.checked = options.colors.includes(skin);
        for (const { shape, include, percent } of rows) {
            percent.value = String(options.percents[shape] ?? 0);
            include.checked = Number(percent.value) > 0;
        }
    }

    /** What the fields say, kept within what can be made. */
    function read(): RandomOptions {
        const clamp = (value: string, low: number, high: number) => Math.max(low, Math.min(high, Math.round(Number(value)) || low));
        const most = clamp(max.value, 1, MOST);
        const percents: Partial<Record<ShapeName, number>> = {};
        for (const { shape, percent } of rows) percents[shape] = Math.max(0, Number(percent.value) || 0);
        const options = {
            min: clamp(min.value, 1, most), max: most, shuffle: shuffle.checked, percents,
            colors: colors.filter(({ include }) => include.checked).map(({ skin }) => skin),
        };
        fill(options);
        localStorage.setItem(KEY, JSON.stringify(options));
        return options;
    }

    function busy(on: boolean): void {
        for (const button of actions) button.disabled = on;
    }

    async function make(replace: boolean): Promise<void> {
        const options = read();
        if (!Object.values(options.percents).some(value => value! > 0)) {
            note.textContent = 'Include at least one shape.';
            return;
        }
        if (options.colors.length < 2) {
            note.textContent = 'Choose at least two colours, so linked elements can differ.';
            return;
        }
        const mine = ++run;
        const began = Date.now();
        busy(true);
        for (let tries = 1; Date.now() - began < PATIENCE; tries++) {
            note.textContent = `Looking for a level that can be solved… try ${tries}`;
            // Lets the panel paint, and Cancel be pressed.
            await new Promise(resolve => setTimeout(resolve));
            if (mine !== run) return;
            const level = attempt(options, number());
            if (!level) continue;
            busy(false);
            dialog.close();
            use(level, replace);
            return;
        }
        busy(false);
        note.textContent = 'No solvable level found. Try fewer elements, or more arcs: circles and beziers need arcs to hold.';
    }

    actions[0].onclick = () => void make(false);
    actions[1].onclick = () => void make(true);
    get('random-cancel').onclick = () => dialog.close();
    // Closing by any way stops the search.
    dialog.addEventListener('close', () => {
        run++;
        busy(false);
    });
    get('open-random').onclick = () => {
        if (dialogOpen()) return;
        fill(saved());
        note.textContent = '';
        dialog.showModal();
    };
}
