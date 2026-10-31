/**
 * The Spanish 21 Illustrious 18 and Fab 4 — the human's transcription
 * (docs/sp21-i18.md): Walker's set adjusted +4 to the balanced Monkey count
 * for 8-deck redoubling games; hard-total indices govern at any card count.
 */

/** One counted deviation row: the play, the hard total, the upcard, the floored Monkey index. */
export interface Sp21I18Entry {
  kind: 'double' | 'stand' | 'rescue' | 'surrender';
  /** the hard total the row governs (soft hands never match — the set has no soft rows) */
  total: number;
  /** dealer upcard face value (11 = ace) */
  up: number;
  /** the floored Monkey TC at or above which the play applies */
  idx: number;
  /** the Book's PLAY line, verbatim from the transcription */
  label: string;
}

/** The Spanish 21 Illustrious 18 — doubles and stands in transcription order. */
export const SP21_I18: Sp21I18Entry[] = [
  { kind: 'double', total: 7, up: 5, idx: 3, label: 'DOUBLE 7 VS 5' },
  { kind: 'double', total: 8, up: 3, idx: 4, label: 'DOUBLE 8 VS 3' },
  { kind: 'double', total: 9, up: 2, idx: 2, label: 'DOUBLE 9 VS 2' },
  { kind: 'double', total: 9, up: 8, idx: 5, label: 'DOUBLE 9 VS 8' },
  { kind: 'double', total: 10, up: 8, idx: 0, label: 'DOUBLE X VS 8' },
  { kind: 'double', total: 10, up: 9, idx: 2, label: 'DOUBLE X VS 9' },
  { kind: 'double', total: 10, up: 10, idx: 4, label: 'DOUBLE X VS X' },
  { kind: 'double', total: 10, up: 11, idx: 4, label: 'DOUBLE X VS A' },
  { kind: 'stand', total: 13, up: 3, idx: 5, label: 'STAND 13 VS 3' },
  { kind: 'stand', total: 13, up: 4, idx: 4, label: 'STAND 13 VS 4' },
  { kind: 'stand', total: 13, up: 5, idx: 2, label: 'STAND 13 VS 5' },
  { kind: 'stand', total: 13, up: 6, idx: 0, label: 'STAND 13 VS 6' },
  { kind: 'stand', total: 14, up: 2, idx: 3, label: 'STAND 14 VS 2' },
  { kind: 'stand', total: 14, up: 3, idx: 1, label: 'STAND 14 VS 3' },
  { kind: 'stand', total: 14, up: 4, idx: 0, label: 'STAND 14 VS 4' },
  { kind: 'stand', total: 14, up: 5, idx: -1, label: 'STAND 14 VS 5' },
  { kind: 'stand', total: 15, up: 2, idx: 0, label: 'STAND 15 VS 2' },
  { kind: 'stand', total: 17, up: 11, idx: 2, label: 'STAND 17 VS A' },
];

/** The Spanish 21 Fab 4 — the rescue and surrender rows. */
export const SP21_FAB4: Sp21I18Entry[] = [
  { kind: 'rescue', total: 12, up: 8, idx: 1, label: 'FORFEIT A DD 12 VS 8' },
  { kind: 'surrender', total: 15, up: 11, idx: 3, label: 'SURRENDER 15 VS A' },
  { kind: 'surrender', total: 16, up: 10, idx: 2, label: 'SURRENDER 16 VS X' },
  { kind: 'surrender', total: 16, up: 11, idx: 0, label: 'SURRENDER 16 VS A' },
];