'use client'

import { Children, useEffect, useRef, useState, type ReactNode } from 'react'

/** Swipeable playoff rounds followed by the payout list. */
export default function RoundCarousel({ children, labels, defaultIndex = 0 }: { children: ReactNode; labels: string[]; defaultIndex?: number }) {
  const panels = Children.toArray(children)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(defaultIndex)
  const total = panels.length

  // Position the carousel on its current playoff week when it first mounts.
  // Leave subsequent manual swipes and arrow navigation alone.
  useEffect(() => {
    const viewport = scrollRef.current
    if (!viewport) return
    const index = Math.max(0, Math.min(total - 1, defaultIndex))
    viewport.scrollLeft = viewport.clientWidth * index
    setActive(index)
  }, [defaultIndex, total])

  function goTo(index: number) {
    const next = Math.max(0, Math.min(total - 1, index))
    const viewport = scrollRef.current
    if (!viewport) return
    setActive(next)
    viewport.scrollTo({
      left: viewport.clientWidth * next,
      behavior: 'smooth',
    })
  }

  function syncActive() {
    const viewport = scrollRef.current
    if (!viewport || !viewport.clientWidth) return
    const index = Math.round(viewport.scrollLeft / viewport.clientWidth)
    setActive(Math.max(0, Math.min(total - 1, index)))
  }

  return (
    <div style={{ minWidth: 0, width: '100%' }}>
      <div
        role="group"
        aria-label="Navigate playoff rounds"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          margin: '0 0 13px',
        }}
      >
        <button
          type="button"
          aria-label="Previous playoff round"
          disabled={active === 0}
          onClick={() => goTo(active - 1)}
          style={{
            border: '1px solid #bbb',
            borderRadius: 10,
            background: 'transparent',
            color: 'inherit',
            fontSize: '1.3rem',
            fontWeight: 800,
            minWidth: 42,
            minHeight: 40,
            cursor: active === 0 ? 'default' : 'pointer',
            opacity: active === 0 ? 0.3 : 1,
          }}
        >
          ‹
        </button>
        <div aria-live="polite" style={{ textAlign: 'center', fontWeight: 800 }}>
          {labels[active] || `Round ${active + 1}`}
          <div style={{ fontSize: '0.72rem', fontWeight: 500, opacity: 0.7 }}>
            {active < total - 1
              ? `Round ${active + 1} of ${total - 1} · Swipe or use arrows`
              : 'Final payouts · Swipe or use arrows'}
          </div>
        </div>
        <button
          type="button"
          aria-label="Next playoff round"
          disabled={active === total - 1}
          onClick={() => goTo(active + 1)}
          style={{
            border: '1px solid #bbb',
            borderRadius: 10,
            background: 'transparent',
            color: 'inherit',
            fontSize: '1.3rem',
            fontWeight: 800,
            minWidth: 42,
            minHeight: 40,
            cursor: active === total - 1 ? 'default' : 'pointer',
            opacity: active === total - 1 ? 0.3 : 1,
          }}
        >
          ›
        </button>
      </div>

      <div
        ref={scrollRef}
        onScroll={syncActive}
        style={{
          display: 'flex',
          width: '100%',
          overflowX: 'auto',
          overflowY: 'hidden',
          scrollSnapType: 'x mandatory',
          scrollbarWidth: 'none',
          WebkitOverflowScrolling: 'touch',
          overscrollBehaviorX: 'contain',
        }}
      >
        {panels.map((panel, index) => (
          <div
            key={index}
            style={{
              flex: '0 0 100%',
              width: '100%',
              minWidth: 0,
              scrollSnapAlign: 'start',
              scrollSnapStop: 'always',
              boxSizing: 'border-box',
            }}
          >
            {panel}
          </div>
        ))}
      </div>
    </div>
  )
}
