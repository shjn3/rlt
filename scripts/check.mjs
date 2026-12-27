// Runs the editor's full check on every level and fails on the ones the game would reject. Writes nothing.
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
let failed = 0;
try {
    const { fullCheck } = await server.ssrLoadModule('/src/check/validate.ts');
    const { readdir, readFile } = await import('node:fs/promises');
    const folder = `${process.env.ROTATE_RINGS || '../rotate-rings'}/assets/resources/levels/`;
    const files = (await readdir(folder)).filter(name => /^level-\d+\.json$/.test(name));
    for (const name of files.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
        const level = JSON.parse(await readFile(folder + name, 'utf8'));
        const issues = fullCheck(level, Number(name.match(/\d+/)[0]));
        if (issues.some(issue => issue.severity === 'error')) failed++;
        console.log(`${name}: ${issues.map(issue => `${issue.severity}: ${issue.message}`).join(' | ') || 'ok'}`);
    }
} finally {
    await server.close();
}
process.exit(failed ? 1 : 0);
