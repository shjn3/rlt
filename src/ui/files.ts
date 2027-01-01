import { fullCheck, validate } from '../check/validate';
import type { LevelDocument } from '../edit/LevelDocument';
import { download, zip } from '../store/download';
import { ask, tell } from './dialog';
import { allowFolder, canOpenFolder, folderTarget, pickFolder, type FolderHandle } from '../store/folder';
import { fileName, toText } from '../store/levels';
import { recentFolders, remember } from '../store/recent';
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

    const recent = $<HTMLSelectElement>('recent');
    let folders: FolderHandle[] = [];

    async function listRecent(): Promise<void> {
        folders = canOpenFolder() ? await recentFolders() : [];
        recent.replaceChildren(new Option('Open recent\u2026', ''), ...folders.map((folder, i) => new Option(folder.name, String(i))));
        recent.hidden = !folders.length;
    }

    const mayDiscard = async () => !workspace.unsaved.length
        || await ask('Open a folder?', 'The unsaved changes will be discarded.', 'Discard and open', true);

    async function use(folder: FolderHandle): Promise<void> {
        await workspace.use(folderTarget(folder));
        await host.show(workspace.numbers[0]);
        await remember(folder);
        await listRecent();
    }

    async function openLevels(): Promise<void> {
        if (!await mayDiscard()) return;
        let folder: FolderHandle;
        try {
            folder = await pickFolder();
        } catch (error) {
            // Closing the folder dialog is not a failure.
            if ((error as Error).name === 'AbortError') return;
            throw error;
        }
        await use(folder);
    }

    async function openRecent(folder: FolderHandle): Promise<void> {
        if (!await mayDiscard()) return;
        if (!await allowFolder(folder)) return tell('Could not open the folder', 'The browser was not allowed to edit it.');
        await use(folder);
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
    recent.onchange = run(async () => {
        const folder = folders[Number(recent.value)];
        // Back to the title, so the same folder can be chosen again.
        recent.value = '';
        if (folder) await openRecent(folder);
    });
    run(listRecent)();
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
