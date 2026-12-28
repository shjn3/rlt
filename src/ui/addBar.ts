import { isStick, SHAPES } from '../edit/elements';
import type { Tool } from '../edit/placement';
import { dress, type IconName } from './icons';

export interface AddBarHost {
    /** Takes a creation tool in hand, or with null goes back to selecting. */
    use(tool: Tool | null): void;
    selectAll(): void;
}

/** The number key that takes each of these in hand. */
export const TOOL_KEYS: Partial<Record<string, Tool>> = { 1: 'arc', 2: 'line', 3: 'circle', 4: 'l-stick' };
const keyOf = (tool: Tool) => Object.keys(TOOL_KEYS).find(key => TOOL_KEYS[key] === tool);

/** The buttons that create elements, grouped by kind. Returns how to show which tool is in hand. */
export function bindAddBar(root: HTMLElement, host: AddBarHost): (held: Tool | null) => void {
    type Entry = [IconName, string, () => void, string?];
    const holds = new Map<Tool | null, HTMLButtonElement>();
    const hold = (tool: Tool | null, name: IconName, text: string, key?: string): Entry =>
        [name, text, () => host.use(tool), key];
    const group = (title: string, tools: Entry[]) => {
        const box = document.createElement('div');
        box.className = 'add-group';
        const label = document.createElement('span');
        label.textContent = title;
        box.append(label, ...tools.map(([name, text, action, key]) => {
            const button = document.createElement('button');
            button.className = 'tool';
            dress(button, name, text, key);
            button.onclick = action;
            if (name !== 'select') holds.set(name === 'cursor' ? null : name === 'pin' ? 'marker' : name as Tool, button);
            return button;
        }));
        root.append(box);
    };
    const shapes = (stick: boolean) => SHAPES.filter(shape => isStick(shape) === stick)
        .map(shape => hold(shape, shape as IconName, shape, keyOf(shape)));
    group('Tools', [hold(null, 'cursor', 'Select', 'V')]);
    group('Rings', shapes(false));
    group('Sticks', shapes(true));
    group('Other', [
        hold('marker', 'pin', 'marker'),
        ['select', 'Select all', () => host.selectAll(), 'Ctrl A'],
    ]);
    return held => {
        for (const [tool, button] of holds) button.setAttribute('aria-pressed', String(tool === held));
    };
}
