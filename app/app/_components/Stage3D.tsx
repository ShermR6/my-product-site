"use client";

// One aircraft, full screen, on a dark stage with light beams and a polished
// floor. Opened from a card's model (see Plane3D).

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export default function Stage3D({ id, label, color, tail, reg, onClose }: {
  id: string; label: string; color: string; tail: string;
  /** What is painted on the fuselage: empty when `tail` isn't a registration. */
  reg: string;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
  }, []);

  useEffect(() => {
    let gone = false, stage: { dispose: () => void } | null = null;
    (async () => {
      const [hd, fleet] = await Promise.all([import("../_lib/hd3d"), import("../_lib/fleet3d")]);
      const ok = await hd.loadHd(id);
      if (gone || !canvas.current) return;
      stage = ok ? hd.mountStage(canvas.current, { id, color, tail: reg, letters: fleet.registrationTexture }) : null;
      setState(stage ? "ready" : "failed");
    })().catch(() => { if (!gone) setState("failed"); });
    return () => { gone = true; stage?.dispose(); };
  }, [id, color, reg]);

  return createPortal(
    <dialog ref={box} className="fa-stage" aria-label={`${tail} in 3D`} onClose={onClose} onClick={(e) => e.stopPropagation()}>
      <canvas ref={canvas} role="img" aria-label={`3D model of ${tail}: ${label}. Drag to turn it, scroll or pinch to zoom.`} />
      <div className="fa-stage-name"><b>{tail}</b><span>{label}</span></div>
      <button type="button" className="fa-stage-x" onClick={() => box.current?.close()} aria-label="Close"><X size={20} aria-hidden="true" /></button>
      <div className="fa-stage-hint" role="status">
        {state === "loading" ? "Loading…" : state === "failed" ? "The 3D view couldn’t load on this device." : "Drag to turn. Scroll or pinch to zoom."}
      </div>
    </dialog>,
    document.body,
  );
}
