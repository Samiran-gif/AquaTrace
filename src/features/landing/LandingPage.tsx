import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowDown, ArrowLeft, ArrowRight, ChevronRight, Droplets, Menu, X } from 'lucide-react'
import { usePortalStore } from '../../store/portalStore'
import { HORIZONTAL_STAGES, LANDING_NAV_LINKS, SAMPLE_STATS, STORY_SECTIONS } from './landingData'
import { StoryVisual } from './StoryVisuals'
import './landing.css'

gsap.registerPlugin(ScrollTrigger)

export default function LandingPage() {
  const navigate = useNavigate()
  const portalPhase = usePortalStore((s) => s.phase)
  const startPortal = usePortalStore((s) => s.startPortal)
  const rootRef = useRef<HTMLDivElement>(null)
  const horizontalWrapperRef = useRef<HTMLDivElement>(null)
  const horizontalTrackRef = useRef<HTMLDivElement>(null)
  const [activeSection, setActiveSection] = useState<string>('section-a')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [carouselIndex, setCarouselIndex] = useState(0)

  const handleEnterPlatform = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    if (portalPhase !== 'idle') return
    setMobileNavOpen(false)
    startPortal(() => {
      navigate('/dashboard', { state: { portalReveal: true } })
    })
  }

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const scrollToTarget = (id: string) => {
    setMobileNavOpen(false)
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  }

  const scrollHorizontalCard = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(HORIZONTAL_STAGES.length - 1, nextIdx))
    setCarouselIndex(clamped)
    const track = horizontalTrackRef.current
    if (!track) return
    const card = track.children[clamped] as HTMLElement | undefined
    card?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', inline: 'start', block: 'nearest' })
  }

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const mm = gsap.matchMedia()

    // Reduced motion: ensure everything is immediately visible with final stat values.
    mm.add('(prefers-reduced-motion: reduce)', () => {
      root.querySelectorAll<HTMLElement>('[data-stat-value]').forEach((el) => {
        el.textContent = el.dataset.statValue ?? '0'
      })
    })

    // Standard motion: hero entrance, story reveals, parallax, active rail, stats, and desktop horizontal sequence.
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      // Hero entrance
      gsap.from('[data-hero-stagger]', {
        y: 26,
        opacity: 0,
        duration: 0.9,
        stagger: 0.12,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      })

      // Storytelling sections A–E
      STORY_SECTIONS.forEach((section) => {
        const el = document.getElementById(section.id)
        if (!el) return

        ScrollTrigger.create({
          trigger: el,
          start: 'top 55%',
          end: 'bottom 45%',
          onEnter: () => setActiveSection(section.id),
          onEnterBack: () => setActiveSection(section.id),
        })

        const reveals = el.querySelectorAll('[data-reveal]')
        if (reveals.length > 0) {
          gsap.from(reveals, {
            y: 28,
            opacity: 0,
            duration: 0.8,
            stagger: 0.1,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: el,
              start: 'top 75%',
              once: true,
            },
          })
        }

        const parallaxItems = el.querySelectorAll('[data-parallax]')
        parallaxItems.forEach((item) => {
          gsap.fromTo(
            item,
            { y: 18 },
            {
              y: -18,
              ease: 'none',
              scrollTrigger: {
                trigger: el,
                start: 'top bottom',
                end: 'bottom top',
                scrub: 0.6,
              },
            },
          )
        })
      })

      // Animated statistics counters (once: true, never restarts)
      root.querySelectorAll<HTMLElement>('[data-stat-value]').forEach((el) => {
        const target = Number(el.dataset.statValue ?? 0)
        const counter = { value: 0 }
        gsap.to(counter, {
          value: target,
          duration: 1.4,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 85%',
            once: true,
          },
          onUpdate: () => {
            el.textContent = Math.round(counter.value).toString()
          },
          onComplete: () => {
            el.textContent = target.toString()
          },
        })
      })
    })

    // Desktop-only horizontal storytelling sequence controlled by vertical scroll.
    mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
      const wrapper = horizontalWrapperRef.current
      const track = horizontalTrackRef.current
      if (!wrapper || !track) return

      const getDistance = () => Math.max(0, track.scrollWidth - wrapper.clientWidth)

      gsap.to(track, {
        x: () => -getDistance(),
        ease: 'none',
        scrollTrigger: {
          trigger: wrapper,
          pin: true,
          scrub: 0.8,
          start: 'top top',
          end: () => `+=${Math.max(600, getDistance())}`,
          invalidateOnRefresh: true,
        },
      })
    })

    return () => {
      mm.revert()
    }
  }, [])

  return (
    <div
      ref={rootRef}
      className={`aquatrace-landing transition-[transform,opacity] duration-500 ease-out selection:bg-[#258A91] selection:text-[#F5F8F6] ${
        portalPhase === 'active' ? 'scale-[0.985] opacity-35' : ''
      }`}
    >
      {/* Skip link for keyboard accessibility */}
      <a
        href="#hero"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded focus:bg-[#258A91] focus:px-3 focus:py-2 focus:text-[#F5F8F6]"
      >
        Skip to main content
      </a>

      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B1719]/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5 text-[#F5F8F6] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#69C6C3]">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#258A91] text-[#F5F8F6]">
              <Droplets className="size-4" aria-hidden />
            </span>
            <span className="text-[15px] font-semibold tracking-wide">AQUATRACE</span>
          </Link>

          <nav className="hidden items-center gap-5 lg:flex" aria-label="Landing sections">
            {LANDING_NAV_LINKS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToTarget(item.id)}
                className={`text-[13px] transition-colors focus:outline-none focus-visible:text-[#69C6C3] ${
                  activeSection === item.id ? 'font-medium text-[#69C6C3]' : 'text-[#A3B4AF] hover:text-[#F5F8F6]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <Link
              to="/dashboard"
              onClick={handleEnterPlatform}
              aria-disabled={portalPhase !== 'idle'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#258A91] px-4 py-2 text-[13px] font-medium text-[#F5F8F6] transition hover:bg-[#2c9fa7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#69C6C3]"
            >
              Enter AquaTrace
              <ChevronRight className="size-4" aria-hidden />
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="rounded-lg border border-white/15 p-2 text-[#F5F8F6] lg:hidden"
              aria-label={mobileNavOpen ? 'Close section menu' : 'Open section menu'}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <nav className="border-t border-white/10 bg-[#0B1719] px-4 py-3 lg:hidden" aria-label="Mobile section navigation">
            <div className="grid grid-cols-2 gap-2">
              {LANDING_NAV_LINKS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToTarget(item.id)}
                  className="rounded-md border border-white/10 px-3 py-2 text-left text-[13px] text-[#A3B4AF] hover:bg-[#142D30] hover:text-[#F5F8F6]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </nav>
        )}
      </header>

      {/* Desktop Section Progress Rail */}
      <aside
        className="fixed top-1/2 right-5 z-30 hidden -translate-y-1/2 flex-col gap-3 lg:flex"
        aria-label="Story progress"
      >
        {STORY_SECTIONS.map((s) => {
          const active = activeSection === s.id
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollToTarget(s.id)}
              title={s.eyebrow}
              aria-label={`Jump to ${s.eyebrow}`}
              className="group flex items-center justify-end gap-2 focus:outline-none"
            >
              <span
                className={`text-[11px] tracking-wider uppercase transition-opacity ${
                  active ? 'text-[#69C6C3] opacity-100' : 'text-[#A3B4AF] opacity-0 group-hover:opacity-100'
                }`}
              >
                {s.code}
              </span>
              <span
                className={`block rounded-full transition-all ${
                  active ? 'h-6 w-1.5 bg-[#69C6C3]' : 'h-2 w-1.5 bg-white/25 group-hover:bg-white/50'
                }`}
              />
            </button>
          )
        })}
      </aside>

      <main>
        {/* HERO SECTION */}
        <section
          id="hero"
          className="lt-hero-glow relative flex min-h-[calc(100vh-4rem)] flex-col justify-center overflow-hidden px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="lt-grid-texture pointer-events-none absolute inset-0 opacity-60" aria-hidden />

          {/* Flowing water SVG contours */}
          <svg
            viewBox="0 0 1440 700"
            preserveAspectRatio="none"
            className="lt-animate-wave pointer-events-none absolute inset-0 h-full w-full opacity-40"
            aria-hidden="true"
          >
            <path
              d="M-80 430 C 260 320, 560 540, 880 410 C 1140 300, 1320 390, 1520 330"
              fill="none"
              stroke="#258A91"
              strokeWidth="2"
              strokeOpacity="0.65"
            />
            <path
              d="M-80 490 C 290 380, 580 590, 910 465 C 1180 360, 1350 450, 1520 395"
              fill="none"
              stroke="#69C6C3"
              strokeWidth="1.5"
              strokeOpacity="0.45"
            />
            <path
              d="M-80 560 C 310 450, 620 630, 960 520 C 1220 435, 1360 510, 1520 470"
              fill="none"
              stroke="#1E4143"
              strokeWidth="2"
              strokeOpacity="0.8"
            />
          </svg>

          {/* Subtle ambient particles */}
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            <span className="lt-animate-particle absolute top-1/4 left-[18%] size-2 rounded-full bg-[#69C6C3]/40" />
            <span className="lt-animate-particle absolute top-1/3 right-[22%] size-1.5 rounded-full bg-[#69C6C3]/35 [animation-delay:1.8s]" />
            <span className="lt-animate-particle absolute bottom-1/3 left-[36%] size-2.5 rounded-full bg-[#258A91]/40 [animation-delay:3.2s]" />
            <span className="lt-animate-particle absolute right-[15%] bottom-1/4 size-1.5 rounded-full bg-[#69C6C3]/30 [animation-delay:2.4s]" />
          </div>

          <div className="relative z-10 mx-auto max-w-5xl text-center">
            <p
              data-hero-stagger
              className="inline-flex items-center gap-2 rounded-full border border-[#69C6C3]/30 bg-[#142D30]/75 px-4 py-1.5 text-[11px] font-medium tracking-[0.22em] text-[#69C6C3] uppercase"
            >
              AQUATRACE · URBAN WATER INTELLIGENCE
            </p>

            <h1
              data-hero-stagger
              className="mt-8 text-[40px] leading-[1.06] font-semibold tracking-tight text-[#F5F8F6] sm:text-[56px] lg:text-[68px]"
            >
              See the flow. Predict the risk.{' '}
              <span className="bg-gradient-to-r from-[#69C6C3] to-[#258A91] bg-clip-text text-transparent">
                Protect the future.
              </span>
            </h1>

            <p
              data-hero-stagger
              className="mx-auto mt-6 max-w-2xl text-[15px] leading-relaxed text-[#A3B4AF] sm:text-[17px]"
            >
              An integrated urban water intelligence platform uniting underground pipeline telemetry, supply reliability,
              building wastage detection, waterlogging risk, and field maintenance in one control-room view.
            </p>

            <div data-hero-stagger className="mt-10 flex flex-wrap items-center justify-center gap-4">
              <Link
                to="/dashboard"
                onClick={handleEnterPlatform}
                aria-disabled={portalPhase !== 'idle'}
                className="inline-flex items-center gap-2 rounded-lg bg-[#258A91] px-6 py-3 text-[14px] font-medium text-[#F5F8F6] shadow-lg shadow-[#258A91]/25 transition hover:bg-[#2c9fa7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#69C6C3]"
              >
                Explore the Platform
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <button
                type="button"
                onClick={() => scrollToTarget('section-a')}
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-[#142D30]/60 px-6 py-3 text-[14px] font-medium text-[#F5F8F6] transition hover:border-[#69C6C3]/60 hover:bg-[#1E4143] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#69C6C3]"
              >
                Discover Our Technology
              </button>
            </div>

            <div data-hero-stagger className="mt-10 flex justify-center">
              <button
                type="button"
                onClick={() => scrollToTarget('section-a')}
                className="inline-flex flex-col items-center gap-2 text-[11px] tracking-[0.2em] text-[#A3B4AF] uppercase transition hover:text-[#69C6C3] focus:outline-none focus-visible:text-[#69C6C3]"
              >
                <span>Scroll to explore</span>
                <ArrowDown className="size-4" aria-hidden />
              </button>
            </div>
          </div>
        </section>

        {/* SCROLL-TRIGGERED STORYTELLING SECTIONS A–E */}
        <div className="relative">
          {STORY_SECTIONS.map((section, index) => {
            const reversed = index % 2 === 1
            return (
              <section
                key={section.id}
                id={section.id}
                className="relative flex min-h-screen items-center border-t border-white/10 px-4 py-24 sm:px-6 lg:px-8"
                style={{
                  background:
                    index % 2 === 0
                      ? 'linear-gradient(180deg, #0B1719 0%, #0f2124 100%)'
                      : 'linear-gradient(180deg, #0f2124 0%, #142D30 100%)',
                }}
              >
                <div className="mx-auto grid w-full max-w-6xl items-center gap-12 lg:grid-cols-2 lg:gap-16">
                  <div className={reversed ? 'lg:order-2' : ''}>
                    <p data-reveal className="text-[12px] font-medium tracking-[0.18em] text-[#69C6C3] uppercase">
                      {section.eyebrow}
                    </p>
                    <h2
                      data-reveal
                      className="mt-4 text-[30px] leading-[1.14] font-semibold tracking-tight text-[#F5F8F6] sm:text-[38px]"
                    >
                      {section.title}
                    </h2>
                    <p data-reveal className="mt-5 text-[15px] leading-relaxed text-[#A3B4AF] sm:text-[16px]">
                      {section.description}
                    </p>
                    <ul data-reveal className="mt-6 flex flex-col gap-3">
                      {section.highlights.map((point) => (
                        <li key={point} className="flex items-start gap-3 text-[14px] text-[#F5F8F6]/90">
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#69C6C3]" aria-hidden />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div data-reveal className={reversed ? 'lg:order-1' : ''}>
                    <StoryVisual variant={section.visualVariant} />
                  </div>
                </div>
              </section>
            )
          })}
        </div>

        {/* HORIZONTAL STORYTELLING SEQUENCE */}
        <section
          id="horizontal-sequence"
          ref={horizontalWrapperRef}
          className="relative border-t border-white/10 bg-[#0B1719] py-20 lg:flex lg:min-h-screen lg:flex-col lg:justify-center lg:overflow-hidden"
        >
          <div className="mx-auto mb-8 flex w-full max-w-6xl items-end justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div>
              <p className="text-[12px] font-medium tracking-[0.18em] text-[#69C6C3] uppercase">
                Horizontal Sequence · Operational Flow
              </p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-tight text-[#F5F8F6] sm:text-[34px]">
                Four stages of urban water intelligence
              </h2>
            </div>

            {/* Accessible fallback controls for touch / keyboard / non-scroll users */}
            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => scrollHorizontalCard(carouselIndex - 1)}
                disabled={carouselIndex === 0}
                className="rounded-lg border border-white/15 p-2 text-[#F5F8F6] disabled:opacity-35"
                aria-label="Previous stage"
              >
                <ArrowLeft className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollHorizontalCard(carouselIndex + 1)}
                disabled={carouselIndex === HORIZONTAL_STAGES.length - 1}
                className="rounded-lg border border-white/15 p-2 text-[#F5F8F6] disabled:opacity-35"
                aria-label="Next stage"
              >
                <ArrowRight className="size-4" />
              </button>
            </div>
          </div>

          <div
            ref={horizontalTrackRef}
            className="flex snap-x snap-mandatory gap-6 overflow-x-auto px-4 pb-4 sm:px-6 lg:snap-none lg:overflow-visible lg:px-8"
          >
            {HORIZONTAL_STAGES.map((stage) => (
              <article
                key={stage.step}
                className="flex w-[85vw] shrink-0 snap-start flex-col justify-between rounded-2xl border border-[#69C6C3]/20 bg-gradient-to-b from-[#142D30] to-[#0f2124] p-7 sm:w-[440px] lg:w-[480px]"
              >
                <div>
                  <div className="flex items-center justify-between text-[12px] tracking-widest text-[#69C6C3] uppercase">
                    <span>Stage {stage.step}</span>
                    <span>{stage.subtitle}</span>
                  </div>
                  <h3 className="mt-4 text-[24px] font-semibold text-[#F5F8F6]">{stage.title}</h3>
                  <p className="mt-3 text-[14px] leading-relaxed text-[#A3B4AF]">{stage.summary}</p>
                </div>
                <ul className="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-5">
                  {stage.capabilities.map((cap) => (
                    <li
                      key={cap}
                      className="rounded-full border border-[#69C6C3]/25 bg-[#0B1719]/70 px-3 py-1 text-[12px] text-[#F5F8F6]"
                    >
                      {cap}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        {/* ANIMATED STATISTICS (DEMO / SAMPLE VALUES) */}
        <section
          id="sample-metrics"
          className="border-t border-white/10 bg-[#142D30] px-4 py-24 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-6xl">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[12px] font-medium tracking-[0.18em] text-[#69C6C3] uppercase">
                  Demo / Sample Metrics · Prototype Dataset
                </p>
                <h2 className="mt-2 text-[28px] font-semibold tracking-tight text-[#F5F8F6] sm:text-[34px]">
                  Built to model citywide water operations
                </h2>
              </div>
              <span className="rounded-full border border-[#d69a3b]/45 bg-[#d69a3b]/15 px-3 py-1 text-[11px] font-medium text-[#f0c272]">
                SAMPLE PROTOTYPE COUNTS — NOT LIVE MUNICIPAL RECORDS
              </span>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {SAMPLE_STATS.map((stat) => (
                <div
                  key={stat.id}
                  className="rounded-2xl border border-[#69C6C3]/20 bg-[#0B1719]/80 p-6"
                >
                  <p className="text-[42px] leading-none font-semibold tracking-tight text-[#69C6C3]">
                    <span data-stat-value={stat.value}>{stat.value}</span>
                    {stat.suffix ?? ''}
                  </p>
                  <p className="mt-3 text-[15px] font-medium text-[#F5F8F6]">{stat.label}</p>
                  <p className="mt-2 text-[12px] leading-relaxed text-[#A3B4AF]">{stat.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FINAL CALL TO ACTION */}
        <section className="lt-hero-glow border-t border-white/10 bg-[#0B1719] px-4 py-28 text-center sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl">
            <p className="text-[12px] font-medium tracking-[0.2em] text-[#69C6C3] uppercase">
              Ready for Control-Room Visibility
            </p>
            <h2 className="mt-4 text-[34px] leading-tight font-semibold tracking-tight text-[#F5F8F6] sm:text-[46px]">
              Water intelligence starts with visibility.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-[#A3B4AF]">
              Step inside the AquaTrace workspace to inspect the prototype city network, pipeline diagnostics, incident
              triage, and maintenance workflows.
            </p>
            <div className="mt-9 flex justify-center">
              <Link
                to="/dashboard"
                onClick={handleEnterPlatform}
                aria-disabled={portalPhase !== 'idle'}
                className="inline-flex items-center gap-2 rounded-lg bg-[#258A91] px-7 py-3.5 text-[15px] font-medium text-[#F5F8F6] shadow-lg shadow-[#258A91]/30 transition hover:bg-[#2c9fa7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#69C6C3]"
              >
                Enter AquaTrace
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 bg-[#0B1719] px-4 py-8 text-center text-[12px] text-[#A3B4AF]">
        AquaTrace · Urban Water Intelligence &amp; Management Platform · Prototype Mode
      </footer>
    </div>
  )
}
