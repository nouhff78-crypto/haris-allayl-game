export type GameState = 'TITLE_MENU' | 'PLAYING' | 'JUMPSCARE' | 'GAME_OVER' | 'VICTORY';

export type ZoneId = 'GUARD_ROOM' | 'COURTYARD' | 'STAIRWELL' | 'FIRST_FLOOR';

export type AnomalyKind =
  | 'BOUCHKARA_STALKER'
  | 'POWER_OUTAGE'
  | 'DOOR_KNOCKING'
  | 'TRASH_EYES';

export interface InteractPrompt {
  id: string;
  kind: 'GUARD_DOOR' | 'BREAKER' | 'APT_DOOR' | 'TRASH_BIN';
  labelAr: string;
  highlighted: boolean;
}

export interface HudSnapshot {
  hour: number;
  hourProgress: number;
  zone: ZoneId;
  stamina: number;
  battery: number;
  flashlightOn: boolean;
  sprinting: boolean;
  doorLocked: boolean;
  powerOut: boolean;
  chased: boolean;
  activeAnomalyKind: AnomalyKind | null;
  anomalyLabelAr: string | null;
  dangerSecondsLeft: number | null;
  interactPrompt: InteractPrompt | null;
  survivedAnomalies: number;
}
