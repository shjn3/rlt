import type { LevelData } from '#game/levels/LevelData';
import type { Selection } from '../edit/elements';
import { dress, type IconName } from './icons';

/** Every element with what hangs on it. Clicking a line selects it on the board. */
export function showElements(root: HTMLElement, level: LevelData, selection: Selection,
    select: (selection: Selection) => void): void {
    const lines: HTMLElement[] = [];
    const add = (name: IconName, text: string, item: NonNullable<Selection>, current: boolean, sub = false) => {
        const line = document.createElement('button');
        dress(line, name, text);
        line.title = text;
        line.className = 'element' + (sub ? ' sub' : '') + (current ? ' current' : '');
        line.onclick = () => select(item);
        lines.push(line);
    };
    const s = selection;
    const several = (id: string) => s?.kind === 'all' || (s?.kind === 'group' && s.ids.includes(id));
    level.rings.forEach((ring, index) => {
        add(ring.shape as IconName, `${ring.id} · ${ring.shape}`, { kind: 'ring', index },
            several(ring.id) || (s?.kind === 'ring' && s.index === index));
        (ring.locks ?? []).forEach((lock, i) => add('lock', `lock → ${lock.targetId}`, { kind: 'lock', ring: index, index: i },
            s?.kind === 'lock' && s.ring === index && s.index === i, true));
        (level.singleLatches ?? []).forEach((pin, i) => {
            if (pin.targetId === ring.id) add('latch', 'latch', { kind: 'latch', index: i }, s?.kind === 'latch' && s.index === i, true);
        });
    });
    (level.markers ?? []).forEach((_, index) => add('pin', `marker ${index + 1}`, { kind: 'marker', index },
        s?.kind === 'marker' && s.index === index));
    if (!lines.length) {
        const empty = document.createElement('span');
        empty.textContent = 'Nothing yet';
        lines.push(empty);
    }
    root.replaceChildren(...lines);
}
