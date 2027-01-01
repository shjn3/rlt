import type { Point } from './view/camera';
import type { LevelData } from '#game/levels/LevelData';
import { fullCheck, validate, type Issue } from './check/validate';
import { BoardEditor, type Transform } from './edit/BoardEditor';
import { copy, paste, type Clip } from './edit/clipboard';
import { remove,type Selection, SKIN_NAMES } from './edit/elements';
import { Inspector } from './edit/Inspector';
import { LevelDocument } from './edit/LevelDocument';
import { Playtest } from './play/Playtest';
import { renumber } from './store/levels';
import { browserStorage } from './store/browser';
import { Workspace } from './store/Workspace';
import { bindFiles } from './ui/files';
import { bindAddBar, TOOL_KEYS } from './ui/addBar';
import { Placement, type Tool, turnable } from './edit/placement';
import { dressPage } from './ui/icons';
import { AutoPlay } from './ui/autoplay';
import { ask, dialogOpen, tell } from './ui/dialog';
import { showIssues } from './ui/issues';
import { LevelList } from './ui/levelList';
import { SolutionPanel } from './ui/solution';
import { showElements } from './ui/elementList';
import { bindPanels } from './ui/panels';
import { bindRandom } from './ui/randomDialog';
import { shuffleColors } from './edit/shuffle';
import { thicknessOf } from './edit/thickness';
import { bindSettings } from './ui/settings';
import { showStats } from './ui/stats';
import { bindZoom } from './ui/zoom';
import { Camera } from './view/camera';
import { drawBackground, drawDot, drawLabels, drawScene } from './view/draw';
import './style.css';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const camera = new Camera($<HTMLCanvasElement>('board'));
const json = $<HTMLTextAreaElement>('json');
const snap = $<HTMLSelectElement>('snap');

const magnet = $<HTMLInputElement>('magnet');
const ids = $<HTMLInputElement>('ids');
const transforms = Array.from($('transform').querySelectorAll('button'));
const HIDE_IDS = 'level-editor.ids-hidden';
ids.checked = localStorage.getItem(HIDE_IDS) !== '1';
/** How far away, on screen, the magnet catches. Locks and latches catch from twice as far. */
const MAGNET_PIXELS = 50;
// The dev server writes into the game. The packaged editor starts with no files.
const workspace = new Workspace(browserStorage);

const blank = () => new LevelDocument(1, { version: 1, id: 'level-1', mode: 'ring-release', rings: [] });
let doc = blank();
let issues: Issue[] = [];
/** Set by Check level, until the next change. */
let checked = false;
let playtest: Playtest | null = null;
/** Where the copy is kept: it outlasts a reload, and another tab of the editor can paste it. */
const CLIPBOARD = 'level-editor.clipboard';
let message = '';

const board = new BoardEditor({
    level: () => doc.data,
    invalid: () => issues.flatMap(issue => issue.marks),
    snap: () => Number(snap.value),
    reach: () => magnet.checked ? MAGNET_PIXELS / camera.scale : 0,
    select,
    redraw: render,
    preview: () => { board.rebuild(); check(); render(); },
    commit,
});
const solution = new SolutionPanel($('solution'), {
    level: () => doc.data,
    show: play => { stop(); playtest = play; render(); },
    render: () => render(),
});
const autoPlay = new AutoPlay({
    level: () => doc.data,
    number: () => doc.number,
    numbers: () => workspace.numbers,
    open: n => open(n),
    playtest: () => playtest,
    stop: () => { stop(); render(); },
    notify: text => { message = text; render(); },
    apply: level => { doc.data = level; board.selection = null; commit(); },
}, solution);
const inspector = new Inspector($('inspector'), { level: () => doc.data, select, commit });

const levels = new LevelList($('levels'), {
    workspace,
    current: () => doc,
    open: n => void open(n),
    add: () => create(false),
    remove: n => void deleteLevel(n),
});

async function deleteLevel(n: number): Promise<void> {
    const all = workspace.numbers;
    if (all.length < 2) return tell('Cannot delete', 'The game needs at least one level.');
    const later = all.filter(number => number > n);
    const where = workspace.target ? `This changes ${workspace.target.name} at once.\n` : '';
    const moved = later.length
        ? (later.length > 1 ? `Levels ${later[0]} to ${later.at(-1)} move` : `Level ${later[0]} moves`) + ' down one number.\n' : '';
    if (!await ask(`Delete level ${n}?`, `${moved}${where}Ctrl+Z cannot bring it back.`, 'Delete', true)) return;
    stop();
    const current = doc.number;
    try {
        await workspace.delete(n);
    } catch (error) {
        message = 'Delete failed: ' + (error as Error).message;
        return render();
    }
    levels.forget();
    // Stay on the level that was open, under its new number.
    const next = current > n ? current - 1 : current;
    await open(workspace.numbers.includes(next) ? next : workspace.numbers.at(-1));
    message = `Deleted level ${n}`;
    render();
}

function select(selection: Selection): void {
    board.selection = selection;
    inspector.show(selection);
    listElements();
    render();
}

function listElements(): void {
    showElements($('elements'), doc.data, board.selection, select);
}

function commit(): void {
    if (doc.commit()) workspace.add(doc);
    message = '';
    refresh();
}

function check(): void {
    // The blank page shown before any level is opened has nothing to report.
    issues = workspace.peek(doc.number) ? validate(doc.data, doc.number) : [];
    checked = false;
    solution.show(null);
    showIssues($('issues'), issues, checked, select);
}

/** Redraws everything that depends on the level data. */
function refresh(): void {
    board.rebuild();
    inspector.show(board.selection);
    json.value = JSON.stringify(doc.data, null, 4);
    check();
    showStats($('stats'), doc.data);
    listElements();
    levels.render();
    render();
}

function render(): void {
    const context = camera.fit();
    drawBackground(context, Number(snap.value) * (Number(snap.value) < 20 ? 4 : 2));
    if (playtest) {
        drawScene(context, playtest.scene, {});
        for (const marker of doc.data.markers ?? []) drawDot(context, marker, 26, '#ffc544');
        if (playtest.collision) drawDot(context, playtest.collision, 14, '#ff4d4d');
    } else {
        board.draw(context);
        placement.draw(context, doc.data);
    }
    if (ids.checked) drawLabels(context, playtest?.scene ?? board.shown, camera.scale / settings.scale);
    status();
}

/** A pipette whose tip, bottom left, is the point that picks. White under black shows on any colour. */
const PIPETTE = 'M2 22l1-4L13 8l3 3L6 21zM12 7l5 5M15 9l3-6a2.1 2.1 0 0 1 3 3l-6 3';
const EYEDROPPER = `url("data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round">'
    + `<path d="${PIPETTE}" stroke="#fff" stroke-width="4"/><path d="${PIPETTE}" stroke="#000" stroke-width="1.5"/></svg>`,
)}") 2 22, crosshair`;

function status(): void {
    const error = issues.find(issue => issue.severity === 'error')?.message;
    const linking = !playtest && board.linking;
    const sampling = !playtest && board.sampling;
    camera.canvas.style.cursor = linking ? 'crosshair' : sampling ? EYEDROPPER : '';
    const placing = !playtest && placement.tool;
    if (placing) camera.canvas.style.cursor = 'copy';
    showTool(placement.tool);
    const hint = placing ? `Click to place: ${placing}${placing === 'marker' ? '' : ` at ${placement.size}%, [ and ] resize`}. V or Esc returns to selecting.`
        : linking ? 'Lock: click the element to hold. Esc cancels.'
        : sampling ? 'Eyedropper: click the element whose colour to copy. Esc cancels.' : '';
    const text = hint ? hint
        : playtest
        ? (playtest.cleared ? `Level cleared in ${playtest.moves} moves` : `Playtest: ${playtest.moves} moves`)
        : message || (error ?? (doc.isDirty ? 'Unsaved changes' : workspace.target ? 'Saved' : 'Ready'));
    $('status').textContent = text;
    $('status').className = text === error ? 'error' : '';
    $('title').textContent = `Level ${doc.number}${doc.isDirty ? ' *' : ''}`;
    $<HTMLButtonElement>('save').hidden = $<HTMLButtonElement>('save-all').hidden = !workspace.target;
    $<HTMLButtonElement>('save').disabled = !doc.isDirty;
    $<HTMLButtonElement>('save-all').disabled = !workspace.unsaved.length;
    $('play').querySelector('.label')!.textContent = playtest ? 'Stop' : 'Playtest';
    $('restart').hidden = !playtest;
    $('auto').querySelector('.label')!.textContent = autoPlay.active ? 'Stop auto play' : 'Auto play';
    document.body.classList.toggle('playing', !!playtest);
}

function show(next: LevelDocument): void {
    stop();
    doc = next;
    board.selection = null;
    board.picking = false;
    message = '';
    refresh();
}

async function open(n: number | undefined): Promise<void> {
    if (n === undefined) return show(blank());
    try {
        show(await workspace.open(n));
    } catch (error) {
        await tell(`Could not open level ${n}`, (error as Error).message);
    }
}

function create(copy: boolean): void {
    const n = workspace.next;
    const data: LevelData = copy ? structuredClone(doc.data) : { version: 1, id: '', mode: 'ring-release', rings: [] };
    data.thickness = thicknessOf(data);
    const next = new LevelDocument(n, renumber(data, n), true);
    next.commit();
    workspace.add(next);
    show(next);
}

/** A generated level becomes a new one, or takes the open one's place as one undo step. */
function useRandom(data: LevelData, replace: boolean): void {
    stop();
    const n = replace ? doc.number : workspace.next;
    renumber(data, n);
    data.thickness = thicknessOf(data);
    board.selection = null;
    if (replace) {
        doc.data = data;
        commit();
    } else {
        const next = new LevelDocument(n, data, true);
        next.commit();
        workspace.add(next);
        show(next);
    }
}

async function save(documents: LevelDocument[]): Promise<void> {
    if (!workspace.target) return $('download').click();
    let saved = 0;
    const invalid: number[] = [];
    try {
        for (const item of documents) {
            if (!item.isDirty) continue;
            await workspace.save(item);
            saved++;
            if (validate(item.data, item.number).some(issue => issue.severity === 'error')) invalid.push(item.number);
        }
        message = `Saved ${saved} to ${workspace.target.name}`
            + (invalid.length ? `. Saved with errors: level ${invalid.join(', ')}` : '');
    } catch (error) {
        message = 'Save failed: ' + (error as Error).message;
    }
    levels.render();
    render();
}

function stop(): void {
    solution.stop();
    playtest?.stop();
    playtest = null;
}

function play(restart = false): void {
    const running = !!playtest;
    stop();
    if (!running || restart) playtest = new Playtest(doc.data, render);
    render();
}

function step(direction: 'undo' | 'redo'): void {
    if (playtest) return;
    doc[direction]();
    board.selection = null;
    workspace.add(doc);
    message = '';
    refresh();
}

function deleteSelected(): void {
    if (playtest || !board.selection) return;
    remove(doc.data, board.selection);
    board.selection = null;
    commit();
}

function copySelected(): void {
    if (playtest) return;
    const clip = copy(doc.data, board.selection);
    if (!clip) return;
    localStorage.setItem(CLIPBOARD, JSON.stringify(clip));
    message = 'Copied';
    render();
}

function pasteClip(clip: Clip | null): void {
    if (playtest || !clip) return;
    const pasted = paste(doc.data, clip, board.selection);
    if (!pasted) {
        message = 'This level has nothing to paste that onto';
        return render();
    }
    board.selection = pasted;
    commit();
}

function copied(): Clip | null {
    return JSON.parse(localStorage.getItem(CLIPBOARD) ?? 'null') as Clip | null;
}

const placement = new Placement();

/** A creation tool, or with null the select tool. Either way whatever was waiting for a click ends. */
function use(tool: Tool | null): void {
    placement.tool = tool;
    placement.at = null;
    board.cancel();
    board.picking = false;
    message = '';
    render();
}

function selectAll(): void {
    use(null);
    select({ kind: 'all' });
}

function pick(on: boolean): void {
    if (on) use(null);
    board.picking = on;
    message = on ? 'Picking: click elements to add or remove them. Esc ends.' : '';
    render();
}

dressPage();
bindPanels();
const settings = bindSettings(() => render());
const showTool = bindAddBar($('add'), { use, selectAll });

$('duplicate').onclick = () => create(true);
$('shuffle-colors').onclick = () => {
    stop();
    shuffleColors(doc.data);
    commit();
};
$('save').onclick = () => void save([doc]);
$('save-all').onclick = () => void save(workspace.unsaved);
function checkLevel(): void {
    stop();
    $('status').textContent = 'Looking for a solution…';
    // Lets the message paint before the search holds the page.
    setTimeout(() => {
        solution.show(null);
        issues = fullCheck(doc.data, doc.number, found => {
            solution.show(found);
            levels.solved(doc, found.solved);
        });
        checked = true;
        showIssues($('issues'), issues, checked, select);
        render();
    }, 30);
}
$('check').onclick = $('solve').onclick = checkLevel;
bindFiles({
    workspace,
    current: () => doc,
    show: open,
    notify: text => { message = text; levels.render(); render(); },
    solved: (item, solved) => levels.solved(item, solved),
});
bindRandom(() => doc.number, useRandom);
const shortcuts = $<HTMLDialogElement>('shortcuts');
$('help').onclick = () => shortcuts.showModal();
$('play').onclick = () => play();
$('auto').onclick = () => autoPlay.toggle();
$('restart').onclick = () => play(true);
// Left focused, these would swallow the shortcuts.
snap.onchange = () => { snap.blur(); render(); };
magnet.onchange = () => magnet.blur();
function transform(mode: Transform): void {
    board.mode = mode;
    for (const button of transforms) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    render();
}
for (const button of transforms) {
    button.onclick = () => {
        transform(button.dataset.mode as Transform);
        button.blur();
    };
}
ids.onchange = () => {
    localStorage.setItem(HIDE_IDS, ids.checked ? '0' : '1');
    ids.blur();
    render();
};
$('apply').onclick = () => {
    const before = doc.data;
    try {
        const data = JSON.parse(json.value) as LevelData;
        if (!Array.isArray(data.rings)) throw new Error('rings must be an array');
        doc.data = data;
        board.selection = null;
        board.rebuild();
        commit();
    } catch (error) {
        doc.data = before;
        refresh();
        void tell('Invalid JSON', (error as Error).message);
    }
};

const view = bindZoom(camera, render);
const canvas = camera.canvas;
canvas.onpointerdown = event => {
    if (event.button !== 0 || view.takes(event)) return;
    canvas.setPointerCapture(event.pointerId);
    const point = camera.toLevel(event);
    if (solution.playing) return;
    if (playtest) playtest.down(point);
    else if (placement.tool) place(point, event.altKey);
    else board.down(point, event.shiftKey);
    render();
};
canvas.onpointermove = event => {
    const point = camera.toLevel(event);
    if (solution.playing) return;
    if (playtest) playtest.move(point);
    else if (placement.tool) {
        follow(point, event.altKey);
        render();
    } else board.move(point, event.altKey, event.shiftKey);
};
canvas.onpointerup = canvas.onpointercancel = () => {
    if (playtest) { playtest.up(); render(); } else board.up();
};

canvas.onpointerleave = () => {
    if (!placement.at) return;
    placement.at = null;
    render();
};

function follow(point: Point, free: boolean): void {
    const reach = free || !magnet.checked ? 0 : MAGNET_PIXELS / camera.scale;
    placement.follow(point, doc.data, board.shown, reach, Number(snap.value));
}

function place(point: Point, free: boolean): void {
    follow(point, free);
    const placed = placement.place(doc.data);
    commit();
    select(placed);
}

/** Which way each arrow key moves the selection; level y is up. */
const ARROWS: Record<string, [number, number]> = {
    arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1],
};

window.addEventListener('keydown', event => {
    if (dialogOpen()) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === 's') {
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        void save([doc]);
        return;
    }
    if ((event.target as HTMLElement).matches('input, textarea, select')) return;
    if (event.ctrlKey || event.metaKey) {
        if (key === 'z') { event.preventDefault(); step(event.shiftKey ? 'redo' : 'undo'); }
        if (key === 'y') { event.preventDefault(); step('redo'); }
        if (key === 'a' && !playtest) { event.preventDefault(); selectAll(); }
        if (key === 'c') copySelected();
        if (key === 'v') { event.preventDefault(); pasteClip(copied()); }
        // The browser would open its downloads.
        if (key === 'j') { event.preventDefault(); pasteClip(copy(doc.data, board.selection)); }
        return;
    }
    const arrow = ARROWS[key];
    if (arrow && !playtest && board.selection) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        board.nudge(arrow[0] * step, arrow[1] * step);
    }
    if (key === 'a' && event.shiftKey && !playtest) pick(!board.picking);
    if (key === 'escape') { use(null); select(null); }
    if (key === 'v') use(null);
    if (key === '?') shortcuts.showModal();
    if (key === 'l' && !playtest) {
        placement.tool = null;
        const refused = board.link();
        message = refused ?? '';
        if (refused) void tell('Cannot connect a lock', refused);
        render();
    }
    // A number takes a creation tool; with Shift it picks a skin, and [ and ] step through them.
    // Read from the key's place, as Shift turns the digit into a symbol.
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1];
    const tool = digit && !event.shiftKey ? TOOL_KEYS[digit] : undefined;
    if (tool && !playtest) use(tool);
    const turn = key === '[' ? -1 : key === ']' ? 1 : 0;
    const count = SKIN_NAMES.length, current = board.skin;
    // With a creation tool in hand they size what is about to be placed instead.
    if (turn && placement.tool && !playtest) {
        placement.resize(turn);
        return render();
    }
    const skin = turn && current ? (current - 1 + turn + count) % count + 1 : event.shiftKey ? Number(digit) : 0;
    if (skin >= 1 && skin <= count && !playtest && board.paint(skin)) commit();
    if (key === 'm') magnet.checked = !magnet.checked;
    if (key === 'w') transform('move');
    if (key === 'e') transform('rotate');
    // Pressed again it goes back to moving.
    if (key === 's') transform(board.mode === 'scale' ? 'move' : 'scale');
    if (key === 'i' && event.shiftKey) ids.click();
    if (key === 'i' && !event.shiftKey && !playtest) {
        placement.tool = null;
        const refused = board.sample();
        message = '';
        if (refused) void tell('Cannot copy a colour', refused);
        render();
    }
    if (key === 'r' && playtest) play(true);
    // Turns the arc or stick about to be placed: R anticlockwise, T clockwise.
    if ((key === 'r' || key === 't') && !playtest && turnable(placement.tool)) {
        placement.turn(key === 'r' ? 1 : -1);
        render();
    }
    if (key === 'delete' || key === 'backspace') deleteSelected();
});
// A held arrow key makes one undo step.
window.addEventListener('keyup', event => {
    if ((event.target as HTMLElement).matches('input, textarea, select')) return;
    if (ARROWS[event.key.toLowerCase()] && !playtest && board.selection) commit();
});
window.addEventListener('beforeunload', event => { if (workspace.unsaved.length) event.preventDefault(); });
// Redrawing resizes the canvas, so it waits for the next frame.
new ResizeObserver(() => requestAnimationFrame(render)).observe(canvas);

async function start(): Promise<void> {
    refresh();
    await workspace.use(browserStorage);
    const wanted = Number(new URLSearchParams(location.search).get('level'));
    await open(workspace.numbers.includes(wanted) ? wanted : workspace.numbers[0]);
    if (!workspace.numbers.length) {
        message = 'Open your levels folder, import level files, or start a new level';
        render();
    }
}

void start().catch(error => { $('status').textContent = 'Could not load levels: ' + (error as Error).message; });
