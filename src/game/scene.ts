import { Node } from 'cc';
import { ElementLinks } from '#game/gameplay/elements/ring/interaction/ElementLinks';
import { pinStops } from '#game/gameplay/elements/ring/interaction/RingPinStops';
import type { LevelData, RingDefinition } from '#game/levels/LevelData';
import { RingBuilder } from '#game/levels/RingBuilder';
import { RingLock } from '#game/RingLock';
import { RingObject } from '#game/RingObject';

/** A level built the way LevelController builds it. */
export interface Scene {
    board: Node;
    /** In paint order. */
    rings: RingObject[];
    links: ElementLinks;
}

export function buildScene(level: LevelData): Scene {
    const builder = new RingBuilder();
    const board = new Node('Board');
    const definitions = level.rings.filter(ring => ring.position);
    // Chapters list owners first and paint them last, so their locks cover the target band.
    const rings = definitions.slice().reverse().map((definition: RingDefinition) => {
        const node = new Node(definition.id);
        board.addChild(node);
        const ring = node.addComponent(RingObject);
        builder.configure(ring, definition, level.thickness);
        return ring;
    });
    for (const ring of rings) {
        if (definitions.some(data => data.id === ring.objectId && data.stopAtPins)) ring.pinStops = pinStops(ring, rings);
    }
    // A half-edited level may have a latch whose stick is gone.
    const singleLatches = (level.singleLatches ?? []).filter(pin => rings.some(ring => ring.objectId === pin.targetId));
    return { board, rings, links: new ElementLinks({ ...level, singleLatches }, rings) };
}

/** Every visible lock and latch. */
export function locksOf(scene: Scene): RingLock[] {
    const nodes = [...scene.rings.flatMap(ring => ring.node.children), ...scene.board.children];
    return nodes.filter(node => node.active).map(node => node.getComponent(RingLock))
        .filter((lock): lock is RingLock => !!lock);
}
