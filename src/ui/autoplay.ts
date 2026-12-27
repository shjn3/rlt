import { validate } from '../check/validate';
import { solve } from '../check/solve';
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
}

/** How long a cleared level stays up before the next one. */
const REST = 1200;

/** Solves and plays one level after another, from the one that is open. */
export class AutoPlay {
    private play: Playtest | null = null;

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
        if (level.mode !== 'ring-release' || validate(level, n).some(issue => issue.severity === 'error')) {
            return this.host.notify(`Auto play stopped: level ${n} cannot be played. Check its problems.`);
        }
        const solution = solve(level);
        this.panel.show(solution);
        if (!solution.solved) return this.host.notify(`Auto play stopped: no solution found for level ${n}.`);
        const play = this.panel.run(solution.steps, 0, () => setTimeout(() => void this.next(play), REST));
        this.play = play;
        this.host.notify('');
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
