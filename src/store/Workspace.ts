import type { LevelData } from '#game/levels/LevelData';
import { LevelDocument } from '../edit/LevelDocument';
import { fileName, levelNumber, readLevel, renumber, type LevelTarget } from './levels';

/** The levels of this session. Each keeps its own edits and undo history while another is open. */
export class Workspace {
    private readonly documents = new Map<number, LevelDocument>();
    private saved: number[] = [];

    /** Without a target, levels live in the page until they are downloaded. */
    constructor(public target: LevelTarget | null) { }

    get numbers(): number[] {
        return [...new Set([...this.saved, ...this.documents.keys()])].sort((a, b) => a - b);
    }

    get next(): number { return (this.numbers.at(-1) ?? 0) + 1; }
    get unsaved(): LevelDocument[] {
        return this.numbers.map(n => this.documents.get(n)).filter((doc): doc is LevelDocument => !!doc?.isDirty);
    }

    peek(n: number): LevelDocument | undefined { return this.documents.get(n); }
    add(doc: LevelDocument): void { this.documents.set(doc.number, doc); }

    async use(target: LevelTarget): Promise<void> {
        const numbers = await target.list();
        this.target = target;
        this.saved = numbers;
        this.documents.clear();
    }

    async open(n: number): Promise<LevelDocument> {
        let doc = this.documents.get(n);
        if (!doc) {
            const data = await this.target!.load(n);
            // Another call may have opened it while this one was reading.
            doc = this.documents.get(n) ?? new LevelDocument(n, data);
            this.add(doc);
        }
        return doc;
    }

    async save(doc: LevelDocument): Promise<void> {
        await this.target!.save(doc.number, doc.data);
        doc.markSaved();
        this.saved = await this.target!.list();
    }

    /**
     * Removes level n and moves every later one down a number, so there is no gap. With a target this writes
     * at once, so other unsaved levels have to be saved first. It cannot be undone.
     */
    async delete(n: number): Promise<void> {
        const unsaved = this.unsaved.map(doc => doc.number).filter(number => number !== n);
        if (this.target && unsaved.length) throw new Error(`Save level ${unsaved.join(', ')} first.`);
        // A level that was never saved is only in the page.
        if (this.target && !this.saved.includes(n)) {
            this.documents.delete(n);
            return;
        }
        const numbers = this.numbers;
        const from = numbers.indexOf(n);
        // Everything is read before anything is written.
        const later: LevelData[] = [];
        for (const number of numbers.slice(from + 1)) later.push(structuredClone((await this.open(number)).data));
        for (const number of numbers.slice(from)) this.documents.delete(number);
        for (const [i, data] of later.entries()) {
            const number = numbers[from + i];
            renumber(data, number);
            if (this.target) await this.target.save(number, data);
            else this.add(new LevelDocument(number, data, true));
        }
        if (this.target) {
            await this.target.remove(numbers.at(-1)!);
            this.saved = await this.target.list();
        }
    }

    /**
     * Takes in level files. `level-N.json` becomes level N, replacing it as one undo step;
     * any other name is added after the last level. Returns what happened, one line per file.
     */
    async import(files: File[]): Promise<{ numbers: number[]; report: string[] }> {
        const numbers: number[] = [], report: string[] = [];
        const order = [...files].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
        for (const file of order) {
            try {
                const level = readLevel(await file.text());
                const n = levelNumber(file.name) || this.next;
                renumber(level, n);
                if (this.numbers.includes(n)) {
                    const doc = await this.open(n);
                    doc.data = level;
                    doc.commit();
                    report.push(`${file.name}: replaced level ${n}`);
                } else {
                    this.add(new LevelDocument(n, level, true));
                    report.push(`${file.name}: added as ${fileName(n)}`);
                }
                numbers.push(n);
            } catch (error) {
                report.push(`${file.name}: ${(error as Error).message}`);
            }
        }
        return { numbers, report };
    }
}
