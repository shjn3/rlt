import type { LevelData } from '#game/levels/LevelData';

/** The level being edited, with undo history and the saved state. */
export class LevelDocument {
    private past: string[] = [];
    private future: string[] = [];
    private saved: string;
    private current: string;

    constructor(public number: number, public data: LevelData, isNew = false) {
        this.current = JSON.stringify(data);
        this.saved = isNew ? '' : this.current;
    }

    get isDirty(): boolean { return this.current !== this.saved; }
    get isNew(): boolean { return this.saved === ''; }
    get canUndo(): boolean { return this.past.length > 0; }
    get canRedo(): boolean { return this.future.length > 0; }

    /** Records data as one undo step. Call after changing it. */
    commit(): boolean {
        const next = JSON.stringify(this.data);
        if (next === this.current) return false;
        this.past.push(this.current);
        this.future = [];
        this.current = next;
        return true;
    }

    undo(): void { this.step(this.past, this.future); }
    redo(): void { this.step(this.future, this.past); }
    markSaved(): void { this.saved = this.current; }

    private step(from: string[], to: string[]): void {
        const state = from.pop();
        if (state === undefined) return;
        to.push(this.current);
        this.current = state;
        this.data = JSON.parse(state) as LevelData;
    }
}
