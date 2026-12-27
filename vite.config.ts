import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath, type Plugin } from 'vite';
import { levelsApi } from './server/levelsApi';

const here = path.dirname(fileURLToPath(import.meta.url));
/** The game project. Set ROTATE_RINGS when it is not next to this folder. */
const game = path.resolve(here, process.env.ROTATE_RINGS || '../rotate-rings');
const scripts = path.join(game, 'assets/scripts');
// Forward slashes: a second spelling of the same file would be bundled as a second class.
const shim = (name: string) => normalizePath(path.join(here, 'src/shim', name));

/** RingObject and RingLock draw with the engine, so the editor swaps in plain versions of them. */
function engineStandIns(): Plugin {
    return {
        name: 'engine-stand-ins',
        enforce: 'pre',
        resolveId(source, importer) {
            const match = /(?:^|\/)(RingObject|RingLock)$/.exec(source);
            if (match && importer && /[\\/](assets[\\/]scripts)[\\/]/.test(importer)) return shim(match[1] + '.ts');
            return null;
        },
    };
}

export default defineConfig({
    plugins: [engineStandIns(), levelsApi(game)],
    resolve: {
        alias: [
            { find: /^cc$/, replacement: shim('cc.ts') },
            { find: /^#game\/RingObject$/, replacement: shim('RingObject.ts') },
            { find: /^#game\/RingLock$/, replacement: shim('RingLock.ts') },
            { find: /^#game\/(.*)$/, replacement: normalizePath(scripts) + '/$1' },
        ],
    },
    // The game's scripts use legacy decorators.
    oxc: { decorator: { legacy: true } },
    server: { fs: { allow: [here, game] } },
});
