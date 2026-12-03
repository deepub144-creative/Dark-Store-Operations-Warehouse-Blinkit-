"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  IconRealisticSliderArrow,
  IconRealisticCheck,
  IconRealisticTrackChevrons,
} from "@/components/RealIcons";

export default function SlideButton({
  text,
  onSlideComplete,
  color = "#0c831f",
  icon = null,
  resetKey = "",
}) {
  const [completed, setCompleted] = useState(false);

  const trackRef = useRef(null);
  const knobRef = useRef(null);
  const fillRef = useRef(null);
  const labelRef = useRef(null);
  const chevronsRef = useRef(null);

  const isDraggingRef = useRef(false);
  const completedRef = useRef(false);
  const pointerIdRef = useRef(null);
  const dragMetricsRef = useRef({ left: 0, width: 320, maxDrag: 264, startX: 0, startTime: 0 });
  const currentDragXRef = useRef(0);
  const rafIdRef = useRef(0);

  const onSlideCompleteRef = useRef(onSlideComplete);
  onSlideCompleteRef.current = onSlideComplete;

  const paintPosition = useCallback((x, dragging) => {
    const width = Math.max(120, dragMetricsRef.current.width || 320);
    const maxDrag = Math.max(10, width - 56);
    const clamped = Math.max(0, Math.min(maxDrag, Number.isFinite(x) ? x : 0));
    const scaleX = Math.max(0.15, Math.min(1, (clamped + 56) / width));

    if (knobRef.current) {
      knobRef.current.style.transition = dragging ? "none" : "transform 240ms var(--ios-spring)";
      knobRef.current.style.transform = `translate3d(${clamped}px, 0, 0) scale(${dragging ? 1.05 : 1})`;
    }
    if (fillRef.current) {
      fillRef.current.style.transition = dragging ? "none" : "transform 220ms var(--ios-spring)";
      fillRef.current.style.transform = `scaleX(${scaleX})`;
    }
    if (labelRef.current) {
      labelRef.current.style.opacity = String(Math.max(0.22, 1 - clamped / 145));
    }
    if (chevronsRef.current) {
      chevronsRef.current.style.opacity = String(Math.max(0.08, 1 - clamped / 95));
    }
  }, []);

  useEffect(() => {
    completedRef.current = false;
    isDraggingRef.current = false;
    pointerIdRef.current = null;
    currentDragXRef.current = 0;
    setCompleted(false);
    if (trackRef.current) {
      const w = Math.max(120, trackRef.current.clientWidth || 320);
      dragMetricsRef.current.width = w;
      dragMetricsRef.current.maxDrag = Math.max(10, w - 56);
    }
    paintPosition(0, false);
  }, [text, resetKey, paintPosition]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    };
  }, []);

  const triggerComplete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    isDraggingRef.current = false;
    pointerIdRef.current = null;
    const maxDrag = dragMetricsRef.current.maxDrag || 264;
    currentDragXRef.current = maxDrag;
    paintPosition(maxDrag, false);
    setCompleted(true);
    try {
      navigator.vibrate?.(15);
    } catch {}
    // Invoke handler on next frame so completed visual state paints immediately with zero jank
    requestAnimationFrame(() => {
      try {
        onSlideCompleteRef.current?.();
      } catch {}
    });
  }, [paintPosition]);

  const handlePointerDown = useCallback(
    (e) => {
      if (completedRef.current || !trackRef.current) return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
      e.stopPropagation();

      const rect = trackRef.current.getBoundingClientRect();
      const width = Math.max(120, rect.width || 320);
      const maxDrag = Math.max(10, width - 56);
      const offsetX = e.clientX - rect.left;

      // Wide comfortable thumb grab zone (left 55% of track or anywhere on the knob)
      if (offsetX > Math.max(96, width * 0.58)) return;

      dragMetricsRef.current = {
        left: rect.left,
        width,
        maxDrag,
        startX: e.clientX,
        startTime: performance.now(),
      };
      isDraggingRef.current = true;
      pointerIdRef.current = e.pointerId;
      try {
        trackRef.current.setPointerCapture?.(e.pointerId);
      } catch {}
      try {
        navigator.vibrate?.(8);
      } catch {}

      const initialX = Math.max(0, Math.min(maxDrag, offsetX - 28));
      currentDragXRef.current = initialX;
      paintPosition(initialX, true);
    },
    [paintPosition]
  );

  const handlePointerMove = useCallback(
    (e) => {
      if (!isDraggingRef.current || completedRef.current) return;
      if (pointerIdRef.current !== null && e.pointerId !== pointerIdRef.current) return;
      e.stopPropagation();

      const { left, maxDrag } = dragMetricsRef.current;
      const newX = Math.max(0, Math.min(maxDrag, e.clientX - left - 28));
      currentDragXRef.current = newX;

      if (newX >= maxDrag * 0.58) {
        triggerComplete();
        return;
      }

      if (!rafIdRef.current) {
        rafIdRef.current = requestAnimationFrame(() => {
          rafIdRef.current = 0;
          if (isDraggingRef.current && !completedRef.current) {
            paintPosition(currentDragXRef.current, true);
          }
        });
      }
    },
    [paintPosition, triggerComplete]
  );

  const handlePointerUpOrCancel = useCallback(
    (e) => {
      if (!isDraggingRef.current) return;
      if (pointerIdRef.current !== null && e?.pointerId !== undefined && e.pointerId !== pointerIdRef.current) {
        return;
      }
      e?.stopPropagation?.();

      const { maxDrag, startX, startTime } = dragMetricsRef.current;
      const elapsed = Math.max(1, performance.now() - startTime);
      const dx = (Number.isFinite(e?.clientX) ? e.clientX - startX : currentDragXRef.current);
      const velocity = dx / elapsed; // px/ms

      // Fast intentional flick across the slider completes smoothly even if released slightly early
      if (!completedRef.current && (currentDragXRef.current >= maxDrag * 0.52 || (dx > 64 && velocity > 0.45))) {
        triggerComplete();
        return;
      }

      isDraggingRef.current = false;
      pointerIdRef.current = null;
      currentDragXRef.current = 0;
      paintPosition(0, false);
    },
    [paintPosition, triggerComplete]
  );

  const safeRenderHandleIcon = () => {
    if (icon) return icon;
    return <IconRealisticSliderArrow size={24} color="#ffffff" />;
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label={text || "Slide to confirm"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={completed ? 100 : 0}
      data-no-shell-gesture="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onTouchStart={(e) => e.stopPropagation()}
      style={{
        position: "relative",
        width: "100%",
        height: 56,
        background: completed ? "#10b981" : "#0f172a",
        borderRadius: 28,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        userSelect: "none",
        WebkitUserSelect: "none",
        touchAction: "none",
        overflow: "hidden",
        border: `2px solid ${completed ? "#10b981" : color}`,
        boxShadow: "0 4px 14px rgba(0,0,0,0.16)",
        margin: "12px 0",
        transition: completed ? "background 0.24s ease, border-color 0.24s ease" : "none",
        cursor: completed ? "default" : "grab",
        contain: "layout paint",
      }}
    >
      <div
        ref={fillRef}
        style={{
          position: "absolute",
          inset: 0,
          background: color,
          opacity: completed ? 1 : 0.45,
          borderRadius: 28,
          transformOrigin: "left center",
          transform: completed ? "scaleX(1)" : "scaleX(0.18)",
          willChange: "transform",
          pointerEvents: "none",
        }}
      />

      {!completed && (
        <div
          ref={chevronsRef}
          style={{
            position: "absolute",
            right: 20,
            display: "flex",
            alignItems: "center",
            pointerEvents: "none",
            opacity: 1,
          }}
        >
          <IconRealisticTrackChevrons count={3} color="#ffffff" />
        </div>
      )}

      <span
        ref={labelRef}
        style={{
          color: "#ffffff",
          fontWeight: 900,
          fontSize: 13,
          letterSpacing: "0.5px",
          pointerEvents: "none",
          zIndex: 1,
          opacity: 1,
          textTransform: "uppercase",
          padding: "0 48px",
          textAlign: "center",
          display: "flex",
          alignItems: "center",
          gap: 8,
          justifyContent: "center",
        }}
      >
        {completed ? "✓ CONFIRMED & VERIFIED" : text}
      </span>

      <div
        ref={knobRef}
        style={{
          position: "absolute",
          left: 4,
          top: 4,
          width: 48,
          height: 48,
          background: completed ? "#ffffff" : color,
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: completed ? "#10b981" : "#ffffff",
          boxShadow: "0 4px 12px rgba(0,0,0,0.32)",
          border: completed ? "2px solid #10b981" : "2px solid rgba(255,255,255,0.45)",
          zIndex: 2,
          transform: "translate3d(0px, 0, 0)",
          willChange: "transform",
          pointerEvents: "none",
        }}
      >
        {completed ? <IconRealisticCheck size={24} color="#10b981" /> : safeRenderHandleIcon()}
      </div>
    </div>
  );
}
