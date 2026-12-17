import type { Metadata } from "next";
import Link from "next/link";
import { BUSINESS } from "@/lib/business";
import { BookingFlow } from "@/components/booking/BookingFlow";

export const metadata: Metadata = {
  title: `Book a consultation · ${BUSINESS.name}`,
  description: `Pick a time for your ${BUSINESS.offer}.`,
};

export default function BookPage() {
  return (
    <div className="min-h-screen bg-ivory text-espresso">
      <header className="border-b border-espresso/5 bg-ivory/80">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="font-display text-2xl font-semibold tracking-[0.22em]">SOLENNE</span>
            <span className="text-[10px] font-medium tracking-[0.35em] text-mauve">AESTHETICS</span>
          </Link>
          <span className="text-sm text-mauve">{BUSINESS.phoneDisplay}</span>
        </div>
      </header>
      <main className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-40 -left-40 size-[480px] rounded-full bg-blush/60 blur-3xl" />
          <div className="absolute top-10 right-[-140px] size-[460px] rounded-full bg-champagne/20 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-4xl px-6 py-12">
          <div className="mb-8 text-center">
            <p className="text-xs font-medium tracking-[0.3em] text-champagne-deep uppercase">Online booking</p>
            <h1 className="mt-3 font-display text-5xl font-medium">Book your free consultation</h1>
            <p className="mx-auto mt-3 max-w-xl text-mauve">
              Pick a time that suits you. You&apos;ll get a confirmation right away, and reminders before your visit.
            </p>
          </div>
          <div className="rounded-[28px] border border-white/70 bg-white/70 p-6 shadow-2xl shadow-espresso/10 backdrop-blur-xl sm:p-8">
            <BookingFlow />
          </div>
          <p className="mt-8 text-center text-[12px] text-mauve/80">
            {BUSINESS.name} is a fictional business created to demonstrate an automated booking and follow-up system.
          </p>
        </div>
      </main>
    </div>
  );
}
