import { isStick, SHAPES } from '../edit/elements';
import type { RingDefinition } from '#game/levels/LevelData';
import { dress, type IconName } from './icons';

export interface AddBarHost {
    add(shape: RingDefinition['shape']): void;
    addMarker(): void;
    selectAll(): void;
}

/** The buttons that create elements, grouped by kind. */
export function bindAddBar(root: HTMLElement, host: AddBarHost): void {
    type Tool = [IconName, string, () => void, string?];
    const group = (title: string, tools: Tool[]) => {
        const box = document.createElement('div');
        box.className = 'add-group';
        const label = document.createElement('span');
        label.textContent = title;
        box.append(label, ...tools.map(([name, text, action, key]) => {
            const button = document.createElement('button');
            button.className = 'tool';
            dress(button, name, text, key);
            button.onclick = action;
            return button;
        }));
        root.append(box);
    };
    const shapes = (stick: boolean) => SHAPES.filter(shape => isStick(shape) === stick)
        .map((shape): Tool => [shape as IconName, shape, () => host.add(shape)]);
    group('Rings', shapes(false));
    group('Sticks', shapes(true));
    group('Other', [
        ['pin', 'marker', () => host.addMarker()],
        ['select', 'Select all', () => host.selectAll(), 'Ctrl A'],
    ]);
}
