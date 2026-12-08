export const MIN_BOARD_ZOOM = 70;
export const MAX_BOARD_ZOOM = 275;
export const BOARD_ZOOM_STEP = 15;
export const PREVIEW_FOCUSED_ZOOM = 155;

export const clampBoardZoom = (percent: number) => Math.min(MAX_BOARD_ZOOM, Math.max(MIN_BOARD_ZOOM, percent));
