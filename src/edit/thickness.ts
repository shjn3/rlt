import { GameSettings } from '#game/config/GameSettings';
import type { LevelData } from '#game/levels/LevelData';

/** The band width a level plays with: its own, or the game's for a level without one. */
export const thicknessOf = (level: LevelData): number => level.thickness ?? GameSettings.ring.thickness;
