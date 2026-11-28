import { TileRow } from "./ui";

export function HowToPlay({
  penaltySeconds,
  big,
  blankKey = true,
  sameWords = true,
}: {
  penaltySeconds: number;
  big?: boolean;
  blankKey?: boolean;
  sameWords?: boolean;
}) {
  const size = big ? 54 : 34;
  return (
    <section className={`panel p-4 ${big ? "text-2xl" : "text-sm"}`} aria-label="How to play">
      <h2 className={`font-display mb-2 font-bold ${big ? "text-3xl" : "text-lg"}`}>How to play</h2>
      <ul className="text-muted space-y-1.5">
        <li>
          {sameWords ? (
            <>
              Everyone gets the <b className="text-white">same 5 words</b>, one per hurdle.
            </>
          ) : (
            <>
              Everyone gets <b className="text-white">their own 5 words</b>, one per hurdle.
            </>
          )}{" "}
          Each is a 5-letter word with 6 tries.
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <TileRow letters="CRANE" pattern="GBBBB" size={size} /> <span>green = right spot</span>
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <TileRow letters="GHOST" pattern="BBBYB" size={size} /> <span>yellow = wrong spot, gray = not in the word</span>
        </li>
        {blankKey && (
          <li>
            Use <b className="text-white">BLANK</b> to skip a square, or tap a square, to put letters where you want them.
          </li>
        )}
        <li>
          Everyone starts each hurdle <b className="text-white">together</b>. When all are done you&apos;ll see your place, tries and time.
          Tap <b className="text-white">Ready</b> for the next one; its first row is the word you just solved.
        </li>
        <li>The final hurdle starts with your four words filled in, and you get 2 guesses.</li>
        <li>
          Miss a hurdle and you still move on, with <b className="text-white">+{penaltySeconds} seconds</b>.
        </li>
      </ul>
    </section>
  );
}
