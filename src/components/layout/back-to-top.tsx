'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function BackToTop() {
  const [visible, setVisible] = useState(false)
  const rafRef = useRef<number>(0)

  const handleScroll = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => {
      setVisible(window.scrollY > 400)
    })
  }, [])

  useEffect(() => {
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', handleScroll)
      cancelAnimationFrame(rafRef.current)
    }
  }, [handleScroll])

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  return (
    <>
      {visible && (
        <div
          className="animate-scale-in fixed bottom-6 right-6 z-30"
          aria-label="Inapoi sus"
          role="region"
        >
          <Button
            variant="outline"
            size="icon"
            onClick={scrollToTop}
            className="h-11 w-11 rounded-md border bg-card text-foreground shadow-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Scroll inapoi sus"
          >
            <ArrowUp className="h-5 w-5" />
          </Button>
        </div>
      )}
    </>
  )
}