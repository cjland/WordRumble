/** Shapes the server sends to the screens. Never contains a word a viewer shouldn't see yet. */

export type Phase = "LOBBY" | "RACING" | "FINISHED" | "CANCELLED";
export type HurdleStatus = "PENDING" | "ACTIVE" | "SOLVED" | "MISSED";

/** Another racer's hurdle as everyone may see it: colours only, never letters. */
export type PublicHurdleDTO = {
  idx: number;
  status: HurdleStatus;
  attempts: number;
  ms: number | null;
  openedAt: string | null;
  /** One pattern per row ("GYBBB"); prefilled rows included. */
  patterns: string[];
  prefilledRows: number;
};

export type RacerDTO = {
  id: string;
  name: string;
  piece: string;
  isBot: boolean;
  ready: boolean;
  racing: boolean;
  finished: boolean;
  finishedAt: string | null;
  place: number | null;
  hurdlesDone: number;
  missed: number;
  attempts: number;
  totalMs: number;
  hurdles: PublicHurdleDTO[];
};

export type RowDTO = { word: string; pattern: string; prefilled: boolean };

/** The viewing player's own hurdle, with their letters. */
export type MyHurdleDTO = {
  idx: number;
  status: HurdleStatus;
  attempts: number;
  ms: number | null;
  openedAt: string | null;
  endedAt: string | null;
  rows: RowDTO[];
  typedAllowed: number;
  /** Only once this hurdle is over for this player. */
  answer: string | null;
};

export type MeDTO = {
  id: string;
  name: string;
  piece: string;
  ready: boolean;
  racing: boolean;
  finishedAt: string | null;
  hurdles: MyHurdleDTO[];
};

export type GameStateDTO = {
  code: string;
  title: string;
  phase: Phase;
  version: number;
  serverNow: string;
  raceStartsAt: string | null;
  /** The hurdle everyone is on (0-4) and when it opens (after its countdown). */
  currentHurdle: number;
  hurdleOpensAt: string | null;
  finishedAt: string | null;
  penaltySeconds: number;
  racers: RacerDTO[];
  /** The five words, only after the race is over. */
  words: string[] | null;
  nextCode: string | null;
  /** For the TV/host: the rematch's display key, so the TV can follow along. */
  nextDisplayKey?: string;
  me?: MeDTO & { isBot?: boolean };
  host?: { displayKey: string; customWords: boolean; demoTools: boolean };
};
