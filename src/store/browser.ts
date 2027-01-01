import { levelNumber, readLevel, toText, type LevelTarget } from './levels';

/** One key per level, named like its file behind this. */
const PREFIX = 'rings-level-tools:';
const key = (n: number) => `${PREFIX}level-${n}.json`;

/** This browser's localStorage, for where there is no game project to write into. */
export const browserStorage: LevelTarget = {
    name: 'this browser',
    list: async () => Object.keys(localStorage)
        .map(name => name.startsWith(PREFIX) ? levelNumber(name.slice(PREFIX.length)) : 0)
        .filter(Boolean).sort((a, b) => a - b),
    load: async n => readLevel(localStorage.getItem(key(n)) ?? ''),
    save: async (n, level) => localStorage.setItem(key(n), toText(level)),
    remove: async n => localStorage.removeItem(key(n)),
};
