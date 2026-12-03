"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const IOSContainerContext = createContext({
  isScrolled: false,
  isLargeCollapsed: false,
  keyboardOpen: false,
  scrollToTop: () => {},
  registerSentinel: () => {},
});

export function useIOSContainer() {
  return useContext(IOSContainerContext);
}

/**
 * Native-feeling iOS 17/18 mobile viewport shell:
 * - Fixed 100dvh outer frame (overflow: hidden) so the page itself never rubber-bands.
 * - Single inner scroll view (.ios-scroll-area) with overscroll-behavior: contain.
 * - Tracks scroll collapse via IntersectionObserver on a top sentinel (zero scroll-handler layout thrash).
 * - Built-in Pull-to-Refresh + Left-Edge Swipe-Back + VisualViewport keyboard detection.
 */
export default function IOSMobileShell({
  children,
  header = null,
  tabBar = null,
  stickyFooter = null,
  overlay = null,
  onRefresh = null,
  onSwipeBack = null,
  shellId = undefined,
  dataDfx = undefined,
  className = "",
  style = {},
}) {
  const scrollRef = useRef(null);
  const sentinelRef = useRef(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isLargeCollapsed, setIsLargeCollapsed] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);

  // Pull-to-refresh state
  const [pullDist, setPullDist] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullStartYRef = useRef(null);
  const isPullingRef = useRef(false);

  // Left-edge swipe-back gesture state
  const [edgeSwipeX, setEdgeSwipeX] = useState(0);
  const edgeStartRef = useRef(null);

  // Lock root html/body scroll synchronously before paint while an iOS mobile screen is active
  useIsomorphicLayoutEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.add("ios-shell-locked");
    return () => {
      document.documentElement.classList.remove("ios-shell-locked");
    };
  }, []);

  // VisualViewport keyboard awareness: updates baseline across orientation changes & keeps sticky CTAs above keyboard
  useEffect(() => {
    if (typeof window === "undefined") return;
    let baselineHeight = Math.max(window.innerHeight || 0, window.visualViewport?.height || 0);

    const handleResize = () => {
      const vv = window.visualViewport;
      const currentH = vv ? vv.height : window.innerHeight;
      if (currentH >= baselineHeight - 40) {
        baselineHeight = Math.max(baselineHeight, window.innerHeight || currentH);
      }
      const heightDiff = Math.max(0, baselineHeight - currentH);
      const isKb = heightDiff > 150;
      setKeyboardOpen(isKb);
      setKeyboardInset(isKb && vv ? Math.max(0, Math.round(window.innerHeight - vv.height - (vv.offsetTop || 0))) : 0);
    };

    const onOrientation = () => {
      baselineHeight = window.innerHeight || 0;
      setKeyboardOpen(false);
      setKeyboardInset(0);
    };

    const vv = window.visualViewport;
    vv?.addEventListener("resize", handleResize, { passive: true });
    vv?.addEventListener("scroll", handleResize, { passive: true });
    window.addEventListener("orientationchange", onOrientation);
    return () => {
      vv?.removeEventListener("resize", handleResize);
      vv?.removeEventListener("scroll", handleResize);
      window.removeEventListener("orientationchange", onOrientation);
    };
  }, []);

  // Observe sentinel at top of scroll view for hairline separator & large-title collapse (no layout read inside scroll!)
  useEffect(() => {
    const rootEl = scrollRef.current;
    const sentinel = sentinelRef.current;
    if (!rootEl || !sentinel || typeof IntersectionObserver === "undefined") return;

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const scrolledPast = !entry.isIntersecting;
        setIsScrolled(scrolledPast);
        setIsLargeCollapsed(scrolledPast);
      },
      { root: rootEl, threshold: 0.05 }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, []);

  // Passive scroll listener updates state ONLY when crossing threshold booleans (zero per-pixel re-renders)
  const scrolledRef = useRef(false);
  const collapsedRef = useRef(false);
  useEffect(() => {
    const rootEl = scrollRef.current;
    if (!rootEl) return;
    const onScroll = () => {
      const y = rootEl.scrollTop;
      const nextScrolled = y > 6;
      const nextCollapsed = y > 32;
      if (nextScrolled !== scrolledRef.current) {
        scrolledRef.current = nextScrolled;
        setIsScrolled(nextScrolled);
      }
      if (nextCollapsed !== collapsedRef.current) {
        collapsedRef.current = nextCollapsed;
        setIsLargeCollapsed(nextCollapsed);
      }
    };
    rootEl.addEventListener("scroll", onScroll, { passive: true });
    return () => rootEl.removeEventListener("scroll", onScroll);
  }, []);

  // Desktop keyboard & focus support (Arrow keys, Page Up/Down, Space, Home/End)
  useEffect(() => {
    try {
      scrollRef.current?.focus({ preventScroll: true });
    } catch {}
  }, [tabBar]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable) {
        return;
      }
      const el = scrollRef.current;
      if (!el) return;
      const pageScroll = window.innerHeight * 0.8;
      if (e.key === "ArrowDown") {
        el.scrollBy({ top: 80, behavior: "smooth" });
      } else if (e.key === "ArrowUp") {
        el.scrollBy({ top: -80, behavior: "smooth" });
      } else if (e.key === "PageDown" || (e.key === " " && !e.shiftKey)) {
        el.scrollBy({ top: pageScroll, behavior: "smooth" });
      } else if (e.key === "PageUp" || (e.key === " " && e.shiftKey)) {
        el.scrollBy({ top: -pageScroll, behavior: "smooth" });
      } else if (e.key === "Home") {
        el.scrollTo({ top: 0, behavior: "smooth" });
      } else if (e.key === "End") {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const scrollToTop = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const handleTouchStart = useCallback(
    (e) => {
      // Never hijack touches inside sliders, form controls, or explicit opt-out controls
      if (e.target?.closest?.('[data-no-shell-gesture="true"], [role="slider"], input, textarea, select')) {
        edgeStartRef.current = null;
        pullStartYRef.current = null;
        isPullingRef.current = false;
        return;
      }

      const touch = e.touches?.[0];
      if (!touch) return;

      // Edge swipe-back detection (strictly within 20px from left edge)
      if (onSwipeBack && touch.clientX <= 20) {
        edgeStartRef.current = {
          x: touch.clientX,
          y: touch.clientY,
          t: performance.now(),
        };
      } else {
        edgeStartRef.current = null;
      }

      // Pull-to-refresh detection only when scroll area is at top
      if (onRefresh && !refreshing && scrollRef.current && scrollRef.current.scrollTop <= 1) {
        pullStartYRef.current = touch.clientY;
        isPullingRef.current = true;
      } else {
        pullStartYRef.current = null;
        isPullingRef.current = false;
      }
    },
    [onRefresh, onSwipeBack, refreshing]
  );

  const handleTouchMove = useCallback((e) => {
    if (!edgeStartRef.current && !isPullingRef.current) return;
    const touch = e.touches?.[0];
    if (!touch) return;

    if (edgeStartRef.current) {
      const dx = touch.clientX - edgeStartRef.current.x;
      const dy = Math.abs(touch.clientY - edgeStartRef.current.y);
      if (dx > 12 && dx > dy * 1.4) {
        const nextX = Math.min(180, Math.round(dx * 0.75));
        setEdgeSwipeX((prev) => (Math.abs(prev - nextX) >= 2 ? nextX : prev));
        return;
      }
      if (dy > 14 && dy > dx) {
        edgeStartRef.current = null;
      }
    }

    if (isPullingRef.current && pullStartYRef.current !== null && scrollRef.current) {
      if (scrollRef.current.scrollTop > 1) {
        isPullingRef.current = false;
        setPullDist((prev) => (prev !== 0 ? 0 : prev));
        return;
      }
      const dy = touch.clientY - pullStartYRef.current;
      if (dy > 14) {
        const damped = Math.min(82, Math.round(Math.pow(dy - 10, 0.78) * 2.2));
        setPullDist((prev) => (Math.abs(prev - damped) >= 2 ? damped : prev));
      } else if (dy < -4) {
        // User is scrolling down normally — disengage pull tracking immediately so scroll has zero React work
        isPullingRef.current = false;
        pullStartYRef.current = null;
        setPullDist((prev) => (prev !== 0 ? 0 : prev));
      }
    }
  }, []);

  const handleTouchEnd = useCallback(async () => {
    if (edgeStartRef.current) {
      const elapsed = Math.max(1, performance.now() - edgeStartRef.current.t);
      const velocity = edgeSwipeX / elapsed;
      if ((edgeSwipeX > 68 || velocity > 0.35) && onSwipeBack) {
        try {
          navigator.vibrate?.(10);
        } catch {}
        setEdgeSwipeX(0);
        edgeStartRef.current = null;
        onSwipeBack();
        return;
      }
      setEdgeSwipeX(0);
      edgeStartRef.current = null;
    }

    if (isPullingRef.current) {
      isPullingRef.current = false;
      pullStartYRef.current = null;
      if (pullDist >= 54 && onRefresh) {
        try {
          navigator.vibrate?.(10);
        } catch {}
        setRefreshing(true);
        setPullDist(48);
        try {
          await Promise.resolve(onRefresh());
        } finally {
          setTimeout(() => {
            setRefreshing(false);
            setPullDist(0);
          }, 320);
        }
      } else {
        setPullDist(0);
      }
    }
  }, [edgeSwipeX, onRefresh, onSwipeBack, pullDist]);

  return (
    <IOSContainerContext.Provider
      value={{
        isScrolled,
        isLargeCollapsed,
        keyboardOpen,
        scrollToTop,
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100dvh",
          maxHeight: "100dvh",
          overflowY: "auto",
          overflowX: "hidden",
          background: "var(--ios-bg)",
          display: "flex",
          justifyContent: "center",
          position: "relative",
        }}
        onWheel={(e) => {
          if (scrollRef.current && e.target && !scrollRef.current.contains(e.target)) {
            scrollRef.current.scrollTop += e.deltaY;
          }
        }}
        onClick={() => {
          const tag = document.activeElement?.tagName;
          if (scrollRef.current && !["INPUT", "TEXTAREA", "SELECT"].includes(tag) && !document.activeElement?.isContentEditable) {
            try {
              scrollRef.current.focus({ preventScroll: true });
            } catch {}
          }
        }}
      >
        <div
          id={shellId}
          data-dfx={dataDfx}
          className={`ios-phone-frame ${className}`}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{
            transform:
              edgeSwipeX > 0
                ? `translate3d(${edgeSwipeX}px, 0, 0)`
                : "translate3d(0, 0, 0)",
            transition:
              edgeSwipeX > 0
                ? "none"
                : "transform 320ms var(--ios-spring)",
            ...style,
          }}
        >
          {/* Edge swipe-back visual indicator */}
          {edgeSwipeX > 6 && (
            <div
              aria-hidden="true"
              style={{
                position: "fixed",
                left: 6,
                top: "50%",
                transform: `translate3d(0, -50%, 0) scale(${Math.min(1, edgeSwipeX / 70)})`,
                width: 34,
                height: 34,
                borderRadius: "50%",
                background: "var(--ios-chrome-bg)",
                backdropFilter: "blur(12px)",
                border: "0.5px solid var(--ios-sep)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 99,
                boxShadow: "0 4px 16px rgba(0,0,0,0.18)",
                pointerEvents: "none",
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ios-blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </div>
          )}

          {/* Fixed Translucent Top Chrome Slot */}
          {header}

          {/* Inner Momentum Scroll Area */}
          <div
            ref={scrollRef}
            className="ios-scroll-area"
            tabIndex={0}
            style={{ outline: "none", minHeight: 0 }}
          >
            {/* Pull-to-Refresh Spinner */}
            {(pullDist > 0 || refreshing) && (
              <div
                aria-hidden="true"
                style={{
                  height: pullDist,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                  transition: isPullingRef.current
                    ? "none"
                    : "height 280ms var(--ios-spring)",
                }}
              >
                <div
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    border: "2.5px solid var(--ios-fill)",
                    borderTopColor: "var(--ios-blue)",
                    animation: refreshing ? "iosSpin 750ms linear infinite" : "none",
                    transform: refreshing
                      ? "none"
                      : `rotate(${pullDist * 4}deg)`,
                  }}
                />
              </div>
            )}

            {/* Zero-cost scroll collapse sentinel */}
            <div
              ref={sentinelRef}
              aria-hidden="true"
              style={{ position: "relative", height: 1, width: "100%", pointerEvents: "none" }}
            />

            {children}
          </div>

          {/* Sticky CTA Footer (when outside scroll) */}
          {stickyFooter && (
            <div style={keyboardInset > 0 ? { paddingBottom: Math.min(340, keyboardInset) } : undefined}>
              {stickyFooter}
            </div>
          )}

          {/* Native Blurred Bottom TabBar (hidden automatically during mobile virtual keyboard) */}
          {!keyboardOpen && tabBar}

          {/* Global Modals, Bottom Sheets & Toasts */}
          {overlay}
        </div>
      </div>
    </IOSContainerContext.Provider>
  );
}

