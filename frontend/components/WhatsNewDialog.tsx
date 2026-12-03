'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { WHATS_NEW, markWhatsNewSeen, type WhatsNewEntry } from '@/lib/whats-new'

type WhatsNewDialogProps = {
  isOpen: boolean
  onClose: () => void
}

/**
 * "What's new" dialog with an optional walkthrough ("Show me") that spotlights
 * each feature on screen. Closing it any way marks the latest entry as seen.
 */
export function WhatsNewDialog({ isOpen, onClose }: WhatsNewDialogProps) {
  const [touring, setTouring] = useState(false)
  const showMeRef = useRef<HTMLButtonElement>(null)
  const hasTour = WHATS_NEW.some((entry) => entry.tourTarget)

  const finish = useCallback(() => {
    markWhatsNewSeen()
    setTouring(false)
    onClose()
  }, [onClose])

  useEffect(() => {
    if (isOpen && !touring) showMeRef.current?.focus()
  }, [isOpen, touring])

  useEffect(() => {
    if (!isOpen || touring) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, touring, finish])

  if (!isOpen) return null
  if (touring) return <FeatureTour onDone={finish} />

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black bg-opacity-50 transition-opacity" onClick={finish} />

      {/* Modal */}
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="whats-new-title"
          className="relative bg-card rounded-lg shadow-xl max-w-lg w-full border border-border animate-rise"
        >
          {/* Header */}
          <div className="border-b border-border px-6 py-4 flex justify-between items-center">
            <h2 id="whats-new-title" className="text-2xl font-semibold text-foreground flex items-center gap-2">
              <Sparkles className="h-6 w-6 text-primary" />
              What&apos;s new
            </h2>
            <button
              type="button"
              onClick={finish}
              aria-label="Close"
              className="text-muted-foreground hover:text-foreground"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Entries, newest first */}
          <ul className="px-6 py-5 space-y-4">
            {WHATS_NEW.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3">
                <span className="text-primary mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-foreground">{entry.title}</p>
                  <p className="text-sm text-muted-foreground">{entry.description}</p>
                </div>
              </li>
            ))}
          </ul>

          {/* Footer */}
          <div className="border-t border-border px-6 py-4 flex gap-3">
            <button
              onClick={finish}
              className="flex-1 px-6 py-2 bg-secondary text-secondary-foreground rounded-lg font-medium hover:opacity-90"
            >
              Got it
            </button>
            {hasTour && (
              <button
                ref={showMeRef}
                onClick={() => setTouring(true)}
                className="flex-1 px-6 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90"
              >
                Show me
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** The first visible element marked data-tour="<name>" (the nav renders some items twice: desktop and phone). */
function findVisibleTarget(name: string): HTMLElement | null {
  const elements = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`))
  return (
    elements.find((el) => {
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }) ?? null
  )
}

const SPOTLIGHT_PADDING = 6
const CARD_GAP = 12
const EDGE_MARGIN = 16

/** Dims the page and spotlights each feature in turn, with a caption card next to it. */
function FeatureTour({ onDone }: { onDone: () => void }) {
  // Only steps whose target is actually on screen right now
  const [steps] = useState<WhatsNewEntry[]>(() =>
    WHATS_NEW.filter((entry) => entry.tourTarget && findVisibleTarget(entry.tourTarget))
  )
  const [index, setIndex] = useState(0)
  const [target, setTarget] = useState<DOMRect | null>(null)
  const [cardHeight, setCardHeight] = useState(160)
  const cardRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const step = steps[index]
  const isLast = index === steps.length - 1

  // Nothing to show (e.g. targets missing on this page): just finish
  useEffect(() => {
    if (steps.length === 0) onDone()
  }, [steps.length, onDone])

  // Track the target's position, including on resize and scroll
  useLayoutEffect(() => {
    if (!step?.tourTarget) return
    const measure = () => {
      const el = findVisibleTarget(step.tourTarget!)
      setTarget(el ? el.getBoundingClientRect() : null)
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [step])

  useLayoutEffect(() => {
    if (cardRef.current) setCardHeight(cardRef.current.offsetHeight)
    nextRef.current?.focus()
  }, [index, target])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone()
      if (e.key === 'ArrowRight' && !isLast) setIndex((i) => i + 1)
      if (e.key === 'ArrowLeft' && index > 0) setIndex((i) => i - 1)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [index, isLast, onDone])

  if (!step || !target) return null

  // Caption card: below the target if it fits, otherwise above; kept inside the screen sideways
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const cardWidth = Math.min(300, viewportWidth - EDGE_MARGIN * 2)
  const fitsBelow = target.bottom + SPOTLIGHT_PADDING + CARD_GAP + cardHeight <= viewportHeight - EDGE_MARGIN
  const cardTop = fitsBelow
    ? target.bottom + SPOTLIGHT_PADDING + CARD_GAP
    : target.top - SPOTLIGHT_PADDING - CARD_GAP - cardHeight
  const cardLeft = Math.min(
    Math.max(target.left + target.width / 2 - cardWidth / 2, EDGE_MARGIN),
    viewportWidth - cardWidth - EDGE_MARGIN
  )

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-labelledby="tour-step-title">
      {/* Clicks outside the card do nothing, so the walkthrough isn't dismissed by accident */}
      <div className="absolute inset-0" />

      {/* Spotlight: a clear box over the target whose huge shadow dims everything else */}
      <div
        aria-hidden="true"
        className="tour-spotlight pointer-events-none absolute rounded-lg ring-2 ring-primary transition-all duration-300 ease-skin"
        style={{
          top: target.top - SPOTLIGHT_PADDING,
          left: target.left - SPOTLIGHT_PADDING,
          width: target.width + SPOTLIGHT_PADDING * 2,
          height: target.height + SPOTLIGHT_PADDING * 2,
        }}
      />

      {/* Caption card */}
      <div
        key={index}
        ref={cardRef}
        className="absolute bg-card text-card-foreground border border-border rounded-lg shadow-xl p-4 animate-rise"
        style={{ top: cardTop, left: cardLeft, width: cardWidth }}
      >
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">
          {index + 1} of {steps.length}
        </p>
        <h3 id="tour-step-title" className="mt-1 font-semibold text-foreground">
          {step.title}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{step.tourCaption ?? step.description}</p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <button type="button" onClick={onDone} className="text-sm text-muted-foreground hover:text-foreground">
            Skip
          </button>
          <div className="flex gap-2">
            {index > 0 && (
              <button
                type="button"
                onClick={() => setIndex((i) => i - 1)}
                className="px-3 py-1.5 bg-secondary text-secondary-foreground rounded-lg text-sm font-medium hover:opacity-90"
              >
                Back
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              onClick={() => (isLast ? onDone() : setIndex((i) => i + 1))}
              className="px-3 py-1.5 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:opacity-90"
            >
              {isLast ? 'Done' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
