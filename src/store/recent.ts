import type { FolderHandle } from './folder';

/** Folders opened before, newest first. Their handles can only be kept in IndexedDB. */
const DATABASE = 'rings-level-tools', STORE = 'folders', KEY = 'recent';
const MOST = 5;

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    try {
        return await new Promise<T>((resolve, reject) => {
            const transaction = database.transaction(STORE, mode);
            const request = action(transaction.objectStore(STORE));
            transaction.oncomplete = () => resolve(request.result);
            transaction.onabort = () => reject(transaction.error);
        });
    } finally {
        database.close();
    }
}

export const recentFolders = async (): Promise<FolderHandle[]> =>
    await run('readonly', store => store.get(KEY)) ?? [];

export async function remember(folder: FolderHandle): Promise<void> {
    const others: FolderHandle[] = [];
    for (const other of await recentFolders()) if (!await folder.isSameEntry(other)) others.push(other);
    await run('readwrite', store => store.put([folder, ...others].slice(0, MOST), KEY));
}
