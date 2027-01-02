'use client'

import { useState, useRef, useEffect, useCallback, type ReactNode } from 'react'
import { Bot, MessageCircle, RotateCcw, Send, Sparkles, X, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { motion, AnimatePresence } from 'framer-motion'
import { useAppStore } from '@/store/use-app-store'
import { cn } from '@/lib/utils'

interface ChatMessage {
  id: string
  role: 'user' | 'ai'
  content: string
}

const DEFAULT_SUGGESTIONS = [
  'Apartamente 3 camere sub 300.000 €',
  'Prețuri medii pe zone în București',
  'Calcul rată credit la 200.000 €',
  'Ce acte sunt necesare la cumpărare?',
]

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'ai',
  content:
    'Salut! Sunt consultantul virtual HQS Imobiliare. Întreabă-mă despre oferte disponibile pe buget și zonă, prețuri medii pe m², simulare de rată ipotecară sau pașii și documentele unei tranzacții.',
}

interface AIChatWidgetProps {
  open: boolean
  hideLauncher?: boolean
  elevatedOnMobile?: boolean
  contextSuggestions?: string[]
  onOpenChange: (open: boolean) => void
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-1.5 px-4 py-3" aria-label="Asistentul scrie un răspuns">
      <span className="h-2 w-2 rounded-full bg-muted-foreground/60 animate-bounce [animation-delay:0ms]" />
      <span className="h-2 w-2 rounded-full bg-muted-foreground/60 animate-bounce [animation-delay:150ms]" />
      <span className="h-2 w-2 rounded-full bg-muted-foreground/60 animate-bounce [animation-delay:300ms]" />
    </div>
  )
}

function renderMessageWithLinks(content: string): ReactNode[] {
  const pathRegex = /(\/(?:proprietati\/[a-z0-9-]+|proprietati|evaluare|analiza-piata|zone|servicii|termeni|confidentialitate))\b/gi
  const lines = content.split('\n')

  return lines.map((line, lineIdx) => {
    const parts: ReactNode[] = []
    let lastIndex = 0
    let match: RegExpExecArray | null

    pathRegex.lastIndex = 0
    while ((match = pathRegex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        parts.push(line.slice(lastIndex, match.index))
      }
      const href = match[1]!
      parts.push(
        <a
          key={`${lineIdx}-${match.index}`}
          href={href}
          className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
        >
          {href === '/proprietati'
            ? 'catalog proprietăți'
            : href.startsWith('/proprietati/')
              ? 'vezi oferta →'
              : href}
        </a>,
      )
      lastIndex = match.index + href.length
    }
    if (lastIndex < line.length) {
      parts.push(line.slice(lastIndex))
    }

    return (
      <span key={lineIdx} className={lineIdx > 0 ? 'mt-1.5 block' : 'block'}>
        {parts}
      </span>
    )
  })
}

export function AIChatWidget({
  open,
  onOpenChange,
  hideLauncher = false,
  elevatedOnMobile = false,
  contextSuggestions,
}: AIChatWidgetProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE])
  const [suggestions, setSuggestions] = useState<string[]>(
    contextSuggestions && contextSuggestions.length > 0 ? contextSuggestions : DEFAULT_SUGGESTIONS,
  )
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const pendingChatPrompt = useAppStore((state) => state.pendingChatPrompt)
  const clearPendingChatPrompt = useAppStore((state) => state.clearPendingChatPrompt)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages, loading, scrollToBottom])

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 250)
    }
  }, [open])

  const sendPrompt = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim()
      if (!trimmed || loading) return

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: trimmed,
      }

      const historyPayload = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-8)
        .map((m) => ({
          role: m.role === 'ai' ? ('assistant' as const) : ('user' as const),
          content: m.content,
        }))

      setMessages((prev) => [...prev, userMsg])
      setInput('')
      setLoading(true)

      try {
        const res = await fetch('/api/ai-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: trimmed, history: historyPayload }),
        })

        const data = (await res.json()) as {
          reply?: string
          error?: string
          suggestions?: string[]
        }

        const aiMsg: ChatMessage = {
          id: `ai-${Date.now()}`,
          role: 'ai',
          content: res.ok
            ? data.reply || 'Nu am putut genera un răspuns.'
            : data.error || 'Solicitarea nu a putut fi procesată momentan.',
        }

        setMessages((prev) => [...prev, aiMsg])
        if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          setSuggestions(data.suggestions.slice(0, 3))
        }
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `error-${Date.now()}`,
            role: 'ai',
            content: 'A apărut o eroare de conexiune. Te rog să încerci din nou.',
          },
        ])
      } finally {
        setLoading(false)
      }
    },
    [loading, messages],
  )

  const resetChat = useCallback(() => {
    setMessages([WELCOME_MESSAGE])
    setSuggestions(contextSuggestions && contextSuggestions.length > 0 ? contextSuggestions : DEFAULT_SUGGESTIONS)
    setInput('')
  }, [contextSuggestions])

  useEffect(() => {
    if (!open || !pendingChatPrompt || loading) return
    const promptToRun = pendingChatPrompt
    const timer = window.setTimeout(() => {
      clearPendingChatPrompt()
      void sendPrompt(promptToRun)
    }, 60)
    return () => window.clearTimeout(timer)
  }, [clearPendingChatPrompt, loading, open, pendingChatPrompt, sendPrompt])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        void sendPrompt(input)
      }
    },
    [input, sendPrompt],
  )

  return (
    <div
      className={cn(
        'fixed z-35 flex flex-col items-end gap-3',
        elevatedOnMobile ? 'bottom-22 right-4 sm:bottom-24 sm:right-6 lg:bottom-6 lg:right-6' : 'bottom-6 right-6',
      )}
      style={{ zIndex: 35 }}
    >
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Consultant virtual HQS Imobiliare"
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="w-[calc(100vw-2rem)] sm:w-[400px] rounded-2xl border border-border/60 bg-background shadow-2xl flex flex-col overflow-hidden"
            style={{ maxHeight: 'min(580px, calc(100vh - 6rem))' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/50 bg-primary/5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Bot className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold leading-tight">Consultant HQS Imobiliare</h3>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    Conectat la datele pieței din București
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {messages.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={resetChat}
                    aria-label="Resetează conversația"
                    title="Conversație nouă"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => onOpenChange(false)}
                  aria-label="Închide chat"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Messages */}
            <div
              className="flex-1 overflow-y-auto p-4 space-y-3"
              style={{ maxHeight: '380px' }}
              aria-live="polite"
            >
              {messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-primary text-primary-foreground rounded-br-md'
                        : 'bg-muted text-foreground rounded-bl-md'
                    }`}
                  >
                    {msg.role === 'ai' ? renderMessageWithLinks(msg.content) : msg.content}
                  </div>
                </motion.div>
              ))}
              {loading && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex justify-start"
                >
                  <div className="bg-muted rounded-2xl rounded-bl-md">
                    <TypingIndicator />
                  </div>
                </motion.div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick suggestion chips */}
            {!loading && suggestions.length > 0 && (
              <div className="px-3 pb-2 pt-1 flex flex-wrap gap-1.5 border-t border-border/30 bg-muted/20">
                <span className="sr-only">Întrebări sugerate</span>
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void sendPrompt(suggestion)}
                    className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-background px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
                  >
                    <Sparkles className="h-3 w-3 text-primary shrink-0" aria-hidden="true" />
                    <span className="truncate max-w-[210px]">{suggestion}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Input */}
            <div className="border-t border-border/50 p-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void sendPrompt(input)
                }}
                className="flex items-center gap-2"
              >
                <Input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Întreabă despre prețuri, zone, credit..."
                  disabled={loading}
                  className="flex-1 h-10 rounded-full px-4 text-sm"
                  aria-label="Mesaj chat"
                />
                <Button
                  type="submit"
                  size="icon"
                  disabled={loading || !input.trim()}
                  className="h-10 w-10 rounded-full shrink-0"
                  aria-label="Trimite mesaj"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                </Button>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating button */}
      <AnimatePresence>
        {!open && !hideLauncher && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.2 }}
          >
            <Button
              type="button"
              size="icon"
              className="h-14 w-14 rounded-full shadow-lg transition-shadow hover:shadow-xl focus-visible:ring-2 focus-visible:ring-emerald-500"
              onClick={() => onOpenChange(true)}
              aria-label="Deschide chat asistent"
            >
              <MessageCircle className="h-6 w-6" aria-hidden="true" />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
