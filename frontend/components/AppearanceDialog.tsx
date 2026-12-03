'use client'

import { useEffect, useRef, useState } from 'react'
import { SKINS, SKIN_DETAILS, applySkin, getCurrentSkin, type Skin } from '@/lib/skins'

type AppearanceDialogProps = {
  isOpen: boolean
  onClose: () => void
}

// Each skin's name is shown in that skin's heading font as a small preview.
const PREVIEW_FONT: Record<Skin, string> = {
  classic: 'var(--font-inter)',
  ribbon: 'var(--font-bricolage)',
  sorbet: 'var(--font-fredoka)',
  fireside: 'var(--font-young-serif)',
}

/**
 * Lets the user pick a skin. The choice applies immediately and is remembered
 * in this browser (localStorage), like the light/dark toggle.
 */
export function AppearanceDialog({ isOpen, onClose }: AppearanceDialogProps) {
  const [selected, setSelected] = useState<Skin>('classic')
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (isOpen) {
      setSelected(getCurrentSkin())
      closeButtonRef.current?.focus()
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  function choose(skin: Skin) {
    setSelected(skin)
    applySkin(skin)
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black bg-opacity-50 transition-opacity" onClick={onClose} />

      {/* Modal */}
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="appearance-title"
          className="relative bg-card rounded-lg shadow-xl max-w-lg w-full border border-border"
        >
          {/* Header */}
          <div className="border-b border-border px-6 py-4 flex justify-between items-center">
            <h2 id="appearance-title" className="text-2xl font-semibold text-foreground">
              Appearance
            </h2>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="text-muted-foreground hover:text-foreground"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Skins */}
          <div role="radiogroup" aria-label="Skin" className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-6">
            {SKINS.map((skin) => {
              const details = SKIN_DETAILS[skin]
              const isSelected = skin === selected
              return (
                <button
                  key={skin}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => choose(skin)}
                  className={`text-left rounded-lg border-2 p-4 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isSelected ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent'
                  }`}
                >
                  <span className="flex gap-1.5 mb-3" aria-hidden="true">
                    {details.swatches.map((color) => (
                      <span
                        key={color}
                        className="h-5 w-5 rounded-full border border-black/10"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>
                  <span
                    className="block text-lg font-semibold text-foreground"
                    // Young Serif has a single weight; keep it from being faux-bolded
                    style={{ fontFamily: PREVIEW_FONT[skin], fontWeight: skin === 'fireside' ? 400 : undefined }}
                  >
                    {details.name}
                  </span>
                  <span className="block text-sm text-muted-foreground mt-0.5">{details.description}</span>
                </button>
              )
            })}
          </div>

          {/* Footer */}
          <div className="border-t border-border px-6 py-4">
            <button
              onClick={onClose}
              className="w-full px-6 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
