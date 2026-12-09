export const MIN_BOARD_ZOOM = 70;
export const MAX_BOARD_ZOOM = 275;
export const MIN_JOURNEY_ZOOM = 110;
export const MAX_JOURNEY_ZOOM = 240;
export const BOARD_ZOOM_STEP = 15;
export const PREVIEW_FOCUSED_ZOOM = 155;

export function clampBoardZoom(percent: number, playingJourney = false): number {
  const min = playingJourney ? MIN_JOURNEY_ZOOM : MIN_BOARD_ZOOM;
  const max = playingJourney ? MAX_JOURNEY_ZOOM : MAX_BOARD_ZOOM;
  return Math.min(max, Math.max(min, percent));
}

export const journeyPanLimit = (zoom: number) => Math.min(.08, Math.max(0, (zoom - 100) / 400));
