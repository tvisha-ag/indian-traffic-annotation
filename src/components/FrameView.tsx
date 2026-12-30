import {
  CLASS_COLOR,
  CLASS_SHORT,
  frameSrc,
  type Frame,
} from "../lib/data";

interface OverlayProps {
  frame: Frame;
  showLabels?: boolean;
  animate?: boolean;
}

/** SVG boxes + HTML tags in the frame's own 0..100 coordinate system. */
export function BoxOverlay({ frame, showLabels = true, animate = false }: OverlayProps) {
  return (
    <>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {frame.boxes.map((b, i) => {
          const color = CLASS_COLOR[b.c];
          return (
            <rect
              key={i}
              x={(b.cx - b.w / 2) * 100}
              y={(b.cy - b.h / 2) * 100}
              width={b.w * 100}
              height={b.h * 100}
              fill="none"
              stroke={color}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              pathLength={1}
              className={animate ? "box-draw" : undefined}
              style={animate ? { animationDelay: `${180 + i * 85}ms` } : undefined}
            />
          );
        })}
      </svg>
      {showLabels &&
        frame.boxes.map((b, i) => {
          const x1 = (b.cx - b.w / 2) * 100;
          const x2 = (b.cx + b.w / 2) * 100;
          const y1 = (b.cy - b.h / 2) * 100;
          const flip = x1 > 76;
          const nearTop = y1 < 8;
          return (
            <span
              key={i}
              className="box-label"
              style={{
                left: `${flip ? x2 : x1}%`,
                top: `${y1}%`,
                background: CLASS_COLOR[b.c],
                transform: `translateX(${flip ? "-100%" : "0"}) translateY(${nearTop ? "0" : "-100%"})`,
              }}
            >
              {CLASS_SHORT[b.c]}
            </span>
          );
        })}
    </>
  );
}

/** Image + overlay sized by the image itself (used in the modal and specimen). */
export function FrameImage({
  frame,
  showBoxes = true,
  showLabels = true,
  animate = false,
  maxHeight = "68vh",
  className = "",
}: {
  frame: Frame;
  showBoxes?: boolean;
  showLabels?: boolean;
  animate?: boolean;
  maxHeight?: string;
  className?: string;
}) {
  return (
    <div className={`relative inline-block max-w-full ${className}`}>
      <img
        src={frameSrc(frame.key)}
        alt={`Road scene ${frame.key}, ${frame.objects} annotated objects`}
        className="block h-auto w-auto max-w-full"
        style={{ maxHeight }}
        loading="lazy"
        draggable={false}
      />
      {showBoxes && <BoxOverlay frame={frame} showLabels={showLabels} animate={animate} />}
    </div>
  );
}

/**
 * Uniform 4:3 contact-sheet tile. The photo is letterboxed (never cropped), so
 * the overlay coordinates stay exact; width/height are derived from the real
 * aspect ratio so no object is ever hidden by framing.
 */
export function FrameTile({
  frame,
  showBoxes = true,
  showLabels = false,
  priority = false,
}: {
  frame: Frame;
  showBoxes?: boolean;
  showLabels?: boolean;
  priority?: boolean;
}) {
  const r = frame.size.w / frame.size.h;
  const t = 4 / 3;
  const inner =
    r >= t
      ? { width: "100%", aspectRatio: `${r}`, top: "50%", transform: "translateY(-50%)" as const }
      : { height: "100%", aspectRatio: `${r}`, left: "50%", transform: "translateX(-50%)" as const };
  return (
    <div className="tile-shell h-full w-full" style={{ aspectRatio: "4 / 3" }}>
      <div className={`absolute bg-night ${r >= t ? "left-0" : "top-0"}`} style={inner}>
        <img
          src={frameSrc(frame.key)}
          alt={`Road scene ${frame.key}: ${frame.objects} annotated objects`}
          className="absolute inset-0 h-full w-full select-none"
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
        />
        {showBoxes && <BoxOverlay frame={frame} showLabels={showLabels} />}
      </div>
    </div>
  );
}
