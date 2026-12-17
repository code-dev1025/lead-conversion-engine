import { Clock3, HeartHandshake, MessageSquareText, ShieldCheck, Sparkles, Stethoscope } from "lucide-react";
import { BUSINESS, TREATMENTS } from "@/lib/business";
import { LeadForm } from "@/components/landing/LeadForm";
import { ChatWidget } from "@/components/landing/ChatWidget";
import Link from "next/link";

export default function Home() {
  return (
    <div className="bg-ivory text-espresso">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-espresso/5 bg-ivory/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <a href="#" className="flex items-baseline gap-2">
            <span className="font-display text-2xl font-semibold tracking-[0.22em]">SOLENNE</span>
            <span className="text-[10px] font-medium tracking-[0.35em] text-mauve">AESTHETICS</span>
          </a>
          <nav className="hidden items-center gap-8 text-sm text-mauve md:flex">
            <a href="#treatments" className="hover:text-espresso">Treatments</a>
            <a href="#experience" className="hover:text-espresso">The experience</a>
            <a href="#visit" className="hover:text-espresso">Visit</a>
            <Link href="/book" className="hover:text-espresso">Book online</Link>
          </nav>
          <a href="#book" className="rounded-full bg-espresso px-5 py-2.5 text-sm font-medium text-ivory transition hover:bg-[#3a2b30]">
            Book a consultation
          </a>
        </div>
      </header>

      {/* Hero */}
      <section id="book" className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-40 -left-40 size-[560px] rounded-full bg-blush/70 blur-3xl" />
          <div className="absolute top-20 right-[-120px] size-[520px] rounded-full bg-champagne/25 blur-3xl" />
          <div className="absolute bottom-[-200px] left-1/3 size-[420px] rounded-full bg-sand blur-3xl" />
        </div>
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pt-16 pb-24 lg:grid-cols-[1.1fr_1fr] lg:pt-24">
          <div>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-champagne/40 bg-white/60 px-3.5 py-1.5 text-xs font-medium tracking-wide text-champagne-deep">
              <Sparkles className="size-3.5" /> {BUSINESS.city} · Medical aesthetics
            </p>
            <h1 className="font-display text-[56px] leading-[1.02] font-medium tracking-tight sm:text-[68px]">
              Natural results,
              <br />
              <em className="font-normal text-champagne-deep">expert hands.</em>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-mauve">
              Botox, fillers, laser and skin treatments by licensed providers who believe the best work is the kind nobody notices, except you.
            </p>
            <ul className="mt-9 grid max-w-lg gap-4 sm:grid-cols-2">
              {[
                { icon: Clock3, t: "Reply in under 60 seconds", d: "Text with our concierge right away" },
                { icon: Stethoscope, t: "Licensed providers", d: "Nurse injectors & medical director" },
                { icon: HeartHandshake, t: "Free consultation", d: "A personal plan, no pressure" },
                { icon: ShieldCheck, t: "Safety first", d: "Every client is screened" },
              ].map(({ icon: Icon, t, d }) => (
                <li key={t} className="flex gap-3">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-espresso/5">
                    <Icon className="size-4 text-champagne-deep" />
                  </span>
                  <span>
                    <span className="block text-sm font-medium">{t}</span>
                    <span className="block text-[13px] text-mauve">{d}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative">
            <div className="rounded-[28px] border border-white/70 bg-white/70 p-7 shadow-2xl shadow-espresso/10 backdrop-blur-xl sm:p-8">
              <div className="mb-6">
                <h2 className="font-display text-[34px] leading-tight font-medium">Book your free consultation</h2>
                <p className="mt-1.5 text-[15px] text-mauve">Tell us what you&apos;re curious about. {BUSINESS.assistantName}, our concierge, will text you right away.</p>
              </div>
              <LeadForm />
              <p className="mt-4 text-center text-[13px] text-mauve">
                Prefer to choose a time yourself?{" "}
                <Link href="/book" className="font-medium text-espresso underline decoration-champagne underline-offset-4">
                  Book online →
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Treatments */}
      <section id="treatments" className="border-t border-espresso/5 bg-white/50">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <div className="mb-12 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-medium tracking-[0.3em] text-champagne-deep uppercase">Treatments</p>
              <h2 className="mt-3 font-display text-5xl font-medium">Thoughtfully curated</h2>
            </div>
            <p className="max-w-md text-mauve">Every plan starts with a {BUSINESS.offer}. Pricing below is a starting point; your provider gives you an exact quote.</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {TREATMENTS.map((t) => (
              <article key={t.id} className="group rounded-3xl border border-espresso/5 bg-ivory p-7 transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-espresso/5">
                <h3 className="font-display text-[28px] font-medium">{t.name}</h3>
                <p className="mt-2 min-h-12 text-[15px] leading-relaxed text-mauve">{t.blurb}</p>
                <div className="mt-6 flex items-center justify-between border-t border-espresso/5 pt-4">
                  <span className="text-sm font-medium text-champagne-deep">{t.priceFrom.replace(/\s*\(.*\)/, "")}</span>
                  <a href="#book" className="text-sm text-espresso/70 transition group-hover:text-espresso">Book →</a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Experience */}
      <section id="experience" className="mx-auto max-w-6xl px-6 py-24">
        <p className="text-xs font-medium tracking-[0.3em] text-champagne-deep uppercase">The experience</p>
        <h2 className="mt-3 max-w-xl font-display text-5xl font-medium">From curious to booked in one conversation</h2>
        <ol className="mt-14 grid gap-6 md:grid-cols-3">
          {[
            { n: "01", t: "Tell us what you want", d: "Fill in the short form or message us. No phone tag, no waiting until Monday." },
            { n: "02", t: `${BUSINESS.assistantName} texts you instantly`, d: "Our concierge answers questions, checks you're a good fit and finds a time that works." },
            { n: "03", t: "Meet your provider", d: "A one-on-one consultation, a personalized plan, and reminders so nothing slips." },
          ].map((s) => (
            <li key={s.n} className="relative rounded-3xl bg-white p-8 shadow-sm ring-1 ring-espresso/5">
              <span className="font-display text-5xl text-champagne/70">{s.n}</span>
              <h3 className="mt-4 text-lg font-medium">{s.t}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-mauve">{s.d}</p>
            </li>
          ))}
        </ol>
        <div className="mt-14 flex flex-col items-center justify-between gap-6 rounded-3xl bg-espresso px-10 py-10 text-ivory md:flex-row">
          <div className="flex items-center gap-4">
            <MessageSquareText className="size-9 text-champagne" />
            <div>
              <p className="font-display text-3xl">Ready when you are.</p>
              <p className="text-ivory/70">Complimentary consultations, Monday to Saturday.</p>
            </div>
          </div>
          <Link href="/book" className="rounded-full bg-champagne px-6 py-3 text-sm font-medium text-espresso transition hover:bg-[#d5ba92]">
            Book my consultation
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer id="visit" className="border-t border-espresso/5 bg-sand/60">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-14 md:grid-cols-3">
          <div>
            <span className="font-display text-xl font-semibold tracking-[0.22em]">SOLENNE</span>
            <p className="mt-3 text-sm text-mauve">{BUSINESS.tagline}</p>
          </div>
          <div className="text-sm text-mauve">
            <p className="font-medium text-espresso">Visit</p>
            <p className="mt-2">{BUSINESS.address}</p>
            <p>Mon–Sat · 9am–6pm</p>
          </div>
          <div className="text-sm text-mauve">
            <p className="font-medium text-espresso">Demo</p>
            <p className="mt-2">Solenne Aesthetics is a fictional business created to demonstrate an AI lead-conversion system.</p>
            <a href="/console" className="mt-2 inline-block text-espresso underline decoration-champagne underline-offset-4">Open the Control Room →</a>
          </div>
        </div>
      </footer>
      <ChatWidget />
    </div>
  );
}
