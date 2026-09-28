import { Fragment, type CSSProperties } from "react";

import styles from "./landing.module.css";

const SCATTERED_LINE = "흩어진 하루를,";
const FLOW_LINE = "하나의 흐름으로.";
/** Art-directed start offsets (em, em, deg) so each glyph flies in from a different fragment. */
const SCATTER_OFFSETS = [
  [-0.74, -0.52, -26],
  [0.3, 0.84, 18],
  [-0.22, -0.96, 32],
  [0.62, 0.66, -16],
  [-0.5, 0.74, 24],
  [0.86, -0.58, -34],
  [1.2, 0.36, 42],
] as const;
const SCATTERED_WORDS = splitGlyphs(SCATTERED_LINE);

export function KineticTitle({ id, className }: { id: string; className?: string }) {
  return (
    <h1 id={id} className={className}>
      <span className="sr-only">{`${SCATTERED_LINE} ${FLOW_LINE}`}</span>
      <span className={styles.titleScatter} aria-hidden="true">
        {SCATTERED_WORDS.map((word, wordIndex) => (
          <Fragment key={wordIndex}>
            {wordIndex > 0 && " "}
            <span className={styles.titleWord}>
              {word.map(({ glyph, index }) => {
                const [x, y, rotation] = SCATTER_OFFSETS[index % SCATTER_OFFSETS.length];
                return (
                  <span
                    key={index}
                    className={styles.titleGlyph}
                    style={{ "--i": index, "--x": `${x}em`, "--y": `${y}em`, "--r": `${rotation}deg` } as CSSProperties}
                  >
                    {glyph}
                  </span>
                );
              })}
            </span>
          </Fragment>
        ))}
      </span>
      <span className={styles.titleFlow} aria-hidden="true">{FLOW_LINE}</span>
    </h1>
  );
}

function splitGlyphs(text: string) {
  let index = 0;
  return text.split(" ").map((word) => Array.from(word, (glyph) => ({ glyph, index: index++ })));
}
