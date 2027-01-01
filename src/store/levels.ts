import type { LevelData } from '#game/levels/LevelData';

/** Somewhere levels are read from and written back to. */
export interface LevelTarget {
    readonly name: string;
    list(): Promise<number[]>;
    load(n: number): Promise<LevelData>;
    save(n: number, level: LevelData): Promise<void>;
    /** Deletes the last level. */
    remove(n: number): Promise<void>;
}

export const fileName = (n: number) => `level-${n}.json`;
export const levelNumber = (name: string) => Number(/^level-(\d+)\.json$/i.exec(name)?.[1] ?? 0);
export const toText = (level: LevelData) => JSON.stringify(level, null, 4) + '\n';

/** A level as number n: its id, and its chapter when it has one, follow the number. */
export function renumber(level: LevelData, n: number): LevelData {
    level.id = `level-${n}`;
    if (level.chapter) level.chapter = n;
    return level;
}

export function readLevel(text: string): LevelData {
    // Some Windows editors start a file with a byte order mark.
    const level = JSON.parse(text.replace(/^\uFEFF/, '')) as LevelData;
    if (level?.version !== 1 || !Array.isArray(level.rings)) throw new Error('This is not a level file');
    // Older files set a band width; the game's own is used everywhere.
    for (const ring of level.rings) delete (ring as { thickness?: number }).thickness;
    return level;
}
