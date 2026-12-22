import React from 'react';
import type { EngineSpec } from '../../engine/types/gameState';

const CYLINDER_WIDTH = 34;
const GAP = 10;

/** Side view of a small engine with exactly as many cylinders as the design has */
export const EngineDrawing: React.FC<{ spec: EngineSpec }> = ({ spec }) => {
  const count = Math.max(1, spec.cylinders);
  const isAngled = spec.layout !== 'inline';
  const blockWidth = count * CYLINDER_WIDTH + (count - 1) * GAP + 28;
  const left = 150 - blockWidth / 2;
  const stroke = '#4A3B2A';

  return (
    <svg
      viewBox="0 0 300 170"
      role="img"
      aria-label={`Motor mit ${count} ${count === 1 ? 'Zylinder' : 'Zylindern'}`}
      className="mx-auto block h-40 w-full"
    >
      <ellipse cx={150} cy={157} rx={blockWidth / 2 + 45} ry={5} fill="#E3D8C3" />
      {Array.from({ length: count }, (_, i) => {
        const x = left + 14 + i * (CYLINDER_WIDTH + GAP);
        const centre = x + CYLINDER_WIDTH / 2;
        const tilt = isAngled ? (i % 2 === 0 ? -14 : 14) : 0;
        return (
          <g key={i} transform={`rotate(${tilt} ${centre} 100)`}>
            <rect
              x={x}
              y={42}
              width={CYLINDER_WIDTH}
              height={60}
              rx={3}
              fill={spec.cooling === 'air' ? '#B9B2A3' : '#8E9AA0'}
              stroke={stroke}
              strokeWidth={1.5}
            />
            {spec.cooling === 'air' &&
              [50, 58, 66, 74, 82, 90].map((y) => (
                <line
                  key={y}
                  x1={x - 4}
                  x2={x + CYLINDER_WIDTH + 4}
                  y1={y}
                  y2={y}
                  stroke={stroke}
                  strokeWidth={2.5}
                />
              ))}
            <rect x={x + 4} y={32} width={CYLINDER_WIDTH - 8} height={11} rx={3} fill="#B98B4B" stroke={stroke} strokeWidth={1.5} />
            <path d={`M${centre} 32 v-10 M${centre - 4} 22 h8`} stroke={stroke} strokeWidth={2.5} />
          </g>
        );
      })}
      <path
        d={`M${left} 100 h${blockWidth} v26 q0 22 -22 22 h${-(blockWidth - 44)} q-22 0 -22 -22 z`}
        fill="#6F7476"
        stroke={stroke}
        strokeWidth={1.5}
      />
      <circle cx={left + blockWidth + 20} cy={122} r={31} fill="#A98F6A" stroke={stroke} strokeWidth={2} />
      <circle cx={left + blockWidth + 20} cy={122} r={22} fill="#F5EFE4" stroke={stroke} strokeWidth={1.5} />
      {[0, 60, 120].map((deg) => (
        <line
          key={deg}
          x1={left + blockWidth - 2}
          x2={left + blockWidth + 42}
          y1={122}
          y2={122}
          stroke={stroke}
          strokeWidth={4}
          transform={`rotate(${deg} ${left + blockWidth + 20} 122)`}
        />
      ))}
      <circle cx={left + blockWidth + 20} cy={122} r={5} fill={stroke} />
    </svg>
  );
};
