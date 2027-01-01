import type { CSSProperties } from "react";

// Ordre, largeur (en % du décor) et léger décalage de chaque pierre, du bas vers le haut.
const H = [0.427, 0.406, 0.427, 0.392, 0.417, 0.415, 0.406, 0.44, 0.408, 0.377, 0.406, 0.356];
const PILE = [[1, 37, 0.6, 0], [7, 32.5, -0.8, 1], [4, 30, 1.2, -1], [8, 26.5, -0.5, 1.5], [3, 25.5, 1, -1], [6, 22, -1.1, 0.5], [2, 20.5, 0.7, -1.5], [9, 17.5, -0.3, 1], [5, 16, 0.8, 0], [10, 13, -0.6, -2], [11, 11, 0.5, 1], [12, 8, -0.2, 0]] as const;
export const LEDGE = 20.5; // hauteur de la margelle, en % du décor
export const CAIRN = (() => {
  let y = LEDGE;
  return PILE.map(([n, w, x, r]) => { const h = (w * H[n - 1] * 1344) / 1800; const s = { n, w, x, r, bottom: y, h }; y += h * 0.85; return s; });
})();

export function Scene({ word, stones, drop, className = "", children }: { word?: string; stones: number; drop?: boolean; className?: string; children?: React.ReactNode }) {
  return (
    <div className={`scene ${className}`}>
      <div className="plate" aria-hidden="true">
        <img className="sky" src="/img/aube.webp" alt="" width={1344} height={1800} fetchPriority="high" />
        <div className="shade" />
        {word ? <div className="word" style={{ "--n": Math.max(word.length, 5) } as CSSProperties}>{word}</div> : null}
        <div className="cairn">
          {CAIRN.slice(0, stones).map((s, i) => (
            <img key={s.n} src={`/img/pierre-${s.n}.webp`} alt="" className={drop && i === stones - 1 ? "drop" : ""}
              style={{ width: `${s.w}%`, left: `${50 + s.x - s.w / 2}%`, bottom: `${s.bottom}%`, rotate: `${s.r}deg`, zIndex: i } as CSSProperties} />
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
