/** Shows a long list a page at a time. Hidden while one page holds it all. */
export class Pager {
    readonly element = document.createElement('div');
    private readonly label = document.createElement('span');
    private readonly back: HTMLButtonElement;
    private readonly forward: HTMLButtonElement;
    private page = 0;

    constructor(private readonly size: number, changed: () => void) {
        const button = (text: string, title: string, by: number) => {
            const element = document.createElement('button');
            element.textContent = text;
            element.title = title;
            element.onclick = () => {
                this.page += by;
                changed();
            };
            return element;
        };
        this.back = button('‹', 'Previous page', -1);
        this.forward = button('›', 'Next page', 1);
        this.element.className = 'pager';
        this.element.append(this.back, this.label, this.forward);
    }

    first(): void { this.page = 0; }

    /** Goes to the page holding the item at `index`; -1, not in the list, stays. */
    turnTo(index: number): void {
        if (index >= 0) this.page = Math.floor(index / this.size);
    }

    /** The items of this page. */
    take<T>(items: T[]): T[] {
        const pages = Math.max(1, Math.ceil(items.length / this.size));
        this.page = Math.max(0, Math.min(this.page, pages - 1));
        this.element.hidden = pages === 1;
        this.label.textContent = `${this.page + 1} / ${pages}`;
        this.back.disabled = this.page === 0;
        this.forward.disabled = this.page === pages - 1;
        return items.slice(this.page * this.size, (this.page + 1) * this.size);
    }
}
