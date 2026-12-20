/**
 * Landing page sections, in the agreed order:
 * hero → showcase → how it works → live stock → features → roles → what changes → call to action → footer.
 * All wording is Vednan's own; numbers are sample data.
 */
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  BarChart3,
  Check,
  ClipboardCheck,
  FileSpreadsheet,
  HandCoins,
  KeyRound,
  Landmark,
  LockKeyhole,
  PackageCheck,
  Pill,
  ShieldCheck,
  Stethoscope,
  Wallet,
} from 'lucide-react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ease, landing } from '../../lib/motion.ts';
import { Chip, Eyebrow } from '../ui/Chip.tsx';
import { CountUp } from '../ui/CountUp.tsx';
import { LogoMark } from '../ui/Logo.tsx';
import { Reveal } from '../ui/Reveal.tsx';

function SectionHeading({ eyebrow, title, accent, children }: { eyebrow: string; title: string; accent?: string; children?: ReactNode }) {
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-3 text-4xl leading-[1.05] font-semibold tracking-[-0.03em] md:text-5xl">
        {title} {accent && <span className="font-serif font-normal italic">{accent}</span>}
      </h2>
      {children && <p className="text-muted mt-4 text-lg">{children}</p>}
    </Reveal>
  );
}

/* ---------- Hero ---------- */

export function Hero() {
  const reduce = useReducedMotion();
  const item = (i: number) => ({
    initial: reduce ? false : { opacity: 0, y: landing.rise },
    animate: { opacity: 1, y: 0 },
    transition: { duration: landing.duration, ease, delay: 0.1 + i * 0.08 },
  });
  return (
    <section className="relative px-4 pt-36 pb-16 text-center md:pt-44">
      {/* Faint hairlines at the page edges */}
      <div aria-hidden className="border-base-300 pointer-events-none absolute inset-y-0 hidden md:block left-[max(1rem,calc(50%-38rem))] border-l" />
      <div aria-hidden className="border-base-300 pointer-events-none absolute inset-y-0 hidden md:block right-[max(1rem,calc(50%-38rem))] border-r" />
      <motion.div {...item(0)}>
        <Chip>
          <span className="bg-success size-1.5 rounded-full" /> Vednan Medical Centre
        </Chip>
      </motion.div>
      <motion.h1 {...item(1)} className="mx-auto mt-6 max-w-4xl text-5xl leading-[0.98] text-balance font-semibold tracking-[-0.035em] sm:text-6xl md:text-7xl">
        Every medicine and every cedi,
        <span className="block font-serif font-normal tracking-[-0.02em] italic">accounted for.</span>
      </motion.h1>
      <motion.p {...item(2)} className="text-muted mx-auto mt-6 max-w-xl text-lg">
        One place to receive stock, issue it earliest-expiry-first, pay suppliers by cheque, MoMo or cash, and see where the money went.
      </motion.p>
      <motion.div {...item(3)} className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/sign-in" className="btn btn-primary rounded-full px-6">
          Sign in <ArrowRight className="size-4" />
        </Link>
        <a href="#how-it-works" className="btn btn-secondary rounded-full px-6">
          See how it works
        </a>
      </motion.div>
      <motion.p {...item(4)} className="text-muted mt-4 text-sm">
        <Check className="text-success mr-1.5 inline size-4 align-[-3px]" />
        Built for Vednan’s store, pharmacy and accounts teams
      </motion.p>
    </section>
  );
}

/* ---------- Showcase: artwork band with the dashboard floating on top ---------- */

export function Showcase() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const drift = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [40, -40]);
  const steps = ['01 Receive', '02 Issue', '03 Pay'];
  return (
    <section ref={ref} className="px-4 pb-24">
      <Reveal className="mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-center gap-2 md:gap-3">
        {steps.map((s) => (
          <Chip key={s} tone="soft">
            {s}
          </Chip>
        ))}
        <span className="bg-base-300 hidden h-px w-10 sm:block" />
        <LogoMark className="size-7" />
        <span className="bg-base-300 hidden h-px w-10 sm:block" />
        <Chip tone="solid">
          <ShieldCheck className="size-3" /> Audit ready
        </Chip>
      </Reveal>
      {/* Hero photo. To change it, replace frontend/public/images/landing/hero-mountains.webp (same name). */}
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[28px] shadow-[0_30px_80px_-40px_rgba(42,38,34,0.45)]">
        <motion.img
          src="/images/landing/hero-mountains.webp"
          alt="Colourful mountain valley"
          style={{ y: drift, scale: 1.12 }}
          className="aspect-[2/1] w-full object-cover"
          draggable={false}
        />
      </div>
    </section>
  );
}

/* ---------- How it works ---------- */

const STEPS = [
  {
    icon: ArrowDownToLine,
    title: 'Receive',
    text: 'Enter the supplier invoice line by line with batch number and expiry. Stock goes up and the spend is recorded in one step.',
  },
  {
    icon: ArrowUpFromLine,
    title: 'Issue',
    text: 'Send stock to a ward, the OPD counter or a patient. The system picks the batch that expires first and never issues expired stock.',
  },
  {
    icon: HandCoins,
    title: 'Pay',
    text: 'Pay by cheque, MoMo, cash or transfer, in full or in parts. Pending cheques are tracked until they clear.',
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-28 px-4 py-24">
      <SectionHeading eyebrow="How it works" title="Three steps," accent="no guesswork.">
        The same three things the store and accounts teams already do, with the counting and checking done for them.
      </SectionHeading>
      <div className="mx-auto mt-14 grid max-w-5xl gap-5 md:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, text }, i) => (
          <Reveal key={title} delay={i * landing.stagger} className="card border-base-300 bg-base-200/60 border">
            <div className="card-body">
              <div className="flex items-center justify-between">
                <span className="text-muted font-mono text-xs tracking-widest">0{i + 1}</span>
                <span className="border-base-300 grid size-10 place-items-center rounded-full border">
                  <Icon className="size-5" strokeWidth={1.5} />
                </span>
              </div>
              <h3 className="mt-6 text-2xl font-semibold">{title}</h3>
              <p className="text-muted">{text}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------- Live stock panel ---------- */

const LIVE = [
  { label: 'Products', value: 35 },
  { label: 'Batches on shelf', value: 118 },
  { label: 'Below reorder', value: 6 },
  { label: 'Expiring in 30 days', value: 3 },
];

export function LiveStock() {
  return (
    <section className="px-4 py-12">
      <Reveal className="bg-neutral text-neutral-content mx-auto grid max-w-6xl gap-10 rounded-[28px] p-8 md:grid-cols-[1fr_1.4fr] md:p-12">
        <div>
          <p className="font-mono text-[11px] tracking-[0.2em] uppercase opacity-70">Live stock</p>
          <h2 className="mt-3 text-4xl leading-tight font-semibold tracking-tight">
            Always know what’s <span className="font-serif font-normal italic">on the shelf.</span>
          </h2>
          <p className="mt-4 opacity-75">Stock is counted from every receipt, issue and adjustment, so the numbers are never typed in and never drift. Sample figures shown.</p>
        </div>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-white/10">
          {LIVE.map((s) => (
            <div key={s.label} className="bg-neutral p-6">
              <p className="font-mono text-[11px] tracking-wider uppercase opacity-60">{s.label}</p>
              <p className="font-display mt-2 text-4xl font-semibold">
                <CountUp value={s.value} />
              </p>
            </div>
          ))}
          <div className="bg-neutral col-span-2 p-6">
            <p className="font-mono text-[11px] tracking-wider uppercase opacity-60">Stock value</p>
            <p className="font-display mt-2 text-4xl font-semibold">
              GH₵ <CountUp value={48210} />
            </p>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ---------- Three alternating feature blocks ---------- */

const FEATURES = [
  {
    eyebrow: 'Stock and expiry',
    title: 'Expiry dates you never have to remember.',
    points: ['Every delivery stored as a batch with its expiry', 'Earliest-expiry-first issuing, expired stock blocked', 'Alerts at 30, 60 and 90 days, and when stock runs low', 'Stock counts with variance and manager approval'],
    icon: Pill,
    visual: (
      <ul className="space-y-3">
        {[
          ['Artesunate 60 mg', 'ART2291', '7 days', 'badge-warning'],
          ['Paracetamol 500 mg', 'PAR7710', '20 days', 'badge-warning'],
          ['Hydrocortisone 100 mg', 'HYD0412', 'Expired', 'badge-error'],
          ['Amoxicillin 500 mg', 'AMO5530', '11 months', 'badge-success'],
        ].map(([n, b, d, t]) => (
          <li key={b} className="border-base-300 bg-base-100 flex items-center justify-between rounded-xl border px-4 py-3 text-sm">
            <span>
              <span className="block font-medium">{n}</span>
              <span className="text-muted font-mono text-[11px]">Batch {b}</span>
            </span>
            <span className={`badge badge-soft ${t}`}>{d}</span>
          </li>
        ))}
      </ul>
    ),
  },
  {
    eyebrow: 'Purchases, payments and cheques',
    title: 'Every cedi traced from invoice to bank.',
    points: ['Medication, general and services registers, like today', 'Part-payments and an outstanding balance per supplier', 'Cheques tracked from pending to cleared (or bounced)', 'MoMo references and bank details kept with each payment'],
    icon: Wallet,
    visual: (
      <div className="space-y-3 text-sm">
        {[
          ['Cheque 104231 · GCB', 'GH₵ 1,240.00', 'Pending', 'badge-warning'],
          ['MoMo MP58113902', 'GH₵ 400.00', 'Cleared', 'badge-success'],
          ['Cheque 104228 · Stanbic', 'GH₵ 929.00', 'Pending', 'badge-warning'],
          ['Cash', 'GH₵ 150.00', 'Cleared', 'badge-success'],
        ].map(([r, a, s, t]) => (
          <div key={r} className="border-base-300 bg-base-100 grid grid-cols-[1fr_auto_auto] items-center gap-3 rounded-xl border px-4 py-3">
            <span className="truncate">{r}</span>
            <span className="font-medium tabular-nums">{a}</span>
            <span className={`badge badge-soft ${t}`}>{s}</span>
          </div>
        ))}
      </div>
    ),
  },
  {
    eyebrow: 'Reports and analytics',
    title: 'Answers for the monthly meeting in one click.',
    points: ['Spend by month, register and supplier', 'Stock valuation and expiry losses', 'Excel and PDF exports with the clinic header', 'A full audit trail of who changed what, and when'],
    icon: BarChart3,
    visual: (
      <div className="border-base-300 bg-base-100 rounded-xl border p-5">
        <p className="text-muted font-mono text-[10px] tracking-wider uppercase">Spend by supplier · last 12 months</p>
        <div className="mt-4 space-y-3">
          {[
            ['Adom Pharma', 92],
            ['Nkabom Medical', 74],
            ['Asafo Healthcare', 58],
            ['Volta Medics', 41],
            ['Sunrise Surgicals', 23],
          ].map(([n, w], i) => (
            <div key={n} className="text-sm">
              <div className="flex justify-between">
                <span>{n}</span>
                <span className="text-muted tabular-nums">{w}%</span>
              </div>
              <div className="bg-chart-track mt-1 h-2 rounded-full">
                <div className="h-2 rounded-full" style={{ width: `${w}%`, background: `color-mix(in oklab, var(--color-chart-brown) ${100 - i * 15}%, var(--color-chart-peach))` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
  },
];

export function Features() {
  return (
    <section id="features" className="scroll-mt-28 px-4 py-24">
      <SectionHeading eyebrow="Features" title="Built around how" accent="the clinic works." />
      <div className="mx-auto mt-16 max-w-6xl space-y-20">
        {FEATURES.map((f, i) => (
          <div key={f.eyebrow} className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
            <Reveal className={i % 2 ? 'md:order-2' : ''}>
              <Eyebrow>{f.eyebrow}</Eyebrow>
              <h3 className="mt-3 text-3xl leading-tight font-semibold tracking-tight md:text-4xl">{f.title}</h3>
              <ul className="mt-6 space-y-3">
                {f.points.map((p) => (
                  <li key={p} className="flex gap-3">
                    <span className="bg-primary/40 mt-0.5 grid size-5 shrink-0 place-items-center rounded-full">
                      <Check className="size-3" strokeWidth={2.5} />
                    </span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={0.1} className="bg-base-200 border-base-300 rounded-[24px] border p-6 md:p-8">
              {f.visual}
            </Reveal>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- Roles (in place of pricing cards) ---------- */

const ROLES = [
  {
    name: 'Storekeeper',
    icon: PackageCheck,
    blurb: 'Keeps the shelves right.',
    can: ['Receive invoices into stock', 'Issue and transfer stock', 'Run stock counts', 'Request adjustments for damaged or expired stock'],
  },
  {
    name: 'Accounts',
    icon: Landmark,
    blurb: 'Keeps the books right.',
    can: ['Record payments: cheque, MoMo, cash, transfer', 'Mark cheques cleared or bounced', 'Record services and allowances', 'Export spend and payment reports'],
    featured: true,
  },
  {
    name: 'Manager & Admin',
    icon: ClipboardCheck,
    blurb: 'Sees everything, approves the rest.',
    can: ['Approve adjustments and stock counts', 'Void records with a written reason', 'Read the full audit log', 'Admin: users, roles, settings and backups'],
  },
];

export function Roles() {
  return (
    <section id="roles" className="scroll-mt-28 px-4 py-24">
      <SectionHeading eyebrow="Roles" title="Everyone sees" accent="what they need.">
        Five roles keep the people who spend money apart from the people who approve it. A Viewer role gives read-only access.
      </SectionHeading>
      <div className="mx-auto mt-14 grid max-w-6xl gap-5 md:grid-cols-3">
        {ROLES.map((r, i) => (
          <Reveal key={r.name} delay={i * landing.stagger} className={`card border ${r.featured ? 'bg-neutral text-neutral-content border-neutral' : 'border-base-300 bg-base-200/60'}`}>
            <div className="card-body gap-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-semibold">{r.name}</h3>
                <r.icon className="size-5 opacity-80" strokeWidth={1.5} />
              </div>
              <p className={r.featured ? 'opacity-75' : 'text-muted'}>{r.blurb}</p>
              <div className={`h-px ${r.featured ? 'bg-white/15' : 'bg-base-300'}`} />
              <ul className="space-y-2.5 text-sm">
                {r.can.map((c) => (
                  <li key={c} className="flex gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------- What changes (in place of testimonials) ---------- */

const CHANGES = [
  { team: 'Store', icon: PackageCheck, text: 'Stock on hand is always current, per batch and per location.', result: 'Stock checks: minutes, not hours' },
  { team: 'Pharmacy', icon: Stethoscope, text: 'The oldest safe batch is picked for every issue, automatically.', result: 'Expired stock issued: never' },
  { team: 'Accounts', icon: Wallet, text: 'Each invoice shows what is paid, pending and still owed.', result: 'Supplier balances: always up to date' },
  { team: 'Management', icon: BarChart3, text: 'Spend, stock value and losses on one dashboard.', result: 'Monthly reports: one click' },
  { team: 'Audit', icon: FileSpreadsheet, text: 'Every change keeps the old and new values, and who made it.', result: 'Audit trail: complete and untouchable' },
  { team: 'IT', icon: KeyRound, text: 'Two-step sign-in, approved devices and nightly backups.', result: 'Lost laptop risk: contained' },
];

export function WhatChanges() {
  return (
    <section id="security" className="scroll-mt-28 px-4 py-24">
      <SectionHeading eyebrow="What changes" title="Less counting," accent="more certainty." />
      <div className="mx-auto mt-14 grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {CHANGES.map((c, i) => (
          <Reveal key={c.team} delay={(i % 3) * landing.stagger} className="card border-base-300 bg-base-200/60 border">
            <div className="card-body">
              <div className="flex items-center gap-3">
                <span className="border-base-300 grid size-9 place-items-center rounded-full border">
                  <c.icon className="size-4" strokeWidth={1.5} />
                </span>
                <span className="font-mono text-xs tracking-widest uppercase">{c.team}</span>
              </div>
              <p className="mt-3">{c.text}</p>
              <p className="text-accent mt-auto pt-4 text-sm font-semibold">{c.result}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------- Final call to action ---------- */

export function FinalCta() {
  return (
    <section className="px-4 py-24">
      <Reveal className="border-base-300 bg-base-200 relative mx-auto max-w-5xl overflow-hidden rounded-[28px] border px-6 py-16 text-center">
        <h2 className="text-4xl font-semibold tracking-tight md:text-5xl">
          Ready for today’s <span className="font-serif font-normal italic">stock check?</span>
        </h2>
        <p className="text-muted mx-auto mt-4 max-w-md">Sign in with your username and PIN, or your password and authenticator code.</p>
        <Link to="/sign-in" className="btn btn-primary mt-8 rounded-full px-8">
          Sign in <ArrowRight className="size-4" />
        </Link>
      </Reveal>
    </section>
  );
}

/* ---------- Footer ---------- */

export function Footer() {
  return (
    <footer className="bg-neutral text-neutral-content px-4 pt-14 pb-8">
      <div className="mx-auto grid max-w-6xl gap-8 md:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
              <rect width="32" height="32" rx="8" fill="currentColor" opacity="0.12" />
              <path d="M9 9.5h3.2L16 20.4l3.8-10.9H23L17.6 24h-3.2z" fill="currentColor" />
            </svg>
            <span className="font-display text-lg font-semibold">Vednan Medical Centre</span>
          </div>
          <p className="mt-3 max-w-sm text-sm opacity-70">Inventory, purchases and payments system for staff of Vednan Medical Centre, Accra, Ghana.</p>
        </div>
        <div className="text-sm">
          <p className="font-mono text-[11px] tracking-widest uppercase opacity-60">Support</p>
          <p className="mt-3 opacity-80">Ask your administrator to reset a PIN or unlock an account.</p>
        </div>
        <div className="text-sm">
          <p className="font-mono text-[11px] tracking-widest uppercase opacity-60">Staff</p>
          <Link to="/sign-in" className="link mt-3 inline-block opacity-90">
            Sign in
          </Link>
        </div>
      </div>
      <div className="mx-auto mt-12 flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs opacity-70">
        <span>© {new Date().getFullYear()} Vednan Medical Centre</span>
        <span className="flex items-center gap-2">
          <LockKeyhole className="size-3.5" /> Encrypted · Two-step sign-in · Backed up nightly
        </span>
      </div>
    </footer>
  );
}
