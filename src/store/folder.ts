import { fileName, levelNumber, readLevel, toText, type LevelTarget } from './levels';

/** The part of the File System Access API used here; only Chrome and Edge have it. */
interface FileHandle {
    getFile(): Promise<File>;
    createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}
export interface FolderHandle {
    name: string;
    isSameEntry(other: FolderHandle): Promise<boolean>;
    requestPermission(options: { mode: 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
    keys(): AsyncIterable<string>;
    getFileHandle(name: string, options?: { create: boolean }): Promise<FileHandle>;
    removeEntry(name: string): Promise<void>;
}
type Picker = (options: { mode: 'readwrite' }) => Promise<FolderHandle>;

const picker = () => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;

export const canOpenFolder = () => !!picker();

/** A folder of level files on this computer. Saving writes straight into it. */
export const pickFolder = (): Promise<FolderHandle> => picker()!.call(window, { mode: 'readwrite' });

/** Asks to use a folder again; the browser only allows that straight after a click. */
export async function allowFolder(folder: FolderHandle): Promise<boolean> {
    return await folder.requestPermission({ mode: 'readwrite' }) === 'granted';
}

export function folderTarget(folder: FolderHandle): LevelTarget {
    const read = async (n: number) => (await (await folder.getFileHandle(fileName(n))).getFile()).text();
    const known = new Set<number>();
    return {
        name: `folder "${folder.name}"`,
        async list() {
            known.clear();
            for await (const name of folder.keys()) if (levelNumber(name)) known.add(levelNumber(name));
            return [...known].sort((a, b) => a - b);
        },
        load: async n => readLevel(await read(n)),
        async save(n, level) {
            // Keep the file's line endings, so a save only shows real changes.
            const crlf = known.has(n) && (await read(n)).includes('\r\n');
            const writer = await (await folder.getFileHandle(fileName(n), { create: true })).createWritable();
            await writer.write(crlf ? toText(level).replace(/\n/g, '\r\n') : toText(level));
            await writer.close();
            known.add(n);
        },
        async remove(n) {
            await folder.removeEntry(fileName(n));
            // Cocos keeps one beside each file of a game project.
            await folder.removeEntry(fileName(n) + '.meta').catch(() => { });
            known.delete(n);
        },
    };
}
