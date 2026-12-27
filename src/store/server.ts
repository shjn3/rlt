import type { LevelData } from '#game/levels/LevelData';
import type { LevelTarget } from './levels';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await fetch(url, init);
    const body = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(body.error ?? response.statusText);
    return body;
}

/** The game project, through the dev server. */
export const gameProject: LevelTarget = {
    name: 'the game project',
    list: async () => (await request<{ levels: number[] }>('/api/levels')).levels,
    load: n => request<LevelData>('/api/levels/' + n),
    save: async (n, level) => {
        await request('/api/levels/' + n, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(level),
        });
    },
    remove: async n => {
        await request('/api/levels/' + n, { method: 'DELETE' });
    },
};
