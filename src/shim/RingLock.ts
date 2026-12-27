import { Component } from 'cc';
import { RingSkinId } from '#game/themes/RingSkin';

/** The game's RingLock without rendering. */
export class RingLock extends Component {
    targetId = '';
    skinId = RingSkinId.Blue;
    ringMaterial = null;
    bandWidth = 32;
    handleLength = 0;
    holding = true;
    standalone = false;

    get reach(): number { return this.handleLength > 0 ? this.handleLength : Math.max(1, this.bandWidth) * 1.75; }

    redraw(): void { }
}
