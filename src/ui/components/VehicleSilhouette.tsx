import React from 'react';
import type { BodyStyleSvgGeometry, EraThemeId } from '../../engine/types/dataSchemas';
import type { BodyMaterial } from '../../engine/types/gameState';

export interface VehicleSilhouetteProps {
  bodyStyleId: string;
  wheelbaseMm?: number;
  cylinders?: number;
  eraThemeId?: EraThemeId;
  bodyMaterial?: BodyMaterial;
  compact?: boolean;
  svgGeometry?: BodyStyleSvgGeometry;
  className?: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function renderWheel(
  cx: number,
  cy: number,
  r: number,
  style: 'spoke' | 'artillery' | 'disc' | 'alloy',
  keyPrefix: string
): React.ReactNode {
  const rimR = r * 0.72;
  const hubR = r * 0.22;

  if (style === 'spoke') {
    const spokes = Array.from({ length: 10 }, (_, i) => {
      const a = (i * Math.PI * 2) / 10;
      return (
        <line
          key={`${keyPrefix}-sp-${i}`}
          x1={cx + Math.cos(a) * hubR}
          y1={cy + Math.sin(a) * hubR}
          x2={cx + Math.cos(a) * rimR}
          y2={cy + Math.sin(a) * rimR}
          stroke="var(--silhouette-accent)"
          strokeWidth={1.1}
        />
      );
    });
    return (
      <g key={keyPrefix}>
        <circle cx={cx} cy={cy} r={r} fill="var(--silhouette-wheel)" />
        <circle cx={cx} cy={cy} r={rimR} fill="var(--bg-surface)" stroke="var(--silhouette-stroke)" strokeWidth={1.3} />
        {spokes}
        <circle cx={cx} cy={cy} r={hubR} fill="var(--silhouette-accent)" stroke="var(--silhouette-stroke)" strokeWidth={1} />
      </g>
    );
  }

  if (style === 'artillery') {
    const spokes = Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI * 2) / 8;
      return (
        <line
          key={`${keyPrefix}-art-${i}`}
          x1={cx + Math.cos(a) * hubR}
          y1={cy + Math.sin(a) * hubR}
          x2={cx + Math.cos(a) * rimR}
          y2={cy + Math.sin(a) * rimR}
          stroke="var(--silhouette-stroke)"
          strokeWidth={2.2}
          strokeLinecap="round"
        />
      );
    });
    return (
      <g key={keyPrefix}>
        <circle cx={cx} cy={cy} r={r} fill="var(--silhouette-wheel)" />
        <circle cx={cx} cy={cy} r={rimR} fill="var(--bg-subtle)" stroke="var(--silhouette-stroke)" strokeWidth={1.4} />
        {spokes}
        <circle cx={cx} cy={cy} r={hubR * 1.15} fill="var(--silhouette-accent)" stroke="var(--silhouette-stroke)" strokeWidth={1.1} />
      </g>
    );
  }

  // 'disc' or 'alloy'
  return (
    <g key={keyPrefix}>
      <circle cx={cx} cy={cy} r={r} fill="var(--silhouette-wheel)" />
      <circle cx={cx} cy={cy} r={rimR * 1.04} fill="none" stroke="var(--bg-surface)" strokeWidth={1.2} opacity={0.85} />
      <circle cx={cx} cy={cy} r={rimR * 0.88} fill="var(--silhouette-fill)" stroke="var(--silhouette-stroke)" strokeWidth={1.4} />
      <circle cx={cx} cy={cy} r={hubR * 1.35} fill="var(--silhouette-accent)" stroke="var(--silhouette-stroke)" strokeWidth={1.1} />
    </g>
  );
}

export const VehicleSilhouette: React.FC<VehicleSilhouetteProps> = ({
  bodyStyleId,
  wheelbaseMm = 2650,
  cylinders = 4,
  eraThemeId = '1900s',
  bodyMaterial = 'wood_steel',
  compact = false,
  svgGeometry,
  className = '',
}) => {
  const is1900s = eraThemeId === '1900s';
  const is1920s = eraThemeId === '1920s';
  const is1930sPlus = !is1900s && !is1920s;

  // Normalize wheelbase (2000..3600 mm) to SVG axle distance
  const wbNorm = clamp((wheelbaseMm - 1950) / 1650, 0, 1);
  const axleSpan = 128 + wbNorm * 68; // 128..196 px
  const centerX = 162;
  const frontAxleX = centerX + axleSpan / 2;
  const rearAxleX = centerX - axleSpan / 2;

  const groundY = 114;
  const wheelR = bodyStyleId === 'runabout' ? 19 : bodyStyleId === 'light_truck' ? 20 : is1930sPlus ? 18 : 19;
  const wheelY = groundY - wheelR;

  // Hood length responds visibly to cylinder count (1, 2, 4, 6, 8)
  const cyl = clamp(cylinders, 1, 12);
  const baseHood =
    cyl <= 1 ? 26 : cyl <= 2 ? 33 : cyl <= 4 ? 46 : cyl <= 6 ? 60 : 72;
  const hoodLen =
    bodyStyleId === 'runabout'
      ? Math.max(20, baseHood - 14)
      : bodyStyleId === 'roadster'
        ? baseHood + 10
        : baseHood;

  // Radiator front edge
  const frontTipX = frontAxleX + (is1930sPlus ? 18 : 14);
  const firewallX = frontTipX - hoodLen;

  // Body bottom sill & beltline
  const sillY = groundY - (bodyStyleId === 'runabout' ? 24 : 21);
  const beltY = is1930sPlus ? sillY - 22 : sillY - 24;
  const hoodTopY = beltY + (bodyStyleId === 'roadster' ? 2 : 3);

  // Wheel style based on era & geometry override
  const wheelStyle: 'spoke' | 'artillery' | 'disc' | 'alloy' =
    svgGeometry?.wheelStyle ??
    (is1900s || bodyStyleId === 'runabout'
      ? 'spoke'
      : is1920s
        ? bodyStyleId === 'sedan' || bodyStyleId === 'coupe'
          ? 'disc'
          : 'artillery'
        : 'disc');

  // Fender curvature: 0 = flat pioneer mudguards, 1 = 1930s streamlined skirts
  const fenderCurve =
    svgGeometry?.fenderCurvature ??
    (is1930sPlus ? 0.88 : is1920s ? 0.5 : 0.2);

  const hasRunningBoards =
    svgGeometry?.hasRunningBoards ??
    (bodyStyleId !== 'runabout' && !(is1930sPlus && bodyStyleId === 'roadster'));

  const isOpen =
    svgGeometry?.hasOpenCabin ??
    (bodyStyleId === 'runabout' || bodyStyleId === 'phaeton' || bodyStyleId === 'touring' || bodyStyleId === 'roadster');

  // Cabin rear end & tail
  const rearTailX = rearAxleX - (bodyStyleId === 'runabout' ? 14 : bodyStyleId === 'light_truck' ? 24 : 22);
  const cabinStartX = firewallX - (is1930sPlus ? 10 : 6);
  const windshieldTopX = cabinStartX - (is1930sPlus ? 14 : is1920s ? 6 : 2);
  const roofH =
    bodyStyleId === 'limousine'
      ? 33
      : bodyStyleId === 'sedan'
        ? 31
        : bodyStyleId === 'coupe'
          ? 26
          : bodyStyleId === 'light_truck'
            ? 32
            : 24;
  const roofY = beltY - roofH;

  const louverCount = Math.min(8, Math.max(2, cyl));
  const louverStartX = firewallX + 8;
  const louverStep = Math.max(4, (hoodLen - 16) / Math.max(1, louverCount));

  // Build main body silhouette path
  const renderBodyShell = (): React.ReactNode => {
    if (bodyStyleId === 'runabout') {
      return (
        <g>
          {/* Curved-dash pioneer carriage body */}
          <path
            d={`M ${rearTailX} ${sillY}
                L ${rearTailX - 2} ${beltY - 2}
                L ${rearTailX + 26} ${beltY - 2}
                L ${rearTailX + 30} ${beltY + 7}
                L ${firewallX} ${beltY + 7}
                Q ${frontTipX - 4} ${beltY + 7}, ${frontTipX} ${sillY - 3}
                L ${frontTipX - 4} ${sillY} Z`}
            fill="var(--silhouette-fill)"
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          {/* High seat backrest & cushion */}
          <path
            d={`M ${rearTailX + 10} ${beltY - 2} L ${rearTailX + 10} ${beltY - 17} Q ${rearTailX + 18} ${beltY - 19}, ${rearTailX + 22} ${beltY - 12} L ${rearTailX + 22} ${beltY - 2}`}
            fill="var(--silhouette-accent)"
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.4}
          />
          {/* Steering tiller */}
          <line
            x1={cabinStartX - 6}
            y1={beltY + 6}
            x2={cabinStartX - 18}
            y2={beltY - 14}
            stroke="var(--silhouette-stroke)"
            strokeWidth={2}
            strokeLinecap="round"
          />
          <circle cx={cabinStartX - 18} cy={beltY - 14} r={2.2} fill="var(--silhouette-accent)" />
        </g>
      );
    }

    if (bodyStyleId === 'light_truck') {
      const cabEndX = Math.max(rearAxleX + 18, cabinStartX - 44);
      const bedY = beltY + 3;
      return (
        <g>
          {/* Cab + hood */}
          <path
            d={`M ${cabEndX} ${sillY}
                L ${cabEndX} ${roofY}
                L ${windshieldTopX} ${roofY}
                L ${cabinStartX} ${hoodTopY}
                L ${frontTipX - 2} ${hoodTopY + 3}
                L ${frontTipX} ${sillY} Z`}
            fill="var(--silhouette-fill)"
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          {/* Cab window */}
          <polygon
            points={`${windshieldTopX + 3},${roofY + 4} ${cabEndX - 5},${roofY + 4} ${cabEndX - 5},${beltY - 1} ${cabinStartX - 2},${beltY - 1}`}
            fill="var(--silhouette-glass)"
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.2}
          />
          {/* Rear cargo flatbed & side stakes */}
          <rect
            x={rearTailX}
            y={bedY}
            width={cabEndX - rearTailX}
            height={sillY - bedY}
            fill="var(--silhouette-fill)"
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.6}
          />
          {bodyMaterial === 'wood_steel' && (
            <>
              <line x1={rearTailX + 2} y1={bedY + 6} x2={cabEndX - 2} y2={bedY + 6} stroke="var(--silhouette-accent)" strokeWidth={1.2} />
              <line x1={rearTailX + 2} y1={bedY + 12} x2={cabEndX - 2} y2={bedY + 12} stroke="var(--silhouette-accent)" strokeWidth={1.2} />
            </>
          )}
        </g>
      );
    }

    if (isOpen) {
      // Phaeton, Touring, Roadster
      const isRoadster = bodyStyleId === 'roadster';
      const trunkDropY = isRoadster ? beltY + 4 : beltY - 1;
      const rearDeckStart = isRoadster ? rearAxleX + 6 : rearTailX + 16;
      const topStackX = rearDeckStart - 16;

      return (
        <g>
          {/* Open car hull */}
          <path
            d={`M ${rearTailX} ${sillY}
                Q ${rearTailX - 2} ${trunkDropY + 6}, ${rearTailX + 6} ${trunkDropY}
                L ${rearDeckStart} ${beltY}
                L ${cabinStartX} ${hoodTopY}
                L ${frontTipX - (is1930sPlus ? 5 : 2)} ${hoodTopY + (is1930sPlus ? 4 : 2)}
                Q ${frontTipX + 2} ${hoodTopY + 12}, ${frontTipX} ${sillY}
                Z`}
            fill="var(--silhouette-fill)"
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.8}
            strokeLinejoin="round"
          />

          {/* Raked windshield */}
          <line
            x1={cabinStartX}
            y1={hoodTopY}
            x2={windshieldTopX}
            y2={beltY - (isRoadster ? 17 : 21)}
            stroke="var(--silhouette-stroke)"
            strokeWidth={2}
            strokeLinecap="round"
          />

          {/* Folded convertible canvas top stack */}
          <path
            d={`M ${topStackX} ${beltY}
                Q ${topStackX + 4} ${beltY - 11}, ${rearDeckStart + 4} ${beltY - 9}
                L ${rearDeckStart + 6} ${beltY} Z`}
            fill="var(--silhouette-accent)"
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.2}
          />

          {/* Seat headrest bumps */}
          <path
            d={`M ${cabinStartX - 28} ${beltY} Q ${cabinStartX - 24} ${beltY - 7}, ${cabinStartX - 18} ${beltY}`}
            fill="var(--silhouette-stroke)"
            opacity={0.7}
          />
          {bodyStyleId !== 'roadster' && (
            <path
              d={`M ${rearDeckStart - 6} ${beltY} Q ${rearDeckStart - 2} ${beltY - 8}, ${rearDeckStart + 4} ${beltY}`}
              fill="var(--silhouette-stroke)"
              opacity={0.7}
            />
          )}

          {/* Steering wheel hint */}
          <line
            x1={cabinStartX - 4}
            y1={hoodTopY + 1}
            x2={cabinStartX - 14}
            y2={beltY - 8}
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.6}
          />
        </g>
      );
    }

    // Closed bodies: Sedan, Coupe, Limousine
    const isCoupe = bodyStyleId === 'coupe';
    const isLimo = bodyStyleId === 'limousine';
    const trunkLen = isCoupe ? 26 : isLimo ? 22 : 24;
    const cabinBackX = rearTailX + trunkLen;
    const roofRearX = is1930sPlus
      ? cabinBackX - (isCoupe ? 10 : 6)
      : cabinBackX + (isCoupe ? 6 : 3);

    const midPillarX = (windshieldTopX + roofRearX) / 2;
    const rearPillarThirdX = windshieldTopX + (roofRearX - windshieldTopX) * 0.66;

    return (
      <g>
        {/* Closed coachwork body */}
        <path
          d={`M ${rearTailX} ${sillY}
              Q ${rearTailX - 2} ${beltY + 6}, ${rearTailX + 6} ${beltY + 2}
              L ${cabinBackX} ${beltY}
              ${
                is1930sPlus
                  ? `Q ${roofRearX + 2} ${roofY + 4}, ${roofRearX} ${roofY}`
                  : `L ${roofRearX} ${roofY}`
              }
              L ${windshieldTopX} ${roofY}
              L ${cabinStartX} ${hoodTopY}
              L ${frontTipX - (is1930sPlus ? 6 : 2)} ${hoodTopY + (is1930sPlus ? 4 : 2)}
              Q ${frontTipX + 2} ${hoodTopY + 12}, ${frontTipX} ${sillY}
              Z`}
          fill="var(--silhouette-fill)"
          stroke="var(--silhouette-stroke)"
          strokeWidth={1.8}
          strokeLinejoin="round"
        />

        {/* Side windows greenhouse */}
        {isLimo ? (
          <>
            <polygon
              points={`${windshieldTopX + 2},${roofY + 4} ${midPillarX - 8},${roofY + 4} ${midPillarX - 8},${beltY - 2} ${cabinStartX - 2},${beltY - 2}`}
              fill="var(--silhouette-glass)"
              stroke="var(--silhouette-stroke)"
              strokeWidth={1.1}
            />
            <polygon
              points={`${midPillarX - 4},${roofY + 4} ${rearPillarThirdX - 3},${roofY + 4} ${rearPillarThirdX - 3},${beltY - 2} ${midPillarX - 4},${beltY - 2}`}
              fill="var(--silhouette-glass)"
              stroke="var(--silhouette-stroke)"
              strokeWidth={1.1}
            />
            <polygon
              points={`${rearPillarThirdX + 1},${roofY + 4} ${roofRearX - 4},${roofY + 4} ${cabinBackX - 5},${beltY - 2} ${rearPillarThirdX + 1},${beltY - 2}`}
              fill="var(--silhouette-glass)"
              stroke="var(--silhouette-stroke)"
              strokeWidth={1.1}
            />
          </>
        ) : isCoupe ? (
          <polygon
            points={`${windshieldTopX + 2},${roofY + 4} ${roofRearX - 4},${roofY + 4} ${cabinBackX - 5},${beltY - 2} ${cabinStartX - 2},${beltY - 2}`}
            fill="var(--silhouette-glass)"
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.2}
          />
        ) : (
          <>
            <polygon
              points={`${windshieldTopX + 2},${roofY + 4} ${midPillarX - 2},${roofY + 4} ${midPillarX - 2},${beltY - 2} ${cabinStartX - 2},${beltY - 2}`}
              fill="var(--silhouette-glass)"
              stroke="var(--silhouette-stroke)"
              strokeWidth={1.1}
            />
            <polygon
              points={`${midPillarX + 2},${roofY + 4} ${roofRearX - 4},${roofY + 4} ${cabinBackX - 5},${beltY - 2} ${midPillarX + 2},${beltY - 2}`}
              fill="var(--silhouette-glass)"
              stroke="var(--silhouette-stroke)"
              strokeWidth={1.1}
            />
          </>
        )}
      </g>
    );
  };

  // Fenders & Running Boards
  const renderFenders = (): React.ReactNode => {
    if (bodyStyleId === 'runabout') {
      // Minimal curved bicycle-style pioneer mudguards
      return (
        <g fill="none" stroke="var(--silhouette-stroke)" strokeWidth={2.2} strokeLinecap="round">
          <path d={`M ${rearAxleX - wheelR - 4} ${wheelY + 4} A ${wheelR + 5} ${wheelR + 5} 0 0 1 ${rearAxleX + wheelR + 4} ${wheelY + 2}`} />
          <path d={`M ${frontAxleX - wheelR - 4} ${wheelY + 2} A ${wheelR + 5} ${wheelR + 5} 0 0 1 ${frontAxleX + wheelR + 4} ${wheelY + 4}`} />
        </g>
      );
    }

    const frontFenderDrop = is1930sPlus ? wheelY + 9 : wheelY + 3;
    const rearFenderDrop = is1930sPlus ? wheelY + 9 : wheelY + 3;

    return (
      <g>
        {/* Running board */}
        {hasRunningBoards && (
          <line
            x1={rearAxleX + wheelR + 2}
            y1={sillY + 3}
            x2={frontAxleX - wheelR - 2}
            y2={sillY + 3}
            stroke="var(--silhouette-stroke)"
            strokeWidth={3}
            strokeLinecap="round"
          />
        )}

        {/* Rear fender */}
        <path
          d={`M ${rearAxleX - wheelR - (is1930sPlus ? 7 : 4)} ${rearFenderDrop}
              C ${rearAxleX - wheelR - 3} ${wheelY - wheelR - 9},
                ${rearAxleX + wheelR + 4} ${wheelY - wheelR - 9},
                ${rearAxleX + wheelR + 5} ${sillY + 3}`}
          fill={fenderCurve > 0.7 ? 'var(--silhouette-fill)' : 'none'}
          stroke="var(--silhouette-stroke)"
          strokeWidth={is1930sPlus ? 2 : 2.4}
          strokeLinecap="round"
        />

        {/* Front fender */}
        <path
          d={`M ${frontAxleX - wheelR - 5} ${sillY + 3}
              C ${frontAxleX - wheelR - 4} ${wheelY - wheelR - 10},
                ${frontAxleX + wheelR + 3} ${wheelY - wheelR - 10},
                ${frontAxleX + wheelR + (is1930sPlus ? 8 : 5)} ${frontFenderDrop}`}
          fill={fenderCurve > 0.7 ? 'var(--silhouette-fill)' : 'none'}
          stroke="var(--silhouette-stroke)"
          strokeWidth={is1930sPlus ? 2 : 2.4}
          strokeLinecap="round"
        />
      </g>
    );
  };

  return (
    <div className={`w-full overflow-hidden select-none ${className}`}>
      <svg
        viewBox="0 0 320 130"
        role="img"
        aria-label={`Fahrzeug-Silhouette ${bodyStyleId}`}
        className={`w-full h-auto ${compact ? 'max-h-[78px]' : 'max-h-[140px]'}`}
      >
        {/* Subtle Drafting Baseline */}
        <line
          x1="14"
          y1={groundY}
          x2="306"
          y2={groundY}
          stroke="var(--silhouette-ground)"
          strokeWidth={1.2}
          strokeDasharray={is1900s ? '4 3' : undefined}
        />

        {/* Optional Wheelbase Dimension Tick in Full Designer Mode */}
        {!compact && (
          <g opacity={0.65}>
            <line
              x1={rearAxleX}
              y1={groundY + 7}
              x2={frontAxleX}
              y2={groundY + 7}
              stroke="var(--text-muted)"
              strokeWidth={1}
            />
            <line x1={rearAxleX} y1={groundY + 4} x2={rearAxleX} y2={groundY + 10} stroke="var(--text-muted)" strokeWidth={1} />
            <line x1={frontAxleX} y1={groundY + 4} x2={frontAxleX} y2={groundY + 10} stroke="var(--text-muted)" strokeWidth={1} />
            <text
              x={centerX}
              y={groundY + 13}
              textAnchor="middle"
              fontSize="8.5"
              fill="var(--text-muted)"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {Math.round(wheelbaseMm)} mm · {cyl} Zyl.
            </text>
          </g>
        )}

        {/* Main Body Shell */}
        {renderBodyShell()}

        {/* Beltline / Coachwork Trim */}
        {bodyStyleId !== 'runabout' && (
          <line
            x1={rearTailX + 10}
            y1={beltY + 5}
            x2={frontTipX - 4}
            y2={hoodTopY + 5}
            stroke="var(--silhouette-accent)"
            strokeWidth={is1930sPlus ? 1.8 : 1.1}
            strokeDasharray={bodyMaterial === 'wood_steel' && is1900s ? '5 2' : undefined}
          />
        )}

        {/* Engine Bay Cooling Louvers (scale with cylinders!) */}
        {bodyStyleId !== 'runabout' &&
          Array.from({ length: louverCount }, (_, idx) => {
            const lx = louverStartX + idx * louverStep;
            return (
              <line
                key={`louver-${idx}`}
                x1={lx}
                y1={hoodTopY + 7}
                x2={lx - (is1930sPlus ? 2 : 0)}
                y2={hoodTopY + 16}
                stroke="var(--silhouette-stroke)"
                strokeWidth={1.1}
                opacity={0.7}
              />
            );
          })}

        {/* Brass / Chrome Headlamp */}
        <g>
          <ellipse
            cx={frontTipX + (is1930sPlus ? 1 : 2)}
            cy={hoodTopY + 12}
            rx={is1930sPlus ? 4.5 : 3.6}
            ry={3.2}
            fill="var(--silhouette-accent)"
            stroke="var(--silhouette-stroke)"
            strokeWidth={1.1}
          />
        </g>

        {/* Fenders & Running Boards */}
        {renderFenders()}

        {/* Front & Rear Wheels */}
        {renderWheel(rearAxleX, wheelY, wheelR, wheelStyle, 'rear-wheel')}
        {renderWheel(frontAxleX, wheelY, wheelR, wheelStyle, 'front-wheel')}
      </svg>
    </div>
  );
};
