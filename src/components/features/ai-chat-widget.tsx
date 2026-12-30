'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { Bot, MessageCircle, Send, X, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface ChatSource {
  slug: string
  title: string
  zone: string
  price: number
  currency: string
}

interface ChatMessage {
  id: string
  role: 'user' | 'ai'
  content: string
  sources?: ChatSource[]
  generatedBy?: 'ai' | 'catalogue'
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'ai',
  content:
    'Salut! Răspund doar din anunțurile publicate în catalog — cu surse citate, fără prețuri inventate. Întreabă-mă, de exemplu: „apartament cu 2 camere în Militari sub 120.000 euro”.',
}

interface AIChatWidgetProps {
  open: boolean
  hideLauncher?: boolean
  onOpenChange: (open: boolean) => void
}

function LoadingIndicator() {
  return (
    <div className="flex items-center gap-1.5 px-4 py-3">
      <span className="h-2 w-2 rounded-full bg-muted-foreground/60 animate-bounce [animation-delay:0ms]" />
      <span className="h-2 w-2 rounded-full bg-muted-foreground/60 animate-bounce [animation-delay:150ms]" />
      <span className="h-2 w-2 rounded-full bg-muted-foreground/60 animate-bounce [animation-delay:300ms]" />
    </div>
  )
}

export function AIChatWidget({ open, onOpenChange, hideLauncher = false }: AIChatWidgetProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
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
      setTimeout(() => inputRef.current?.focus(), 300)
    }
  }, [open])

  const sendMessage = useCallback(async () => {
    const trimmed = input.trim()
    if (!trimmed || loading) return

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    }

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setLoading(true)

    try {
      const res = await fetch('/api/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: messages
            .filter((msg) => msg.id !== 'welcome')
            .slice(-12)
            .map((msg) => ({
              role: msg.role === 'user' ? 'user' : 'assistant',
              content: msg.content.slice(0, 1_000),
            })),
        }),
      })

      const data = await res.json()

      const aiMsg: ChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'ai',
        content: data.reply || data.error || 'Nu am putut genera un răspuns.',
        sources: Array.isArray(data.sources) ? data.sources : undefined,
        generatedBy: data.generatedBy,
      }

      setMessages((prev) => [...prev, aiMsg])
    } catch {
      const errorMsg: ChatMessage = {
        id: `error-${Date.now()}`,
        role: 'ai',
        content: 'A apărut o eroare de conexiune. Te rog să încerci din nou.',
      }
      setMessages((prev) => [...prev, errorMsg])
    } finally {
      setLoading(false)
    }
  }, [input, loading, messages])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        sendMessage()
      }
    },
    [sendMessage]
  )

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-35 flex flex-col items-end gap-3 lg:bottom-6 lg:right-6" style={{ zIndex: 35 }}>
        {open && (
          <div
            className="animate-rise-in w-[calc(100vw-2rem)] sm:w-[380px] rounded-xl border border-border/50 bg-background shadow-2xl flex flex-col overflow-hidden"
            style={{ maxHeight: 'min(520px, calc(100vh - 6rem))' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/50 bg-primary/5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Bot className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold leading-tight">Asistent HQS Imobiliare</h3>
                  <p className="text-[11px] text-muted-foreground">Răspunde doar din anunțurile publicate</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => onOpenChange(false)}
                aria-label="Închide chat"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3" style={{ maxHeight: '400px' }}>
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`animate-rise-in flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-primary text-primary-foreground rounded-br-md'
                        : 'bg-muted text-muted-foreground rounded-bl-md'
                    }`}
                  >
                    <span className="whitespace-pre-line">{msg.content}</span>
                    {msg.sources && msg.sources.length > 0 && (
                      <span className="mt-2 block space-y-1 border-t border-border/40 pt-2">
                        {msg.sources.map((source) => (
                          <a
                            key={source.slug}
                            href={`/proprietati/${encodeURIComponent(source.slug)}`}
                            className="block text-xs font-medium text-primary underline-offset-2 hover:underline"
                          >
                            {source.title} · {source.zone} · {source.price.toLocaleString('ro-RO')} {source.currency}
                          </a>
                        ))}
                        <span className="block text-[10px] text-muted-foreground">
                          {msg.generatedBy === 'ai'
                            ? 'Răspuns generat cu AI, verificat față de catalog.'
                            : 'Răspuns construit direct din catalog, fără AI.'}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              ))}
              {loading && (
                <div
                  className="animate-rise-in flex justify-start"
                >
                  <div className="bg-muted rounded-2xl rounded-bl-md">
                    <LoadingIndicator />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="border-t border-border/50 p-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  sendMessage()
                }}
                className="flex items-center gap-2"
              >
                <Input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Scrie un mesaj..."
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
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
              </form>
            </div>
          </div>
        )}

      {/* Floating button */}
        {!open && !hideLauncher && (
          <div
            className="animate-scale-in"
          >
            <Button
              size="icon"
              className="h-14 w-14 rounded-full shadow-lg transition-shadow hover:shadow-xl focus-visible:ring-2 focus-visible:ring-emerald-500"
              onClick={() => onOpenChange(true)}
              aria-label="Deschide chat asistent"
            >
              <MessageCircle className="h-6 w-6" />
            </Button>
          </div>
        )}
    </div>
  )
}