import type { LevelData } from '#game/levels/LevelData';
import { SKINS } from './random';

/**
 * Swaps the level's colours as groups: elements sharing a colour still share one, different ones stay
 * different, and every colour changes.
 */
export function shuffleColors(level: LevelData): void {
    const used = [...new Set(level.rings.map(ring => ring.skinId ?? 1))];
    let next: number[];
    do {
        next = [...SKINS];
        for (let i = next.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [next[i], next[j]] = [next[j], next[i]];
        }
    } while (used.some((skin, i) => next[i] === skin));
    const map = new Map(used.map((skin, i) => [skin, next[i]]));
    for (const ring of level.rings) ring.skinId = map.get(ring.skinId ?? 1)!;
}
