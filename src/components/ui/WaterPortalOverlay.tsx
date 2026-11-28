import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { usePortalStore } from '../../store/portalStore'

const SPLASH_PARTICLES = [
  { x: -120, y: -55, size: 7, delay: 0.0 },
  { x: 115, y: -62, size: 6, delay: 0.02 },
  { x: -175, y: -18, size: 5, delay: 0.03 },
  { x: 170, y: -22, size: 7, delay: 0.01 },
  { x: -85, y: -110, size: 5, delay: 0.04 },
  { x: 88, y: -105, size: 6, delay: 0.02 },
  { x: -210, y: 24, size: 4, delay: 0.05 },
  { x: 205, y: 20, size: 5, delay: 0.04 },
  { x: -135, y: 55, size: 6, delay: 0.03 },
  { x: 140, y: 52, size: 5, delay: 0.05 },
  { x: -55, y: 78, size: 4, delay: 0.06 },
  { x: 60, y: 74, size: 4, delay: 0.04 },
] as const

/**
 * Full-viewport Cinematic Water Drop transition overlay.
 * A 3D translucent aqua-blue droplet forms and descends to center, creates a luminous
 * splash with aqua-blue particles and water reflections, navigates once at the
 * transition midpoint, and dissolves into a blue-cyan glow revealing the Dashboard.
 */
export function WaterPortalOverlay() {
  const phase = usePortalStore((s) => s.phase)
  const onMidpoint = usePortalStore((s) => s.onMidpoint)
  const reset = usePortalStore((s) => s.reset)

  const overlayRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const dropletRef = useRef<HTMLDivElement>(null)
  const splashRef = useRef<HTMLDivElement>(null)
  const reflectionRef = useRef<HTMLDivElement>(null)
  const portalWashRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (phase !== 'active') return

    let navigated = false
    const triggerNavigation = () => {
      if (navigated) return
      navigated = true
      onMidpoint?.()
    }

    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (reducedMotion) {
      triggerNavigation()
      reset()
      return
    }

    // Safety fallback guarantees navigation & overlay cleanup even if animation is interrupted.
    const safetyTimer = window.setTimeout(() => {
      triggerNavigation()
      reset()
    }, 1500)

    const overlay = overlayRef.current
    const backdrop = backdropRef.current
    const droplet = dropletRef.current
    const splash = splashRef.current
    const reflection = reflectionRef.current
    const wash = portalWashRef.current

    if (!overlay || !backdrop || !droplet || !splash || !reflection || !wash) {
      window.clearTimeout(safetyTimer)
      triggerNavigation()
      reset()
      return
    }

    const ctx = gsap.context(() => {
      const particles = splash.querySelectorAll<HTMLElement>('[data-splash-particle]')
      const arcs = splash.querySelectorAll<SVGPathElement>('[data-splash-arc]')

      gsap.set(overlay, { opacity: 1 })
      gsap.set(backdrop, { opacity: 0 })
      gsap.set(droplet, { y: -110, scale: 0.32, scaleY: 1.12, opacity: 0 })
      gsap.set(splash, { opacity: 0, scale: 0.7 })
      gsap.set(reflection, { opacity: 0, scaleX: 0.4 })
      gsap.set(wash, { opacity: 0, scale: 0.75 })
      gsap.set(particles, { x: 0, y: 0, scale: 0.3, opacity: 0 })
      gsap.set(arcs, { strokeDashoffset: 80, opacity: 0 })

      const tl = gsap.timeline({
        onComplete: () => {
          window.clearTimeout(safetyTimer)
          triggerNavigation()
          reset()
        },
      })

      // 1. Backdrop dims & 3D water droplet forms and descends to center (0 -> 440ms)
      tl.to(backdrop, { opacity: 1, duration: 0.28, ease: 'power2.out' }, 0)
        .to(droplet, { opacity: 1, scale: 0.92, scaleY: 1.08, y: -28, duration: 0.24, ease: 'power2.out' }, 0)
        .to(droplet, { y: 0, scale: 1, scaleY: 1, duration: 0.22, ease: 'power3.in' }, 0.22)

      // 2. Impact at center: droplet compresses & disperses into luminous splash + particles + reflections (440ms -> 820ms)
      tl.to(droplet, { scaleX: 1.24, scaleY: 0.72, opacity: 0, duration: 0.16, ease: 'power2.out' }, 0.44)
        .to(splash, { opacity: 1, scale: 1, duration: 0.22, ease: 'power2.out' }, 0.43)
        .to(arcs, { strokeDashoffset: 0, opacity: 0.9, duration: 0.28, stagger: 0.02, ease: 'power2.out' }, 0.44)
        .to(arcs, { opacity: 0, duration: 0.22, ease: 'power1.out' }, 0.66)
        .to(reflection, { opacity: 0.85, scaleX: 1.25, duration: 0.32, ease: 'power2.out' }, 0.44)
        .to(reflection, { opacity: 0, scaleX: 1.55, duration: 0.28, ease: 'power1.out' }, 0.7)

      particles.forEach((p, idx) => {
        const spec = SPLASH_PARTICLES[idx]
        if (!spec) return
        tl.to(
          p,
          {
            x: spec.x,
            y: spec.y,
            scale: 1,
            opacity: 0.95,
            duration: 0.34,
            ease: 'power2.out',
          },
          0.44 + spec.delay,
        ).to(
          p,
          {
            opacity: 0,
            scale: 0.4,
            duration: 0.22,
            ease: 'power1.in',
          },
          0.68 + spec.delay,
        )
      })

      // 3. Blue-cyan portal glow blooms & navigates at midpoint (~540ms), then fades out revealing Dashboard (~1080ms)
      tl.to(wash, { opacity: 0.95, scale: 1.15, duration: 0.26, ease: 'power2.inOut' }, 0.46)
        .add(() => {
          triggerNavigation()
        }, 0.56)
        .to(overlay, { opacity: 0, duration: 0.48, ease: 'power2.out' }, 0.6)
    }, overlayRef)

    return () => {
      window.clearTimeout(safetyTimer)
      ctx.revert()
    }
  }, [phase, onMidpoint, reset])

  if (phase === 'idle') return null

  return (
    <div
      ref={overlayRef}
      aria-hidden="true"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center overflow-hidden select-none"
    >
      {/* Atmospheric deep teal backdrop */}
      <div
        ref={backdropRef}
        className="absolute inset-0 bg-[#0B1719]/85 backdrop-blur-[3px]"
      />

      {/* Luminous blue-cyan transition wash */}
      <div
        ref={portalWashRef}
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(105, 198, 195, 0.42) 0%, rgba(37, 138, 145, 0.85) 38%, rgba(20, 45, 48, 0.96) 76%, rgba(11, 23, 25, 0.98) 100%)',
        }}
      />

      {/* Soft horizontal water-surface light reflections */}
      <div
        ref={reflectionRef}
        className="pointer-events-none absolute top-1/2 left-1/2 h-14 w-[70vw] max-w-[680px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-xl"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(105, 198, 195, 0.45) 30%, rgba(245, 248, 246, 0.55) 50%, rgba(105, 198, 195, 0.45) 70%, transparent 100%)',
        }}
      />

      {/* Luminous splash arcs & aqua-blue micro-droplet particles */}
      <div ref={splashRef} className="pointer-events-none relative flex items-center justify-center">
        <svg viewBox="-160 -120 320 240" className="size-72 overflow-visible sm:size-80">
          <defs>
            <linearGradient id="splash-arc-grad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#69C6C3" stopOpacity="0.2" />
              <stop offset="50%" stopColor="#F5F8F6" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#258A91" stopOpacity="0.2" />
            </linearGradient>
          </defs>
          <path
            data-splash-arc
            d="M -18 4 Q -62 -46 -108 -18"
            fill="none"
            stroke="url(#splash-arc-grad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="80"
          />
          <path
            data-splash-arc
            d="M 18 4 Q 62 -46 108 -18"
            fill="none"
            stroke="url(#splash-arc-grad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="80"
          />
          <path
            data-splash-arc
            d="M -28 12 Q -84 -10 -124 22"
            fill="none"
            stroke="#69C6C3"
            strokeOpacity="0.65"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray="80"
          />
          <path
            data-splash-arc
            d="M 28 12 Q 84 -10 124 22"
            fill="none"
            stroke="#69C6C3"
            strokeOpacity="0.65"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray="80"
          />
        </svg>

        {SPLASH_PARTICLES.map((p, idx) => (
          <span
            key={idx}
            data-splash-particle
            className="absolute rounded-full"
            style={{
              width: p.size,
              height: p.size,
              background: 'radial-gradient(circle at 30% 30%, #F5F8F6 0%, #69C6C3 45%, #258A91 100%)',
              boxShadow: '0 0 12px rgba(105, 198, 195, 0.85)',
            }}
          />
        ))}
      </div>

      {/* Realistic 3D translucent aqua-blue water droplet */}
      <div
        ref={dropletRef}
        className="pointer-events-none absolute flex items-center justify-center"
        style={{ filter: 'drop-shadow(0 18px 36px rgba(105, 198, 195, 0.45))' }}
      >
        <svg viewBox="0 0 120 156" className="size-24 sm:size-28">
          <defs>
            <radialGradient id="droplet-body" cx="38%" cy="56%" r="58%">
              <stop offset="0%" stopColor="#69C6C3" stopOpacity="0.55" />
              <stop offset="35%" stopColor="#258A91" stopOpacity="0.72" />
              <stop offset="72%" stopColor="#142D30" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#69C6C3" stopOpacity="0.88" />
            </radialGradient>
            <radialGradient id="droplet-caustic" cx="62%" cy="74%" r="42%">
              <stop offset="0%" stopColor="#F5F8F6" stopOpacity="0.75" />
              <stop offset="45%" stopColor="#69C6C3" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#258A91" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="droplet-rim" x1="0.2" y1="0" x2="0.8" y2="1">
              <stop offset="0%" stopColor="#F5F8F6" stopOpacity="0.85" />
              <stop offset="50%" stopColor="#69C6C3" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#258A91" stopOpacity="0.7" />
            </linearGradient>
          </defs>

          {/* Outer refractive droplet silhouette */}
          <path
            d="M60 8 C60 8 104 66 104 98 C104 124.5 84.3 144 60 144 C35.7 144 16 124.5 16 98 C16 66 60 8 60 8 Z"
            fill="url(#droplet-body)"
            stroke="url(#droplet-rim)"
            strokeWidth="1.5"
          />

          {/* Internal caustic glow near lower-right meniscus */}
          <path
            d="M60 18 C60 18 98 70 98 98 C98 121 81 138 60 138 C39 138 22 121 22 98 C22 70 60 18 60 18 Z"
            fill="url(#droplet-caustic)"
          />

          {/* Primary 3D specular highlight */}
          <path
            d="M42 62 C34 77 31 92 34 107"
            fill="none"
            stroke="#F5F8F6"
            strokeOpacity="0.82"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="46" cy="50" r="2.6" fill="#F5F8F6" fillOpacity="0.9" />

          {/* Secondary subtle bottom rim reflection */}
          <path
            d="M48 131 C58 135 72 133 81 124"
            fill="none"
            stroke="#69C6C3"
            strokeOpacity="0.7"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  )
}
