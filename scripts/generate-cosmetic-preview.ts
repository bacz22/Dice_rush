import { writeFileSync } from 'node:fs';
import { createProceduralRaceBoard } from '../packages/game-config/src/index';

// Compare skins against an identical, representative route. This is never used to start a race.
const board = createProceduralRaceBoard('forest', 'standard', 41598);
writeFileSync(new URL('../apps/web/src/board-media/cosmetic-preview-track.json', import.meta.url), JSON.stringify(board) + '\n');
