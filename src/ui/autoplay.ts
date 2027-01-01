import { validate } from '../check/validate';
import { solve } from '../check/solve';
import { autoFit } from '../edit/autofit';
import type { LevelData } from '#game/levels/LevelData';
import type { Playtest } from '../play/Playtest';
import type { SolutionPanel } from './solution';

export interface AutoPlayHost {
    level(): LevelData;
    number(): number;
    /** Every level, in order. */
    numbers(): number[];
    open(n: number): Promise<void>;
    /** The playtest on the board, if any. */
    playtest(): Playtest | null;
    stop(): void;
    notify(message: string): void;
    /** Replaces the open level, as one undo step. */
    apply(level: LevelData): void;
}

/** How long a cleared level stays up before the next one. */
const REST = 1200;

/** Solves and plays one level after another, from the one that is open. */
export class AutoPlay {
    private play: Playtest | null = null;
    /** A start still waiting to run is dropped when another takes its place. */
    private request = 0;

    constructor(private readonly host: AutoPlayHost, private readonly panel: SolutionPanel) { }

    /** Anything else taking the board, such as Stop or opening a level, ends auto play. */
    get active(): boolean { return !!this.play && this.host.playtest() === this.play; }

    toggle(): void {
        if (!this.active) return this.start();
        this.play = null;
        this.host.stop();
        this.host.notify('Auto play stopped');
    }

    private start(): void {
        this.play = null;
        this.host.stop();
        const level = this.host.level(), n = this.host.number();
        if (level.mode !== 'ring-release' || !level.rings.length) {
            return this.host.notify(`Auto play stopped: level ${n} cannot be played.`);
        }
        this.host.notify(`Checking level ${n}, and adjusting it if needed…`);
        // Lets the message paint before the search holds the page.
        const request = ++this.request;
        setTimeout(() => {
            if (request === this.request && this.host.level() === level) this.run(level, n);
        }, 30);
    }

    private run(level: LevelData, n: number): void {
        const fit = autoFit(level, n);
        if (!fit) {
            return this.host.notify(`Auto play stopped: no spacing or size makes level ${n} work. Check its problems.`);
        }
        const changed = fit.level !== level;
        if (changed) this.host.apply(fit.level);
        const solution = solve(fit.level);
        this.panel.show(solution);
        if (!solution.solved) return this.host.notify(`Auto play stopped: no solution found for level ${n}.`);
        const play = this.panel.run(solution.steps, 0, () => setTimeout(() => void this.next(play), REST));
        this.play = play;
        this.host.notify(changed ? `Level ${n} adjusted: spacing ${Math.round(fit.spacing * 100)}%, `
            + `size ${Math.round(fit.size * 100)}%. Ctrl+Z undoes it.` : '');
    }

    private async next(finished: Playtest): Promise<void> {
        if (this.play !== finished || !this.active) return;
        const current = this.host.number();
        const n = this.host.numbers().find(number => number > current);
        if (n === undefined) {
            this.play = null;
            return this.host.notify('Auto play finished');
        }
        await this.host.open(n);
        if (this.host.number() === n) this.start();
    }
}
