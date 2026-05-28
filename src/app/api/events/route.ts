import { addSSEListener, removeSSEListener } from '@/lib/gameStore'

export const dynamic = 'force-dynamic'

export async function GET() {
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    start(controller) {
      // Send initial heartbeat
      controller.enqueue(encoder.encode('event: connected\ndata: {}\n\n'))

      const listener = (message: string) => {
        try {
          controller.enqueue(encoder.encode(message))
        } catch {
          removeSSEListener(listener)
        }
      }

      addSSEListener(listener)

      // Heartbeat every 15s to keep connection alive
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode('event: heartbeat\ndata: {}\n\n'))
        } catch {
          clearInterval(heartbeat)
          removeSSEListener(listener)
        }
      }, 15000)

      // Cleanup when the request is aborted
      const cleanup = () => {
        clearInterval(heartbeat)
        removeSSEListener(listener)
      }

      // Store cleanup for cancel
      ;(controller as unknown as Record<string, unknown>).__cleanup = cleanup
    },
    cancel(controller) {
      const cleanup = (controller as unknown as Record<string, () => void>).__cleanup
      if (cleanup) cleanup()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}
