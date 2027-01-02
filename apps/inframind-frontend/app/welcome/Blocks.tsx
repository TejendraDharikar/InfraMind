type Colour = "blue" | "cyan" | "slate" | "green" | "red" | "violet";
/** Corner (x to the lower right, y to the lower left, z up), size, and colour. */
export type BlockSpec = [x: number, y: number, z: number, w: number, d: number, h: number, colour: Colour];

const SIDES: Record<Colour, [top: string, left: string, right: string]> = {
  blue: ["#60a5fa", "#2563eb", "#1e40af"],
  cyan: ["#67e8f9", "#0891b2", "#155e75"],
  slate: ["#64748b", "#475569", "#334155"],
  green: ["#4ade80", "#16a34a", "#166534"],
  red: ["#f87171", "#dc2626", "#991b1b"],
  violet: ["#a78bfa", "#7c3aed", "#4c1d95"],
};

type Corner = [x: number, y: number, z: number];

const project = ([x, y, z]: Corner) => [(x - y) * 0.866, (x + y) * 0.5 - z];
const points = (...corners: Corner[]) =>
  corners.map((corner) => project(corner).map((n) => n.toFixed(1)).join()).join(" ");

/** A square around the whole picture, so that nothing is cut off. */
function viewBox(blocks: BlockSpec[]) {
  const corners = blocks.flatMap(([x, y, z, w, d, h]) =>
    [x, x + w].flatMap((X) => [y, y + d].flatMap((Y) => [z, z + h].map((Z) => project([X, Y, Z])))),
  );
  const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const size = Math.max(width, height);
  // Against the left edge, in line with the text below, and standing on the bottom.
  return [left, top + height - size, size, size].map((n) => n.toFixed(1)).join(" ");
}

/** A small 3D picture made of blocks, listed from back to front. */
export default function Blocks({ blocks, className = "" }: { blocks: BlockSpec[]; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox={viewBox(blocks)} className={className}>
      {blocks.map(([x, y, z, w, d, h, colour], i) => {
        const [top, left, right] = SIDES[colour];
        const [X, Y, Z] = [x + w, y + d, z + h];
        return (
          <g key={i}>
            <polygon fill={left} points={points([x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z])} />
            <polygon fill={right} points={points([X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z])} />
            <polygon fill={top} points={points([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z])} />
          </g>
        );
      })}
    </svg>
  );
}
