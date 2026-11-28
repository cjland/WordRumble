import { TileRow } from "./ui";

export function HowToPlay({ penaltySeconds, big }: { penaltySeconds: number; big?: boolean }) {
  const size = big ? 54 : 34;
  return (
    <section className={`panel p-4 ${big ? "text-2xl" : "text-sm"}`} aria-label="How to play">
      <h2 className={`font-display mb-2 font-bold ${big ? "text-3xl" : "text-lg"}`}>How to play</h2>
      <ul className="text-muted space-y-1.5">
        <li>
          Everyone races through the <b className="text-white">same 5 hurdles</b>. Each one is a 5-letter word with 6 tries.
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <TileRow letters="CRANE" pattern="GBBBB" size={size} /> <span>green = right spot</span>
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <TileRow letters="GHOST" pattern="BBBYB" size={size} /> <span>yellow = wrong spot, gray = not in the word</span>
        </li>
        <li>
          Everyone starts each hurdle <b className="text-white">together</b>. The next one starts when everybody&apos;s done, and its first row
          is the word you just solved.
        </li>
        <li>On the final hurdle your four words are filled in, and you get 2 guesses.</li>
        <li>
          Miss a hurdle and you still move on, but you get <b className="text-white">+{penaltySeconds} seconds</b>.
        </li>
        <li>
          Only your solving time counts (not the waiting). Fastest total wins; <b className="text-white">fewer tries</b> breaks a tie.
        </li>
      </ul>
    </section>
  );
}
