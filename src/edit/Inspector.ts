import { GameSettings } from '#game/config/GameSettings';
import type { LevelData, LockDefinition, RingDefinition } from '#game/levels/LevelData';
import { centerOf, bounds, scaleLevel } from './scale';
import { buildScene } from '../game/scene';
import { fitLatches, seatLatch, turnStick } from './sticks';
import { addLatch, addLock, addStop, changeShape, hasStops, handleAngle, isStick, moveRing, remove, renameRing, SHAPES, SKIN_NAMES, type Selection } from './elements';
import { align, distribute, type Edge } from './align';
import { equalizeHands, handLength } from './hands';
import { mirrorCopy } from './mirror';
import { thicknessOf } from './thickness';
import { dress, icon, type IconName } from '../ui/icons';

export interface InspectorHost {
    level(): LevelData;
    select(selection: Selection): void;
    commit(): void;
}

type Field = HTMLInputElement | HTMLSelectElement;

/** Forms for the selected element. */
export class Inspector {
    constructor(private readonly root: HTMLElement, private readonly host: InspectorHost) { }

    private selected: Selection = null;

    show(selection: Selection): void {
        this.selected = selection;
        this.root.replaceChildren();
        const level = this.host.level();
        if (selection?.kind === 'ring' && level.rings[selection.index]) this.ring(selection.index);
        else if (selection?.kind === 'lock' && level.rings[selection.ring]?.locks?.[selection.index]) {
            const lock = level.rings[selection.ring].locks![selection.index];
            this.title(`Lock on ${level.rings[selection.ring].id}`);
            this.choice('holds', this.others(selection.ring), lock.targetId, value => { lock.targetId = value; });
            this.number('x (owner local)', lock.position.x, value => this.moveLock(level.rings[selection.ring], lock, value!, lock.position.y));
            this.number('y (owner local)', lock.position.y, value => this.moveLock(level.rings[selection.ring], lock, lock.position.x, value!));
            this.number('angle', lock.angle, value => { lock.angle = value ?? 0; });
        } else if (selection?.kind === 'latch' && level.singleLatches?.[selection.index]) {
            const pin = level.singleLatches[selection.index];
            this.title('Single latch');
            const sticks = level.rings.filter(ring => isStick(ring.shape)).map(ring => ring.id);
            this.choice('stick', sticks, pin.targetId, value => {
                pin.targetId = value;
                seatLatch(level, pin);
            });
            this.number('x', pin.position.x, value => seatLatch(level, pin, { x: value ?? 0, y: pin.position.y }));
            this.number('y', pin.position.y, value => seatLatch(level, pin, { x: pin.position.x, y: value ?? 0 }));
            this.note(`Slides at ${pin.angle}°, along the edge it is on.`);
        } else if (selection?.kind === 'marker' && level.markers?.[selection.index]) {
            const marker = level.markers[selection.index];
            this.title('Marker');
            this.number('x', marker.x, value => { marker.x = value ?? 0; });
            this.number('y', marker.y, value => { marker.y = value ?? 0; });
        } else if (selection?.kind === 'all' || selection?.kind === 'group') {
            this.several(selection);
        } else {
            this.title('Nothing selected');
            this.note('Click an element on the board. Drag to move it; use Move, Rotate and Scale under the board.');
            this.title('Level');
            this.thickness();
            return;
        }
        this.button('Delete', () => {
            remove(level, selection);
            this.host.select(null);
            this.host.commit();
        });
    }

    /** One band width for the whole level, so it reads the same whatever is selected. */
    private thickness(): void {
        const level = this.host.level();
        this.number('thickness (level)', thicknessOf(level), value => {
            if (value !== undefined) level.thickness = Math.max(8, Math.min(60, Math.round(value)));
            this.host.select(this.selected);
        });
    }

    private several(selection: Extract<Selection, { kind: 'all' | 'group' }>): void {
        const level = this.host.level();
        const ids = selection.kind === 'group' ? new Set(selection.ids) : undefined;
        const resize = (percent: number) => {
            const box = bounds(level, buildScene(level), ids);
            if (box && percent > 0) scaleLevel(level, percent / 100, centerOf(box), ids);
        };
        this.title(selection.kind === 'group' ? `${selection.ids.length} selected` : 'All elements');
        if (selection.kind === 'group') this.note(selection.ids.join(', '));
        this.aligning(selection);
        this.mirroring(selection.kind === 'group' ? selection.ids : level.rings.map(ring => ring.id));
        this.hands(selection);
        this.number('scale %', 100, value => {
            resize(value ?? 100);
            this.host.select(selection);
        });
        for (const percent of [90, 110]) {
            this.button(percent < 100 ? 'Smaller 10%' : 'Bigger 10%', () => {
                resize(percent);
                this.apply(selection);
            });
        }
        this.note('Drag a corner of the frame to scale. Arrow keys move them.');
    }

    /** Copies the elements, reflected across a line. */
    private mirroring(ids: string[]): void {
        const level = this.host.level();
        for (const line of ['vertical', 'horizontal'] as const) {
            const button = this.button(`Mirror copy: ${line} line`, () => this.apply(mirrorCopy(level, ids, line)));
            dress(button, `mirror-${line}`, button.textContent!);
        }
    }

    /** One length for the hands of the locks between the selected circles and arcs. */
    private hands(selection: Extract<Selection, { kind: 'all' | 'group' }>): void {
        const level = this.host.level();
        const ids = new Set(selection.kind === 'group' ? selection.ids : level.rings.map(ring => ring.id));
        const average = handLength(level, ids);
        if (average === null) return;
        this.number('lock hand length', average, value => {
            if (value) equalizeHands(level, ids, value);
            this.host.select(selection);
        });
        this.button('Equal lock hands', () => {
            equalizeHands(level, ids, average);
            this.apply(selection);
        });
    }

    /** Photoshop's align and distribute buttons. */
    private aligning(selection: Extract<Selection, { kind: 'all' | 'group' }>): void {
        const level = this.host.level();
        const ids = selection.kind === 'group' ? selection.ids : level.rings.map(ring => ring.id);
        const row = document.createElement('div');
        row.className = 'align';
        const add = (name: IconName, hint: string, needs: number, action: () => void) => {
            const button = document.createElement('button');
            button.title = hint;
            button.setAttribute('aria-label', hint);
            button.disabled = ids.length < needs;
            button.append(icon(name));
            button.addEventListener('click', () => {
                action();
                this.apply(selection);
            });
            row.append(button);
        };
        const edges: [Edge, string][] = [['left', 'left edges'], ['center', 'horizontal centres'],
            ['right', 'right edges'], ['top', 'top edges'], ['middle', 'vertical centres'], ['bottom', 'bottom edges']];
        for (const [edge, what] of edges) add(`align-${edge}`, `Align ${what}`, 2, () => align(level, ids, edge));
        add('distribute-x', 'Distribute horizontally (3 or more)', 3, () => distribute(level, ids, 'x'));
        add('distribute-y', 'Distribute vertically (3 or more)', 3, () => distribute(level, ids, 'y'));
        this.root.append(row);
    }

    private ring(index: number): void {
        const level = this.host.level();
        const ring = level.rings[index];
        this.title(ring.id);
        this.text('id', ring.id, value => renameRing(level, index, value.trim()));
        this.choice('shape', ring.shape === 'composite' ? ['composite'] : SHAPES, ring.shape,
            value => {
                changeShape(ring, value as RingDefinition['shape']);
                refit(level, ring);
            });
        this.number('x', ring.position.x, value => moveRing(level, index, value ?? 0, ring.position.y));
        this.number('y', ring.position.y, value => moveRing(level, index, ring.position.x, value ?? 0));
        this.number('scale %', 100, value => {
            if (value && value > 0) scaleLevel(level, value / 100, { ...ring.position }, new Set([ring.id]));
        });
        const optional = (key: keyof RingDefinition, fallback: string) =>
            this.number(key, ring[key] as number | undefined, value => {
                if (value === undefined) delete ring[key];
                else Object.assign(ring, { [key]: value });
                reseat(level, ring);
            }, fallback);
        if (isStick(ring.shape)) this.number('angle', ring.angle, value => turnStick(level, ring, value ?? 0), '0');
        else optional('angle', '0');
        if (ring.shape === 'circle' || ring.shape === 'arc') {
            optional('radiusX', '180');
            optional('radiusY', 'radiusX');
        }
        if (ring.shape === 'arc') {
            optional('startAngle', '20');
            optional('sweepAngle', '320');
        }
        if (isStick(ring.shape)) optional('length', '360');
        if (ring.shape === 'l-stick' || ring.shape === 'u-stick') {
            optional('legLength', '120');
            if (ring.shape === 'u-stick') optional('rightLegLength', 'legLength');
            optional('bendRadius', '44');
        }
        this.choice('skinId', SKIN_NAMES.map((_, i) => String(i + 1)), String(ring.skinId ?? 1),
            value => { ring.skinId = Number(value); }, SKIN_NAMES.map((name, i) => `${i + 1} ${name}`));
        this.choice('rotationMode', ['drag', 'fixed', 'auto'], ring.rotationMode ?? 'drag',
            value => { ring.rotationMode = value as RingDefinition['rotationMode']; });
        if (ring.rotationMode === 'auto') {
            optional('rotationSpeed', '90');
            optional('direction', '1');
        }
        optional('minAngle', 'none');
        optional('maxAngle', 'none');
        optional('snapStep', '0');
        this.thickness();
        this.check('solid', ring.solid ?? true, value => { ring.solid = value; });
        this.check('stopAtPins', ring.stopAtPins ?? false, value => {
            if (value) ring.stopAtPins = true;
            else delete ring.stopAtPins;
        });
        if (isStick(ring.shape)) {
            this.button('Add latch', () => this.apply(addLatch(level, ring.id)));
        } else if (ring.shape !== 'composite') {
            const targets = this.others(index);
            if (targets.length) {
                this.choice('add lock on', ['', ...targets], '', value => {
                    if (value) this.host.select(addLock(level, index, value));
                }, ['choose a ring', ...targets]);
            }
        }
        if (hasStops(ring.shape)) this.stops(ring);
        this.mirroring([ring.id]);
        this.note('Order matters: an earlier element is painted over a later one.');
        this.button('Paint highest', () => this.reorder(index, 0));
        this.button('Paint lower', () => this.reorder(index, index + 1));
    }

    private stops(ring: RingDefinition): void {
        const again = () => this.host.select(this.selected);
        (ring.stops ?? []).forEach((stop, i) => {
            this.title(`Stop pin ${i + 1}`);
            this.number('angle on ring', stop.angle, value => { stop.angle = value ?? 0; });
            this.number('length', stop.length, value => {
                if (value && value > 0) stop.length = value;
                else delete stop.length;
            }, String(GameSettings.ring.stopLength));
            this.check('points inward', stop.inward ?? false, value => {
                if (value) stop.inward = true;
                else delete stop.inward;
            });
            this.button(`Remove stop pin ${i + 1}`, () => {
                ring.stops!.splice(i, 1);
                if (!ring.stops!.length) delete ring.stops;
                again();
                this.host.commit();
            });
        });
        this.button('Add stop pin', () => {
            addStop(ring);
            again();
            this.host.commit();
        });
    }

    private reorder(from: number, to: number): void {
        const rings = this.host.level().rings;
        if (to < 0 || to >= rings.length) return;
        // Moved, not swapped, so the others keep their order.
        rings.splice(to, 0, ...rings.splice(from, 1));
        this.apply({ kind: 'ring', index: to });
    }

    private apply(selection: Selection): void {
        this.host.select(selection);
        this.host.commit();
    }

    private moveLock(owner: RingDefinition, lock: LockDefinition, x: number, y: number): void {
        lock.position = { x: x || 0, y: y || 0 };
        lock.angle = handleAngle(owner, this.host.level().rings.find(ring => ring.id === lock.targetId), lock.position);
    }

    private others(index: number): string[] {
        return this.host.level().rings.filter((_, i) => i !== index).map(ring => ring.id);
    }

    private title(text: string): void { this.append('h3', text); }
    private note(text: string): void { this.append('p', text); }

    private append(tag: string, text: string): HTMLElement {
        const element = document.createElement(tag);
        element.textContent = text;
        this.root.append(element);
        return element;
    }

    private button(text: string, action: () => void): HTMLElement {
        const button = this.append('button', text);
        button.addEventListener('click', action);
        return button;
    }

    private row(name: string, field: Field, change: () => void): void {
        const label = this.append('label', '');
        const span = document.createElement('span');
        span.textContent = name;
        label.append(span, field);
        field.addEventListener('change', () => {
            change();
            this.host.commit();
        });
    }

    private text(name: string, value: string, set: (value: string) => void): void {
        const input = document.createElement('input');
        input.value = value;
        this.row(name, input, () => set(input.value));
    }

    private number(name: string, value: number | undefined, set: (value?: number) => void, fallback = ''): void {
        const input = document.createElement('input');
        input.type = 'number';
        input.step = 'any';
        input.value = value === undefined ? '' : String(value);
        input.placeholder = fallback;
        this.row(name, input, () => set(input.value === '' ? undefined : Number(input.value)));
    }

    private check(name: string, value: boolean, set: (value: boolean) => void): void {
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = value;
        this.row(name, input, () => set(input.checked));
    }

    private choice(name: string, values: string[], value: string, set: (value: string) => void,
        labels: string[] = values): void {
        const select = document.createElement('select');
        values.forEach((option, i) => select.add(new Option(labels[i], option)));
        select.value = value;
        this.row(name, select, () => set(select.value));
    }
}

/** A stick's size changed: keep its latches on it. */
function reseat(level: LevelData, ring: RingDefinition): void {
    for (const pin of level.singleLatches ?? []) if (pin.targetId === ring.id) seatLatch(level, pin);
}

/** A new shape takes the latches that shape starts with, or drops them when it is not a stick. */
function refit(level: LevelData, ring: RingDefinition): void {
    if (isStick(ring.shape)) return fitLatches(level, ring);
    level.singleLatches = level.singleLatches?.filter(pin => pin.targetId !== ring.id);
    if (!level.singleLatches?.length) delete level.singleLatches;
}
