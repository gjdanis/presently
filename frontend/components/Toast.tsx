'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react'
import { X } from 'lucide-react'

type ToastOptions = {
  action?: { label: string; onClick: () => void }
  tone?: 'default' | 'error'
  duration?: number
}

type ToastState = ToastOptions & { id: number; message: string }

type ShowToast = (message: string, options?: ToastOptions) => void

const ToastContext = createContext<ShowToast>(() => {})

/**
 * One toast at a time, shown at the bottom of the screen (above the mobile tab bar).
 * A new toast replaces the current one.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()

  const show = useCallback<ShowToast>((message, options = {}) => {
    clearTimeout(timer.current)
    const id = Date.now()
    setToast({ id, message, ...options })
    const duration = options.duration ?? (options.action ? 6000 : 2500)
    timer.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current))
    }, duration)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 md:bottom-6"
      >
        {toast && (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex max-w-full animate-toast-in items-center gap-3 rounded-lg py-2 pl-4 pr-2 text-sm font-medium shadow-card-hover ${
              toast.tone === 'error'
                ? 'bg-destructive text-destructive-foreground'
                : 'bg-foreground text-background'
            }`}
          >
            <span className="min-w-0">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick()
                  setToast(null)
                }}
                className="shrink-0 rounded-full bg-background/15 px-3 py-1 font-semibold hover:bg-background/25"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 rounded-full p-1 opacity-70 hover:opacity-100"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ShowToast {
  return useContext(ToastContext)
}
