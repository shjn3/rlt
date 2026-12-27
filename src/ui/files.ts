import { fullCheck, validate } from '../check/validate';
import type { LevelDocument } from '../edit/LevelDocument';
import { download, zip } from '../store/download';
import { ask, tell } from './dialog';
import { canOpenFolder, openFolder } from '../store/folder';
import { fileName, toText } from '../store/levels';
import type { Workspace } from '../store/Workspace';

export interface FilesHost {
    readonly workspace: Workspace;
    current(): LevelDocument;
    /** Show level n, or a blank one when there are none. */
    show(n: number | undefined): Promise<void>;
    notify(message: string): void;
    /** Whether a solution was found for a level. */
    solved(doc: LevelDocument, solved: boolean): void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const errors = (doc: LevelDocument) => validate(doc.data, doc.number).filter(issue => issue.severity === 'error');

/** Opening, importing, downloading and checking level files. */
export function bindFiles(host: FilesHost): void {
    const { workspace } = host;
    const input = $<HTMLInputElement>('files');

    async function openLevels(): Promise<void> {
        if (workspace.unsaved.length
            && !await ask('Open a folder?', 'The unsaved changes will be discarded.', 'Discard and open', true)) return;
        try {
            await workspace.use(await openFolder());
        } catch (error) {
            // Closing the folder dialog is not a failure.
            if ((error as Error).name !== 'AbortError') await tell('Could not open the folder', (error as Error).message);
            return;
        }
        await host.show(workspace.numbers[0]);
    }

    async function importFiles(files: File[]): Promise<void> {
        if (!files.length) return;
        const { numbers, report } = await workspace.import(files);
        if (numbers.length) await host.show(numbers[0]);
        host.notify(`Imported ${numbers.length} of ${files.length} files`);
        if (numbers.length < files.length) await tell('Some files were not imported', report.join('\n'));
    }

    async function loadAll(): Promise<LevelDocument[]> {
        const all: LevelDocument[] = [];
        for (const n of workspace.numbers) all.push(await workspace.open(n));
        return all;
    }

    async function downloadLevel(): Promise<void> {
        const doc = host.current();
        const bad = errors(doc);
        if (bad.length && !await ask('This level has errors', bad.map(i => i.message).join('\n'), 'Download anyway')) return;
        download(fileName(doc.number), toText(doc.data));
        if (!workspace.target) doc.markSaved();
        host.notify(`Downloaded ${fileName(doc.number)}`);
    }

    async function downloadAll(): Promise<void> {
        const all = await loadAll();
        if (!all.length) return host.notify('There are no levels to download');
        const bad = all.filter(doc => errors(doc).length).map(doc => doc.number);
        const gap = all.some((doc, i) => doc.number !== i + 1);
        const problems = [
            bad.length ? `Levels with errors: ${bad.join(', ')}` : '',
            gap ? 'Level numbers are not 1, 2, 3 and so on without gaps.' : '',
        ].filter(Boolean).join('\n');
        if (problems && !await ask('Some levels have problems', problems, 'Download anyway')) return;
        download('levels.zip', zip(all.map(doc => ({ name: fileName(doc.number), text: toText(doc.data) }))));
        if (!workspace.target) all.forEach(doc => doc.markSaved());
        host.notify(`Downloaded ${all.length} levels as levels.zip`);
    }

    async function checkAll(): Promise<void> {
        const lines = (await loadAll()).map(doc => {
            const issues = fullCheck(doc.data, doc.number, found => host.solved(doc, found.solved));
            return `Level ${doc.number}: ${issues.length ? issues.map(i => i.message).join(' ') : 'ok'}`;
        });
        host.notify('Checked all levels');
        await tell('Check all levels', lines.join('\n') || 'There are no levels to check.');
    }

    const run = (action: () => Promise<void>) => () => void action().catch(error => tell('Something went wrong', (error as Error).message));
    $('open-folder').hidden = !canOpenFolder();
    $('open-folder').onclick = run(openLevels);
    $('import').onclick = () => input.click();
    input.onchange = run(async () => {
        const files = Array.from(input.files ?? []);
        input.value = '';
        await importFiles(files);
    });
    $('download').onclick = run(downloadLevel);
    $('download-all').onclick = run(downloadAll);
    $('check-all').onclick = run(checkAll);
    window.addEventListener('dragover', event => event.preventDefault());
    window.addEventListener('drop', event => {
        event.preventDefault();
        run(() => importFiles(Array.from(event.dataTransfer?.files ?? []).filter(file => file.name.endsWith('.json'))))();
    });
}
