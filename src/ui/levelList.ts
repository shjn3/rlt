import { validate } from '../check/validate';
import type { LevelDocument } from '../edit/LevelDocument';
import type { Workspace } from '../store/Workspace';
import { dress, icon } from './icons';
import { LevelFilter } from './levelFilter';
import { Pager } from './pager';

export interface LevelListHost {
    readonly workspace: Workspace;
    current(): LevelDocument;
    open(n: number): void;
    add(): void;
    remove(n: number): void;
}

/** The levels, filtered, each marked valid or invalid, with delete, and a button that adds one. */
export class LevelList {
    /** The data each level had when no solution was found; the mark lasts until it changes. */
    private readonly unsolved = new Map<number, string>();
    /** Why a level could not be read. */
    private readonly unreadable = new Map<number, string>();
    private readonly loading = new Set<number>();

    private readonly filter: LevelFilter;
    private readonly list = document.createElement('div');
    private readonly pager: Pager;
    /** The level that was open at the last render: opening another turns to its page. */
    private opened = 0;
    private readonly count = document.createElement('p');

    /** The controls are made once, so typing in the search box keeps its focus. */
    constructor(root: HTMLElement, private readonly host: LevelListHost) {
        this.filter = new LevelFilter(root, () => {
            this.pager.first();
            this.render();
        });
        this.pager = new Pager(15, () => this.render());
        const add = this.button('', 'New level', () => this.host.add());
        dress(add, 'plus', 'New level');
        add.className = 'add';
        this.count.className = 'count';
        root.append(this.list, this.pager.element, add, this.count);
    }

    solved(doc: LevelDocument, solved: boolean): void {
        if (solved) this.unsolved.delete(doc.number);
        else this.unsolved.set(doc.number, JSON.stringify(doc.data));
        this.render();
    }

    /** Numbers moved, so what was learnt about them no longer holds. */
    forget(): void {
        this.unsolved.clear();
        this.unreadable.clear();
    }

    render(): void {
        const { workspace } = this.host;
        const current = this.host.current().number;
        const numbers = workspace.numbers.includes(current) ? workspace.numbers : [...workspace.numbers, current];
        const shown = numbers.filter(n => {
            const doc = workspace.peek(n);
            // Read every level, hidden or not: the filter looks at what is in it.
            if (!doc) this.load(n);
            return this.filter.matches(n, { data: doc?.data, dirty: !!doc?.isDirty, problem: this.problem(n, doc) });
        });
        if (current !== this.opened) this.pager.turnTo(shown.indexOf(current));
        this.opened = current;
        this.list.replaceChildren(...this.pager.take(shown).map(n => this.row(n, n === current)));
        if (!shown.length) this.list.textContent = 'No level matches';
        this.count.textContent = (shown.length < numbers.length ? `${shown.length} of ${numbers.length}` : numbers.length)
            + (numbers.length === 1 ? ' level' : ' levels');
    }

    private row(n: number, current: boolean): HTMLElement {
        const doc = this.host.workspace.peek(n);
        const problem = this.problem(n, doc);
        const row = document.createElement('div');
        row.className = 'level' + (current ? ' current' : '') + (problem ? ' invalid' : doc ? ' valid' : '');
        const name = this.button(`Level ${n}${doc?.isDirty ? ' *' : ''}`, '', () => this.host.open(n));
        name.className = 'name';
        const mark = document.createElement('span');
        mark.className = 'mark';
        // The blank starting page is not a level yet, so it has no mark.
        const loading = !doc && this.host.workspace.numbers.includes(n);
        mark.textContent = problem ? '✗' : doc ? '✓' : loading ? '…' : '';
        mark.title = problem || (doc ? 'Valid' : loading ? 'Loading' : '');
        const remove = this.button('', `Delete level ${n}`, () => this.host.remove(n));
        remove.className = 'remove';
        remove.append(icon('trash'));
        row.append(name, mark, remove);
        return row;
    }

    private problem(n: number, doc: LevelDocument | undefined): string {
        // The blank page shown before any level is opened has nothing to report.
        if (!doc) return this.unreadable.get(n) ?? '';
        const error = validate(doc.data, n).find(issue => issue.severity === 'error');
        if (error) return error.message;
        return this.unsolved.get(n) === JSON.stringify(doc.data) ? 'No solution found' : '';
    }

    private load(n: number): void {
        const { workspace } = this.host;
        if (this.loading.has(n) || this.unreadable.has(n) || !workspace.target || !workspace.numbers.includes(n)) return;
        this.loading.add(n);
        workspace.open(n)
            .catch(error => { this.unreadable.set(n, (error as Error).message); })
            .finally(() => {
                this.loading.delete(n);
                this.render();
            });
    }

    private button(text: string, title: string, action: () => void): HTMLButtonElement {
        const button = document.createElement('button');
        button.textContent = text;
        button.title = title;
        button.onclick = action;
        return button;
    }
}
