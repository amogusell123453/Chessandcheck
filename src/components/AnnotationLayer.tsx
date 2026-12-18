import type { AnnotationColor, ArrowAnnotation, Move, Premove, Square } from '../game/types';

interface AnnotationLayerProps {
  flipped: boolean;
  userArrows: ArrowAnnotation[];
  draftArrow: ArrowAnnotation | null;
  engineArrow: Move | null;
  previewArrow: Move | null;
  premove: Premove | null;
}

const ARROW_COLORS: Record<AnnotationColor, string> = {
  orange: 'rgba(255, 170, 0, 0.86)',
  green: 'rgba(129, 182, 76, 0.88)',
  red: 'rgba(235, 97, 80, 0.88)',
  blue: 'rgba(82, 176, 220, 0.86)',
};

function squareCenter(sq: Square, flipped: boolean): { x: number; y: number } {
  const col = flipped ? 7 - sq.c : sq.c;
  const row = flipped ? 7 - sq.r : sq.r;
  return {
    x: (col + 0.5) * 12.5,
    y: (row + 0.5) * 12.5,
  };
}

function buildArrowPoints(
  from: Square,
  to: Square,
  flipped: boolean,
  shaftWidth = 2.6,
  headWidth = 5.8,
  headLength = 4.9,
): string | null {
  const start = squareCenter(from, flipped);
  const end = squareCenter(to, flipped);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return null;

  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  // Slightly inset from square center so piece edge shows clearly
  const insetStart = 2.6;
  const sx = start.x + ux * insetStart;
  const sy = start.y + uy * insetStart;
  const ex = end.x;
  const ey = end.y;
  const bodyLen = Math.max(0.5, len - insetStart - headLength);
  const bx = sx + ux * bodyLen;
  const by = sy + uy * bodyLen;

  const hw = shaftWidth / 2;
  const hhw = headWidth / 2;

  const pts = [
    [sx + px * hw, sy + py * hw],
    [bx + px * hw, by + py * hw],
    [bx + px * hhw, by + py * hhw],
    [ex, ey],
    [bx - px * hhw, by - py * hhw],
    [bx - px * hw, by - py * hw],
    [sx - px * hw, sy - py * hw],
  ];

  return pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
}

export function AnnotationLayer({
  flipped,
  userArrows,
  draftArrow,
  engineArrow,
  previewArrow,
  premove,
}: AnnotationLayerProps) {
  const enginePts = engineArrow
    ? buildArrowPoints(engineArrow.from, engineArrow.to, flipped, 2.35, 5.4, 4.6)
    : null;
  const previewPts = previewArrow
    ? buildArrowPoints(previewArrow.from, previewArrow.to, flipped, 2.2, 5.0, 4.4)
    : null;
  const premovePts = premove
    ? buildArrowPoints(premove.from, premove.to, flipped, 1.8, 4.5, 4.0)
    : null;
  const draftPts = draftArrow
    ? buildArrowPoints(draftArrow.from, draftArrow.to, flipped)
    : null;

  return (
    <svg
      viewBox="0 0 100 100"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      {enginePts && (
        <polygon points={enginePts} fill="rgba(129, 182, 76, 0.84)" />
      )}
      {previewPts && (
        <polygon points={previewPts} fill="rgba(82, 176, 220, 0.82)" />
      )}
      {premovePts && (
        <polygon
          points={premovePts}
          fill="rgba(235, 97, 80, 0.65)"
          stroke="rgba(255, 255, 255, 0.25)"
          strokeWidth="0.25"
        />
      )}
      {userArrows.map((arrow, idx) => {
        const pts = buildArrowPoints(arrow.from, arrow.to, flipped);
        if (!pts) return null;
        return (
          <polygon
            key={`${arrow.from.r}-${arrow.from.c}-${arrow.to.r}-${arrow.to.c}-${idx}`}
            points={pts}
            fill={ARROW_COLORS[arrow.color]}
          />
        );
      })}
      {draftPts && draftArrow && (
        <polygon
          points={draftPts}
          fill={ARROW_COLORS[draftArrow.color]}
          opacity={0.75}
        />
      )}
    </svg>
  );
}
