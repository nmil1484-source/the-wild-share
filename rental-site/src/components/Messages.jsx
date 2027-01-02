import { useState, useEffect, useRef, useCallback } from 'react'
import { ChevronLeft, Flag, Send } from 'lucide-react'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { messagesAPI } from '../lib/api'
import { errorText } from '../lib/bookings'
import { listingPath, openHere } from '../lib/navigation'

const REFRESH_SECONDS = 10
const PAGE_SIZE = 100
const LOAD_ERROR = 'We could not load new messages. We will keep trying.'

const same = (a, b) => a?.equipment_id === b?.equipment_id && a?.partner_id === b?.partner_id

/** Call the function now and every few seconds, but only while the page is visible */
function useRefresh(callback) {
  useEffect(() => {
    callback()
    const timer = setInterval(() => { if (!document.hidden) callback() }, REFRESH_SECONDS * 1000)
    return () => clearInterval(timer)
  }, [callback])
}

function Thread({ conversation, userId, onBack, onChange, onReport }) {
  const { equipment_id: equipmentId, partner_id: partnerId } = conversation
  const [messages, setMessages] = useState([])
  const [hasOlder, setHasOlder] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const lastId = useRef(0)
  const end = useRef(null)

  const load = useCallback(async () => {
    const after = lastId.current
    try {
      const { data } = await messagesAPI.getConversation(equipmentId, partnerId, after ? { after } : {})
      setError((shown) => (shown === LOAD_ERROR ? null : shown))
      if (!data.length) return
      if (!after) setHasOlder(data.length === PAGE_SIZE)
      lastId.current = data[data.length - 1].id
      // Two refreshes can overlap, so skip anything already shown
      setMessages((shown) => [...shown, ...data.filter((message) => !shown.some((old) => old.id === message.id))])
      onChange()
      setTimeout(() => end.current?.scrollIntoView({ block: 'nearest' }))
    } catch {
      setError(LOAD_ERROR)
    }
  }, [equipmentId, partnerId, onChange])
  useRefresh(load)

  const loadOlder = async () => {
    try {
      const { data } = await messagesAPI.getConversation(equipmentId, partnerId, { before: messages[0].id })
      setHasOlder(data.length === PAGE_SIZE)
      setMessages((shown) => [...data, ...shown])
    } catch (err) {
      setError(errorText(err, 'We could not load older messages.'))
    }
  }

  const handleSend = async (e) => {
    e.preventDefault()
    if (!text.trim() || sending) return
    setSending(true)
    setError(null)
    try {
      await messagesAPI.sendMessage(equipmentId, text, partnerId)
      setText('')
      await load()
    } catch (err) {
      setError(errorText(err, 'We could not send your message. Please try again.'))
    }
    setSending(false)
  }

  return (
    <Card className="h-[600px] max-h-[calc(100dvh-12rem)] md:max-h-[80vh] flex flex-col">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={onBack} aria-label="Back to conversations">
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <CardTitle>{conversation.partner_name}</CardTitle>
            <CardDescription>About: {conversation.equipment_name}</CardDescription>
          </div>
          <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground" onClick={() => onReport({ user_id: partnerId, name: conversation.partner_name })}>
            <Flag className="h-4 w-4 mr-1" />Report
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex-1 overflow-y-auto p-4 space-y-4" aria-live="polite">
        {hasOlder && <Button variant="link" className="w-full" onClick={loadOlder}>Show older messages</Button>}
        {messages.length === 0 && (
          <p className="text-sm text-center text-muted-foreground py-8">Ask about the gear, your dates or pickup.</p>
        )}
        {messages.map((message) => (
          <div key={message.id} className={`flex ${message.sender_id === userId ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] rounded-lg p-3 ${message.sender_id === userId ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-900'}`}>
              <p className="text-sm whitespace-pre-wrap break-words">{message.message}</p>
              <p className="text-xs mt-1 opacity-80">{new Date(message.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-2">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <form onSubmit={handleSend} className="flex w-full gap-2">
          <Textarea
            aria-label="Message"
            placeholder="Type your message..."
            className="min-h-10 max-h-32"
            rows={1}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) handleSend(e) }}
          />
          <Button type="submit" aria-label="Send" disabled={sending || !text.trim()}><Send className="h-4 w-4" /></Button>
        </form>
        <p className="text-xs text-muted-foreground">
          Phone numbers and emails are hidden until a booking is accepted and paid. Pay only on The Wild Share, so your money is protected.
        </p>
      </CardFooter>
    </Card>
  )
}

/** The inbox. Pass `start` to open a conversation, including one with no messages yet. */
export default function Messages({ user, start, onChange, onReport, onOpenListing }) {
  const [conversations, setConversations] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [selected, setSelected] = useState(start || null)

  const load = useCallback(async () => {
    try {
      const { data } = await messagesAPI.getMyMessages()
      setConversations(data)
    } catch (err) {
      console.error('Failed to load conversations:', err)
    }
    setLoaded(true)
    onChange()
  }, [onChange])
  useRefresh(load)

  return (
    <div className="max-w-6xl mx-auto">
      {selected && (
        <Button asChild variant="ghost" size="sm" className="-ml-3 mb-4 max-w-full">
          <a href={listingPath(selected.equipment_id)} onClick={(e) => openHere(e, () => onOpenListing(selected.equipment_id))}>
            <ChevronLeft className="h-4 w-4 mr-1 shrink-0" /><span className="truncate">Back to {selected.equipment_name}</span>
          </a>
        </Button>
      )}
      <h2 className="text-3xl font-bold mb-8">Messages</h2>
      <div className="grid md:grid-cols-3 gap-6">
        <div className={selected ? 'hidden md:block' : ''}>
          <Card>
            <CardHeader><CardTitle>Conversations</CardTitle></CardHeader>
            <CardContent className="p-0">
              {conversations.length === 0 && (
                <p className="text-center text-muted-foreground py-8 px-4">
                  {loaded ? 'No messages yet. Press "Message Owner" on any listing to ask a question.' : 'Loading...'}
                </p>
              )}
              <div className="divide-y">
                {conversations.map((conversation) => (
                  <button
                    key={`${conversation.equipment_id}_${conversation.partner_id}`}
                    onClick={() => setSelected(conversation)}
                    className={`w-full text-left px-6 py-4 hover:bg-slate-50 transition-colors ${same(selected, conversation) ? 'bg-emerald-50' : ''}`}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <p className="font-semibold text-sm">{conversation.partner_name}</p>
                      {conversation.unread_count > 0 && (
                        <span className="bg-red-500 text-white text-xs rounded-full h-5 min-w-5 px-1 flex items-center justify-center">
                          {conversation.unread_count}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mb-1">{conversation.equipment_name}</p>
                    <p className="text-xs text-muted-foreground truncate">{conversation.last_message}</p>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
        <div className={`md:col-span-2 ${selected ? '' : 'hidden md:block'}`}>
          {selected ? (
            <Thread
              key={`${selected.equipment_id}_${selected.partner_id}`}
              conversation={selected}
              userId={user.id}
              onBack={() => setSelected(null)}
              onChange={load}
              onReport={onReport}
            />
          ) : (
            <Card className="h-[600px] flex items-center justify-center">
              <p className="text-muted-foreground">Select a conversation to start messaging</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
