"use client";

// A turning 3D model of one aircraft, in its paint colour. Drag to spin it.
// The 3D code loads on demand, so screens that never show a model don't pay
// for it. Without WebGL the box just keeps its soft glow.

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Maximize2 } from "lucide-react";
import { FAMILY_LABEL, familyOf, modelOf } from "../_lib/paint";
import { hasHd } from "../_lib/hdList";
import type { ViewHandle } from "../_lib/fleet3d";

const Stage3D = dynamic(() => import("./Stage3D"), { ssr: false });

export default function Plane3D({
  type, color, tail, height = 160, speed, start, tag = true, className = "",
}: {
  type?: string | null;
  color: string;
  tail: string;
  height?: number | string;
  speed?: number;
  /** Starting angle, so a row of models doesn't turn in lockstep. */
  start?: number;
  /** Show the shape name in the corner. */
  tag?: boolean;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<ViewHandle | null>(null);
  const latest = useRef(color);
  const latestTail = useRef(tail);
  // Read once, when the model is set up: a card moving in the list (a search,
  // an aircraft added) changes its starting angle, and that alone must not
  // tear the model down and build it again.
  const motion = useRef({ speed, start });
  const [big, setBig] = useState(false);
  const family = familyOf(type);
  const real = modelOf(type);
  const modelId = real?.id ?? "";
  const modelV = real?.v ?? "";
  // A borrowed model (an R22 drawn as an R44) keeps the general name.
  const label = real?.exact ? real.label : FAMILY_LABEL[family];

  useEffect(() => {
    latest.current = color;
    handle.current?.setColor(color);
  }, [color]);

  // The registration painted on the fuselage: only a real tail number.
  const reg = /^[A-Z0-9-]{3,8}$/i.test(tail) ? tail : "";
  useEffect(() => {
    latestTail.current = reg;
    handle.current?.setTail(reg);
  }, [reg]);

  useEffect(() => {
    let gone = false;
    import("../_lib/fleet3d").then((m) => {
      if (gone || !canvas.current) return;
      handle.current = m.mount(canvas.current, {
        family, color: latest.current, ...motion.current, tail: latestTail.current,
        model: modelId ? { id: modelId, v: modelV } : null,
      });
    }).catch(() => {});
    return () => {
      gone = true;
      handle.current?.dispose();
      handle.current = null;
    };
  }, [family, modelId, modelV]);

  return (
    <div className={`fa-vp ${className}`} style={{ height, ["--paint" as string]: color }}>
      <canvas ref={canvas} role="img" aria-label={`3D model of ${tail}: ${label}. Drag to turn it.`} />
      {tag && <span className="fa-vp-tag">{label}</span>}
      {hasHd(modelId) && (
        <button type="button" className="fa-vp-big" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setBig(true); }} aria-label={`View ${tail} full screen`} title="View full screen">
          <Maximize2 size={15} aria-hidden="true" />
        </button>
      )}
      {big && <Stage3D id={modelId} label={label} color={color} tail={tail} reg={reg} onClose={() => setBig(false)} />}
    </div>
  );
}
