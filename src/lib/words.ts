import { VALID_WORDS } from "@/data/valid";

let valid: Set<string> | null = null;

/** Every word a player may guess (shared by phones and the server). */
export function isValidWord(word: string): boolean {
  if (!valid) valid = new Set(VALID_WORDS);
  return valid.has(word.toLowerCase());
}
