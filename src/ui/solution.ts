import type { LevelData } from '#game/levels/LevelData';
import { replay, type Move, type Solution } from '../check/solve';
import { Playtest } from '../play/Playtest';

export interface SolutionHost {
    level(): LevelData;
    /** Shows this board in place of the editor's, as a playtest. */
    show(play: Playtest): void;
    render(): void;
}

/** Increments per frame, and frames to rest after a move. */
const SPEED = 2;
const REST = 20;

/** The moves that clear the level, played on the board. */
export class SolutionPanel {
    private frame = 0;

    constructor(private readonly root: HTMLElement, private readonly host: SolutionHost) { }

    /** Whether the moves are running, so the board should not be touched. */
    get playing(): boolean { return !!this.frame; }

    stop(): void {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
    }

    show(solution: Solution | null): void {
        this.root.replaceChildren();
        if (!solution) return;
        const add = (tag: string, text: string) => {
            const element = document.createElement(tag);
            element.textContent = text;
            this.root.append(element);
            return element;
        };
        const moves = solution.steps.length;
        add('h3', solution.solved ? `Solvable in ${moves} ${moves === 1 ? 'move' : 'moves'}` : 'No solution found');
        if (!solution.solved) {
            add('p', (solution.gaveUp ? 'The search hit its limit' : 'Every position tried ends stuck')
                + `, still held: ${solution.left.join(', ')}.` + (moves ? ' The moves below get furthest.' : ''));
        }
        if (!moves) return;
        add('button', 'Play solution').onclick = () => this.run(solution.steps, 0);
        solution.steps.forEach((step, i) => {
            const line = add('button', `${i + 1}. ${step.text}` + (step.frees.length ? `. Frees ${step.frees.join(', ')}` : ''));
            line.className = 'step';
            // Plays from the position this move starts at.
            line.onclick = () => this.run(solution.steps.slice(0, i + 1), i);
        });
    }

    /** Plays `moves`, jumping straight through the first `skip`. `done` is not called if it is stopped. */
    run(moves: Move[], skip: number, done?: () => void): Playtest {
        this.stop();
        const play = new Playtest(this.host.level(), this.host.render, false);
        for (const _ of replay(play, moves.slice(0, skip))) { /* no animation */ }
        play.moves = skip;
        this.host.show(play);
        const rest = moves.slice(skip);
        let index = 0, wait = REST;
        let running = replay(play, rest.slice(0, 1));
        const tick = () => {
            if (wait) wait--;
            else {
                let ended = false;
                for (let i = 0; i < SPEED && !ended; i++) ended = !!running.next().done;
                if (ended) {
                    play.moves++;
                    if (++index >= rest.length) {
                        this.frame = 0;
                        this.host.render();
                        return done?.();
                    }
                    running = replay(play, rest.slice(index, index + 1));
                    wait = REST;
                }
                this.host.render();
            }
            this.frame = requestAnimationFrame(tick);
        };
        this.frame = requestAnimationFrame(tick);
        return play;
    }
}
