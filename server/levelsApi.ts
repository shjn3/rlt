import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';

const LEVEL_COUNT = /(levelCount:\s*)(\d+)/;

/** Reads and writes the game's level files. Served only by the dev server. */
export function levelsApi(game: string): Plugin {
    const folder = path.join(game, 'assets/resources/levels');
    const settings = path.join(game, 'assets/scripts/config/GameSettings.ts');
    const file = (n: number) => path.join(folder, `level-${n}.json`);

    /** The settings text this server wrote last. */
    let written = '';

    async function numbers(): Promise<number[]> {
        const names = await readdir(folder);
        return names.map(name => /^level-(\d+)\.json$/.exec(name)?.[1]).filter(Boolean)
            .map(Number).sort((a, b) => a - b);
    }

    async function levelCount(): Promise<number> {
        return Number(LEVEL_COUNT.exec(await readFile(settings, 'utf8'))?.[2] ?? 0);
    }

    async function save(n: number, text: string): Promise<void> {
        const level = JSON.parse(text) as { version?: unknown; rings?: unknown };
        if (level.version !== 1 || !Array.isArray(level.rings)) throw new Error('Not a level');
        const existing = await numbers();
        const next = (existing.at(-1) ?? 0) + 1;
        if (!existing.includes(n) && n !== next) throw new Error(`New levels must be number ${next}`);
        // Keep the file's line endings, so a save only shows real changes.
        const before = existing.includes(n) ? await readFile(file(n), 'utf8') : '';
        const json = JSON.stringify(level, null, 4) + '\n';
        await writeFile(file(n), before.includes('\r\n') ? json.replace(/\n/g, '\r\n') : json);
        if (n > await levelCount()) await setLevelCount(n);
    }

    async function setLevelCount(n: number): Promise<void> {
        const source = await readFile(settings, 'utf8');
        written = source.replace(LEVEL_COUNT, `$1${n}`);
        await writeFile(settings, written);
    }

    /** Only the last level goes, so the numbers never get a gap. */
    async function remove(n: number): Promise<void> {
        const existing = await numbers();
        if (existing.at(-1) !== n || existing.length < 2) throw new Error('Only the last of several levels can be removed');
        await rm(file(n));
        await rm(file(n) + '.meta', { force: true });
        if (await levelCount() >= n) await setLevelCount(n - 1);
    }

    async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
        const send = (status: number, body: unknown) => {
            response.writeHead(status, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify(body));
        };
        try {
            // Other web pages must not be able to write into the game.
            const origin = request.headers.origin;
            if (origin && new URL(origin).host !== request.headers.host) return send(403, { error: 'Wrong origin' });
            const route = /^\/(\d+)?$/.exec((request.url || '/').split('?')[0]);
            if (!route) return send(404, { error: 'Not found' });
            const n = Number(route[1]);
            if (request.method === 'GET' && !route[1]) {
                return send(200, { levels: await numbers(), levelCount: await levelCount() });
            }
            if (request.method === 'GET') return send(200, JSON.parse(await readFile(file(n), 'utf8')));
            if (request.method === 'PUT' && n > 0) {
                if (!request.headers['content-type']?.startsWith('application/json')) {
                    return send(415, { error: 'Send JSON' });
                }
                const chunks: Buffer[] = [];
                for await (const chunk of request) chunks.push(chunk as Buffer);
                await save(n, Buffer.concat(chunks).toString('utf8'));
                return send(200, { ok: true });
            }
            if (request.method === 'DELETE' && n > 0) {
                await remove(n);
                return send(200, { ok: true });
            }
            return send(405, { error: 'Method not allowed' });
        } catch (error) {
            send(400, { error: error instanceof Error ? error.message : String(error) });
        }
    }

    return {
        name: 'levels-api',
        // Raising levelCount must not reload the page: the editor would lose its place.
        async handleHotUpdate({ file: changed, read }) {
            if (path.resolve(changed) === settings && await read() === written) return [];
        },
        configureServer(server) {
            server.middlewares.use('/api/levels', (request, response) => void handle(request, response));
        },
    };
}
