interface LogoProps {
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
  variant?: "wordmark" | "icon";
}

const HEIGHT: Record<NonNullable<LogoProps["size"]>, number> = {
  sm: 22,
  md: 28,
  lg: 38,
  xl: 56,
};

export default function Logo({ className = "", size = "md", variant = "wordmark" }: LogoProps) {
  if (variant === "icon") return <BrandIcon className={className} height={HEIGHT[size]} />;
  return <Wordmark className={className} height={HEIGHT[size]} />;
}

interface RenderProps {
  className: string;
  height: number;
}

function Wordmark({ className, height }: RenderProps) {
  // Жёстко фиксируем общую ширину текста через textLength + lengthAdjust
  // — независимо от того, загружен Inter или система падает на system-ui,
  // 10 букв укладываются ровно в `textLength`. Тогда центр последней
  // буквы «я» = textLength × 0.95, и шапочка над ним всегда точно по центру.
  const viewBoxWidth = 1080;
  const viewBoxHeight = 220;
  const textLength = 1000;
  const yaCenter = textLength * 0.95;
  const letterWidth = textLength / 10;
  const capHalfWidth = letterWidth * 0.45;
  const capCenter = yaCenter - 6;
  return (
    <svg
      role="img"
      aria-label="Траектория"
      className={className}
      width={(height * viewBoxWidth) / viewBoxHeight}
      height={height}
      viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
      fill="currentColor"
    >
      <text
        x="0"
        y="190"
        fontFamily='"Inter", system-ui, -apple-system, "Segoe UI", sans-serif'
        fontSize="170"
        fontWeight="900"
        textLength={textLength}
        lengthAdjust="spacingAndGlyphs"
      >
        Траектория
      </text>
      <polyline
        points={`${capCenter - capHalfWidth},78 ${capCenter},40 ${capCenter + capHalfWidth},78`}
        fill="none"
        stroke="currentColor"
        strokeWidth="22"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BrandIcon({ className, height }: RenderProps) {
  return (
    <svg
      role="img"
      aria-label="Траектория"
      className={className}
      width={height}
      height={height}
      viewBox="0 0 64 64"
      fill="currentColor"
    >
      <text
        x="32"
        y="52"
        textAnchor="middle"
        fontFamily='"Inter", system-ui, -apple-system, "Segoe UI", sans-serif'
        fontSize="44"
        fontWeight="900"
      >
        я
      </text>
      <polyline
        points="12,18 32,2 52,18"
        fill="none"
        stroke="currentColor"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
