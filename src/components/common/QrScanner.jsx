import { useEffect, useRef, useState } from 'react'
import { Camera, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'

/**
 * Camera QR scanner for member cards.
 *
 * Uses the browser's native BarcodeDetector. There is no bundled scanning
 * library: adding one would ship a decoder for a feature that most front-desk
 * devices use once per member, and the native API is available in Chrome on
 * Android and in current desktop Chrome/Edge. When it is unavailable the caller
 * still has the ID field and any USB keyboard-wedge scanner.
 *
 * `onScan` is held in a ref so a parent re-render cannot restart the camera
 * mid-scan. The stream is stopped on unmount, which also releases the camera
 * indicator.
 */
export function QrScanner({ onScan, onClose }) {
  const videoRef = useRef(null)
  const scanRef = useRef(onScan)
  scanRef.current = onScan
  const [error, setError] = useState('')

  useEffect(() => {
    let stream = null
    let timer = null
    let stopped = false

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('This device has no camera the browser can use. Use the ID field instead.')
        return
      }
      const Detector = typeof window !== 'undefined' ? window.BarcodeDetector : null
      if (!Detector) {
        setError('This browser cannot scan QR codes. Use the ID field or a USB scanner.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play().catch(() => {})
        const detector = new Detector({ formats: ['qr_code'] })
        timer = setInterval(async () => {
          if (stopped || !videoRef.current) return
          try {
            const codes = await detector.detect(videoRef.current)
            const raw = codes?.[0]?.rawValue?.trim()
            if (raw) {
              stopped = true
              scanRef.current?.(raw)
            }
          } catch {
            // A frame that cannot be decoded is normal; keep looking.
          }
        }, 350)
      } catch (e) {
        if (e?.name === 'NotAllowedError') {
          setError('Camera permission was blocked. Allow it in the browser, or use the ID field.')
        } else if (e?.name === 'NotFoundError') {
          setError('No camera was found. Use the ID field or a USB scanner.')
        } else {
          setError('The camera could not start. Use the ID field or a USB scanner.')
        }
      }
    }

    start()

    return () => {
      stopped = true
      if (timer) clearInterval(timer)
      if (stream) stream.getTracks().forEach((track) => track.stop())
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-white">
            <Camera size={16} /> Scan member card
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>
        <div className="relative aspect-square w-full bg-black">
          <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-8 rounded-xl border-2 border-indigo-400/80" />
          {error && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
              <p className="text-sm text-slate-200">{error}</p>
            </div>
          )}
        </div>
        <div className="flex justify-end p-3">
          <Button variant="outline" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  )
}
