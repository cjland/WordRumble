/** Game pieces: emoji that render on every phone and TV. */
export const PIECES = [
  { id: "fox", emoji: "🦊", label: "Fox" },
  { id: "bear", emoji: "🐻", label: "Bear" },
  { id: "panda", emoji: "🐼", label: "Panda" },
  { id: "frog", emoji: "🐸", label: "Frog" },
  { id: "tiger", emoji: "🐯", label: "Tiger" },
  { id: "lion", emoji: "🦁", label: "Lion" },
  { id: "koala", emoji: "🐨", label: "Koala" },
  { id: "monkey", emoji: "🐵", label: "Monkey" },
  { id: "octopus", emoji: "🐙", label: "Octopus" },
  { id: "unicorn", emoji: "🦄", label: "Unicorn" },
  { id: "turtle", emoji: "🐢", label: "Turtle" },
  { id: "penguin", emoji: "🐧", label: "Penguin" },
  { id: "owl", emoji: "🦉", label: "Owl" },
  { id: "bee", emoji: "🐝", label: "Bee" },
  { id: "dolphin", emoji: "🐬", label: "Dolphin" },
  { id: "dino", emoji: "🦖", label: "Dinosaur" },
  { id: "rabbit", emoji: "🐰", label: "Rabbit" },
  { id: "cat", emoji: "🐱", label: "Cat" },
  { id: "dog", emoji: "🐶", label: "Dog" },
  { id: "chick", emoji: "🐥", label: "Chick" },
  { id: "turkey", emoji: "🦃", label: "Turkey" },
  { id: "rocket", emoji: "🚀", label: "Rocket" },
  { id: "cactus", emoji: "🌵", label: "Cactus" },
  { id: "pizza", emoji: "🍕", label: "Pizza" },
] as const;

export type PieceId = (typeof PIECES)[number]["id"];
export const PIECE_IDS = PIECES.map((p) => p.id) as string[];

export function pieceEmoji(id: string | null | undefined): string {
  return PIECES.find((p) => p.id === id)?.emoji ?? "🙂";
}
