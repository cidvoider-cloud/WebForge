/**
 * WebForge v2 — React Sandbox Library Adapter & Verified Slot Component Catalog
 *
 * Implements R1 ("The model chooses and fills; the harness assembles"):
 *   - Copies verified library components verbatim into `src/components/ui/<slug>.jsx`
 *   - Marks copied library components, theme tokens, and harness entry files as `lockedPaths`
 *   - Stamps `data-wf-component="<marker>"` and `data-wf-component-id="<id>"` on every section
 *   - Reads all copy cleanly from `src/data/site-content.json` so weak (`low`) models
 *     write ZERO JSX while still producing full multi-section interactive apps.
 */

import { getThemePreset, renderThemeTokensCss } from './theme-presets.mjs';

export const SITE_CONTENT_DATA_PATH = 'src/data/site-content.json';
export const THEME_TOKENS_CSS_PATH = 'src/styles/ui-tokens.css';

function toSafeSlug(id = '') {
  return String(id || 'section')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'section';
}

function toPascalIdentifier(raw = '') {
  const cleaned = String(raw || 'Section')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return /^[A-Z]/.test(cleaned) ? cleaned : `Comp${cleaned || 'Section'}`;
}

/**
 * Built-in verified React slot components using strictly semantic `--wf-*` tokens.
 * External verified library components (Watermelon UI, Kokonut UI, shadcn/ui, etc.)
 * can be merged into the same catalog array and copied verbatim into `lockedPaths`.
 */
export const DEFAULT_REACT_SLOT_CATALOG = Object.freeze([
  {
    id: 'wf-navbar-clean',
    slot: 'navbar',
    name: 'Clean Sticky Navbar',
    summary: 'Sticky header with brand mark, navigation links, primary CTA, and mobile menu toggle.',
    framework: 'react',
    dependencies: ['lucide-react'],
    defaultSlotPayload: {
      brandName: 'Kinetix Cloud',
      links: [
        { label: 'Features', href: '#features' },
        { label: 'Pricing', href: '#pricing' },
        { label: 'FAQ', href: '#faq' },
      ],
      ctaLabel: 'Get Started',
      ctaHref: '#cta',
    },
    code: `import React, { useState } from 'react';
import { Menu, X, Layers } from 'lucide-react';

export default function WfNavbarClean({ data = {}, marker = 'wf-sec-navbar', componentId = 'wf-navbar-clean' }) {
  const [open, setOpen] = useState(false);
  const links = Array.isArray(data.links) ? data.links : [];
  return (
    <header
      data-wf-component={marker}
      data-wf-component-id={componentId}
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{ backgroundColor: 'var(--wf-bg)', borderColor: 'var(--wf-border)' }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <a href="#top" className="flex items-center gap-2 font-semibold tracking-tight" style={{ color: 'var(--wf-text)' }}>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: 'var(--wf-accent)', color: 'var(--wf-accent-fg)' }}>
            <Layers className="h-4 w-4" />
          </span>
          <span>{data.brandName || 'WebForge App'}</span>
        </a>
        <nav className="hidden items-center gap-6 md:flex">
          {links.map((link, idx) => (
            <a key={idx} href={link.href || '#'} className="text-sm font-medium transition-opacity hover:opacity-80" style={{ color: 'var(--wf-text-muted)' }}>
              {link.label}
            </a>
          ))}
          <a
            href={data.ctaHref || '#cta'}
            className="rounded-lg px-4 py-2 text-sm font-semibold transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--wf-accent)', color: 'var(--wf-accent-fg)' }}
          >
            {data.ctaLabel || 'Get Started'}
          </a>
        </nav>
        <button
          type="button"
          aria-label="Toggle menu"
          onClick={() => setOpen(!open)}
          className="inline-flex items-center justify-center rounded-lg border p-2 md:hidden"
          style={{ borderColor: 'var(--wf-border)', color: 'var(--wf-text)' }}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div className="border-t px-4 py-4 md:hidden" style={{ borderColor: 'var(--wf-border)', backgroundColor: 'var(--wf-surface)' }}>
          <div className="flex flex-col gap-3">
            {links.map((link, idx) => (
              <a key={idx} href={link.href || '#'} onClick={() => setOpen(false)} className="text-sm font-medium" style={{ color: 'var(--wf-text)' }}>
                {link.label}
              </a>
            ))}
            <a
              href={data.ctaHref || '#cta'}
              onClick={() => setOpen(false)}
              className="mt-1 rounded-lg px-4 py-2 text-center text-sm font-semibold"
              style={{ backgroundColor: 'var(--wf-accent)', color: 'var(--wf-accent-fg)' }}
            >
              {data.ctaLabel || 'Get Started'}
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
`,
  },
  {
    id: 'wf-hero-split',
    slot: 'hero',
    name: 'Split Flagship Hero',
    summary: 'High-impact hero with eyebrow, headline, subcopy, primary/secondary CTAs, and live stat highlights.',
    framework: 'react',
    dependencies: ['lucide-react'],
    defaultSlotPayload: {
      eyebrow: 'Edge Workflow Platform',
      headline: 'Deploy global workflows in under 200ms',
      subheadline: 'Ship resilient services with zero-config routing, deterministic rollbacks, and real-time telemetry.',
      primaryCta: 'Start Building',
      secondaryCta: 'View Architecture',
      metrics: [
        { label: 'Median Latency', value: '38ms' },
        { label: 'Global Regions', value: '42' },
        { label: 'Uptime SLA', value: '99.99%' },
      ],
    },
    code: `import React from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';

export default function WfHeroSplit({ data = {}, marker = 'wf-sec-hero', componentId = 'wf-hero-split' }) {
  const metrics = Array.isArray(data.metrics) ? data.metrics : [];
  return (
    <section
      id="top"
      data-wf-component={marker}
      data-wf-component-id={componentId}
      className="border-b py-16 sm:py-24"
      style={{ backgroundColor: 'var(--wf-bg)', borderColor: 'var(--wf-border)' }}
    >
      <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
        <div className="space-y-6 lg:col-span-7">
          <p className="inline-flex items-center gap-2 rounded-md border px-3 py-1 text-xs font-semibold uppercase tracking-wider" style={{ borderColor: 'var(--wf-border)', backgroundColor: 'var(--wf-surface)', color: 'var(--wf-accent)' }}>
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{data.eyebrow || 'Platform'}</span>
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl" style={{ color: 'var(--wf-text)' }}>
            {data.headline || 'Build faster with verified architecture'}
          </h1>
          <p className="max-w-2xl text-base leading-relaxed sm:text-lg" style={{ color: 'var(--wf-text-muted)' }}>
            {data.subheadline || 'Production-ready sections assembled cleanly with guaranteed contrast and reliability.'}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <a
              href="#pricing"
              className="inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--wf-accent)', color: 'var(--wf-accent-fg)' }}
            >
              <span>{data.primaryCta || 'Get Started'}</span>
              <ArrowRight className="h-4 w-4" />
            </a>
            <a
              href="#features"
              className="inline-flex items-center gap-2 rounded-lg border px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-80"
              style={{ borderColor: 'var(--wf-border)', backgroundColor: 'var(--wf-surface)', color: 'var(--wf-text)' }}
            >
              {data.secondaryCta || 'Explore Features'}
            </a>
          </div>
        </div>
        <div className="lg:col-span-5">
          <div className="rounded-xl border p-6" style={{ backgroundColor: 'var(--wf-surface)', borderColor: 'var(--wf-border)' }}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-1">
              {metrics.map((m, idx) => (
                <div key={idx} className="rounded-lg border p-4" style={{ backgroundColor: 'var(--wf-surface-elevated)', borderColor: 'var(--wf-border)' }}>
                  <div className="text-2xl font-bold tracking-tight" style={{ color: 'var(--wf-text)' }}>{m.value}</div>
                  <div className="mt-1 text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--wf-text-muted)' }}>{m.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
`,
  },
  {
    id: 'wf-features-bento',
    slot: 'features',
    name: '3-Column Features Grid',
    summary: 'Structured capability grid with section heading, subtitle, and scannable feature cards.',
    framework: 'react',
    dependencies: ['lucide-react'],
    defaultSlotPayload: {
      title: 'Engineered for reliability at scale',
      subtitle: 'Every capability is built to eliminate configuration drift and keep deployments predictable.',
      items: [
        { title: 'Instant Edge Routing', description: 'Route traffic to the nearest healthy region automatically.' },
        { title: 'Atomic Rollbacks', description: 'Promote verified builds only and revert in one click.' },
        { title: 'Zero-Config Telemetry', description: 'Inspect latency, error budgets, and live traces out of the box.' },
      ],
    },
    code: `import React from 'react';
import { Zap, ShieldCheck, Activity } from 'lucide-react';

const ICONS = [Zap, ShieldCheck, Activity];

export default function WfFeaturesBento({ data = {}, marker = 'wf-sec-features', componentId = 'wf-features-bento' }) {
  const items = Array.isArray(data.items) ? data.items : [];
  return (
    <section
      id="features"
      data-wf-component={marker}
      data-wf-component-id={componentId}
      className="border-b py-16 sm:py-20"
      style={{ backgroundColor: 'var(--wf-bg)', borderColor: 'var(--wf-border)' }}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl space-y-3">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: 'var(--wf-text)' }}>
            {data.title || 'Core Capabilities'}
          </h2>
          <p className="text-base leading-relaxed" style={{ color: 'var(--wf-text-muted)' }}>
            {data.subtitle || 'Designed for speed, clarity, and predictable operations.'}
          </p>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {items.map((item, idx) => {
            const Icon = ICONS[idx % ICONS.length];
            return (
              <div key={idx} className="rounded-xl border p-6" style={{ backgroundColor: 'var(--wf-surface)', borderColor: 'var(--wf-border)' }}>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg" style={{ backgroundColor: 'var(--wf-surface-elevated)', color: 'var(--wf-accent)' }}>
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold" style={{ color: 'var(--wf-text)' }}>{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--wf-text-muted)' }}>{item.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
`,
  },
  {
    id: 'wf-pricing-3tier',
    slot: 'pricing',
    name: '3-Tier Interactive Pricing',
    summary: 'Pricing comparison with monthly/annual toggle, highlighted plan, and feature checklists.',
    framework: 'react',
    dependencies: ['lucide-react'],
    defaultSlotPayload: {
      title: 'Predictable pricing for every stage',
      subtitle: 'Start free and scale effortlessly as traffic grows.',
      tiers: [
        { name: 'Starter', monthlyPrice: '$0', annualPrice: '$0', description: 'For prototypes and hobby projects.', features: ['3 edge regions', 'Community support', 'Atomic rollbacks'], highlighted: false },
        { name: 'Pro', monthlyPrice: '$29', annualPrice: '$24', description: 'For growing engineering teams.', features: ['All 42 regions', 'Priority support', 'Custom domains & SLA'], highlighted: true },
        { name: 'Enterprise', monthlyPrice: '$149', annualPrice: '$119', description: 'Dedicated isolation and compliance.', features: ['Dedicated clusters', 'SOC 2 reports', '24/7 engineering line'], highlighted: false },
      ],
    },
    code: `import React, { useState } from 'react';
import { Check } from 'lucide-react';

export default function WfPricing3Tier({ data = {}, marker = 'wf-sec-pricing', componentId = 'wf-pricing-3tier' }) {
  const [annual, setAnnual] = useState(true);
  const tiers = Array.isArray(data.tiers) ? data.tiers : [];
  return (
    <section
      id="pricing"
      data-wf-component={marker}
      data-wf-component-id={componentId}
      className="border-b py-16 sm:py-20"
      style={{ backgroundColor: 'var(--wf-bg)', borderColor: 'var(--wf-border)' }}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-xl space-y-2">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: 'var(--wf-text)' }}>{data.title || 'Pricing'}</h2>
            <p className="text-base" style={{ color: 'var(--wf-text-muted)' }}>{data.subtitle || 'Transparent plans with no surprises.'}</p>
          </div>
          <div className="inline-flex self-start rounded-lg border p-1" style={{ borderColor: 'var(--wf-border)', backgroundColor: 'var(--wf-surface)' }}>
            <button
              type="button"
              onClick={() => setAnnual(false)}
              className="rounded-md px-3 py-1.5 text-xs font-semibold"
              style={!annual ? { backgroundColor: 'var(--wf-accent)', color: 'var(--wf-accent-fg)' } : { color: 'var(--wf-text-muted)' }}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setAnnual(true)}
              className="rounded-md px-3 py-1.5 text-xs font-semibold"
              style={annual ? { backgroundColor: 'var(--wf-accent)', color: 'var(--wf-accent-fg)' } : { color: 'var(--wf-text-muted)' }}
            >
              Annual
            </button>
          </div>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {tiers.map((tier, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between rounded-xl border p-6"
              style={{
                backgroundColor: tier.highlighted ? 'var(--wf-surface-elevated)' : 'var(--wf-surface)',
                borderColor: tier.highlighted ? 'var(--wf-accent)' : 'var(--wf-border)',
              }}
            >
              <div>
                <h3 className="text-lg font-semibold" style={{ color: 'var(--wf-text)' }}>{tier.name}</h3>
                <p className="mt-1 text-sm" style={{ color: 'var(--wf-text-muted)' }}>{tier.description}</p>
                <div className="mt-5 flex items-baseline gap-1">
                  <span className="text-4xl font-bold tracking-tight" style={{ color: 'var(--wf-text)' }}>
                    {annual ? (tier.annualPrice || tier.monthlyPrice) : tier.monthlyPrice}
                  </span>
                  <span className="text-xs" style={{ color: 'var(--wf-text-muted)' }}>/mo</span>
                </div>
                <ul className="mt-6 space-y-2.5">
                  {(Array.isArray(tier.features) ? tier.features : []).map((feat, fIdx) => (
                    <li key={fIdx} className="flex items-center gap-2 text-sm" style={{ color: 'var(--wf-text)' }}>
                      <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--wf-accent)' }} />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <a
                href="#cta"
                className="mt-8 block rounded-lg px-4 py-2.5 text-center text-sm font-semibold transition-opacity hover:opacity-90"
                style={
                  tier.highlighted
                    ? { backgroundColor: 'var(--wf-accent)', color: 'var(--wf-accent-fg)' }
                    : { border: '1px solid var(--wf-border)', color: 'var(--wf-text)' }
                }
              >
                Choose {tier.name}
              </a>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
`,
  },
  {
    id: 'wf-faq-accordion',
    slot: 'faq',
    name: 'Interactive FAQ Accordion',
    summary: 'Expandable question-and-answer list with keyboard-accessible disclosure buttons.',
    framework: 'react',
    dependencies: ['lucide-react'],
    defaultSlotPayload: {
      title: 'Frequently asked questions',
      items: [
        { question: 'How fast can we deploy our first project?', answer: 'Most teams ship their first production route in under five minutes.' },
        { question: 'Are rollbacks automatic on failed checks?', answer: 'Yes. Unverified deployments never replace the active healthy revision.' },
      ],
    },
    code: `import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export default function WfFaqAccordion({ data = {}, marker = 'wf-sec-faq', componentId = 'wf-faq-accordion' }) {
  const [openIdx, setOpenIdx] = useState(0);
  const items = Array.isArray(data.items) ? data.items : [];
  return (
    <section
      id="faq"
      data-wf-component={marker}
      data-wf-component-id={componentId}
      className="border-b py-16 sm:py-20"
      style={{ backgroundColor: 'var(--wf-bg)', borderColor: 'var(--wf-border)' }}
    >
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <h2 className="text-3xl font-bold tracking-tight" style={{ color: 'var(--wf-text)' }}>{data.title || 'FAQ'}</h2>
        <div className="mt-8 divide-y rounded-xl border" style={{ borderColor: 'var(--wf-border)', backgroundColor: 'var(--wf-surface)' }}>
          {items.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={idx} className="p-5" style={{ borderColor: 'var(--wf-border)' }}>
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                  className="flex w-full items-center justify-between gap-4 text-left font-medium"
                  style={{ color: 'var(--wf-text)' }}
                >
                  <span>{item.question}</span>
                  <ChevronDown className={'h-4 w-4 shrink-0 transition-transform ' + (isOpen ? 'rotate-180' : '')} style={{ color: 'var(--wf-text-muted)' }} />
                </button>
                {isOpen && (
                  <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--wf-text-muted)' }}>{item.answer}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
`,
  },
  {
    id: 'wf-cta-banner',
    slot: 'cta',
    name: 'Conversion CTA Banner',
    summary: 'Focused call-to-action card with interactive email waitlist input and confirmation state.',
    framework: 'react',
    dependencies: ['lucide-react'],
    defaultSlotPayload: {
      headline: 'Ready to launch with confidence?',
      subcopy: 'Join teams shipping verified builds every day.',
      buttonLabel: 'Request Access',
      placeholder: 'you@company.com',
    },
    code: `import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';

export default function WfCtaBanner({ data = {}, marker = 'wf-sec-cta', componentId = 'wf-cta-banner' }) {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  return (
    <section
      id="cta"
      data-wf-component={marker}
      data-wf-component-id={componentId}
      className="py-16 sm:py-20"
      style={{ backgroundColor: 'var(--wf-bg)' }}
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="rounded-2xl border p-8 text-center sm:p-12" style={{ backgroundColor: 'var(--wf-surface)', borderColor: 'var(--wf-border)' }}>
          <h2 className="text-3xl font-bold tracking-tight" style={{ color: 'var(--wf-text)' }}>{data.headline || 'Get started today'}</h2>
          <p className="mx-auto mt-3 max-w-xl text-base" style={{ color: 'var(--wf-text-muted)' }}>{data.subcopy || 'Start building in minutes.'}</p>
          {submitted ? (
            <p className="mt-6 text-sm font-semibold" style={{ color: 'var(--wf-accent)' }}>Thanks — we received {email || 'your request'}.</p>
          ) : (
            <form
              onSubmit={(e) => { e.preventDefault(); setSubmitted(true); }}
              className="mx-auto mt-6 flex max-w-md flex-col gap-3 sm:flex-row"
            >
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={data.placeholder || 'you@company.com'}
                className="flex-1 rounded-lg border px-4 py-2.5 text-sm outline-none"
                style={{ backgroundColor: 'var(--wf-bg)', borderColor: 'var(--wf-border)', color: 'var(--wf-text)' }}
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
                style={{ backgroundColor: 'var(--wf-accent)', color: 'var(--wf-accent-fg)' }}
              >
                <span>{data.buttonLabel || 'Join Now'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
`,
  },
  {
    id: 'wf-footer-clean',
    slot: 'footer',
    name: 'Clean Minimal Footer',
    summary: 'Compact footer with brand summary, copyright line, and secondary links.',
    framework: 'react',
    dependencies: [],
    defaultSlotPayload: {
      brandName: 'Kinetix Cloud',
      copyright: '© 2026 Kinetix Cloud. All rights reserved.',
      links: [
        { label: 'Privacy', href: '#privacy' },
        { label: 'Terms', href: '#terms' },
        { label: 'Status', href: '#status' },
      ],
    },
    code: `import React from 'react';

export default function WfFooterClean({ data = {}, marker = 'wf-sec-footer', componentId = 'wf-footer-clean' }) {
  const links = Array.isArray(data.links) ? data.links : [];
  return (
    <footer
      data-wf-component={marker}
      data-wf-component-id={componentId}
      className="border-t py-10"
      style={{ backgroundColor: 'var(--wf-bg)', borderColor: 'var(--wf-border)' }}
    >
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm sm:flex-row sm:px-6">
        <div style={{ color: 'var(--wf-text-muted)' }}>
          <strong style={{ color: 'var(--wf-text)' }}>{data.brandName || 'WebForge App'}</strong>
          <span className="ml-2">{data.copyright || 'All rights reserved.'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-5">
          {links.map((link, idx) => (
            <a key={idx} href={link.href || '#'} className="transition-opacity hover:opacity-80" style={{ color: 'var(--wf-text-muted)' }}>
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
`,
  },
]);

export function createReactLibraryAdapter({ isPackageAllowed } = {}) {
  const pkgCheck = typeof isPackageAllowed === 'function' ? isPackageAllowed : () => true;

  return {
    supportedFrameworks: ['react', 'jsx', 'tsx', 'html'],
    defaultCatalog: DEFAULT_REACT_SLOT_CATALOG,

    isCompatible(manifest) {
      if (!manifest || typeof manifest !== 'object') return false;
      const fw = String(manifest.framework || 'react').toLowerCase();
      if (!['react', 'jsx', 'tsx', 'html'].includes(fw)) return false;
      const reqDeps = Array.isArray(manifest.dependencies)
        ? manifest.dependencies
        : (Array.isArray(manifest.packages) ? manifest.packages : []);
      return reqDeps.every((dep) => pkgCheck(dep));
    },

    /**
     * Deterministically copies verified library components verbatim into `src/components/ui/`,
     * emits scoped theme tokens, initializes `src/data/site-content.json`, generates `src/App.jsx`,
     * and returns `lockedPaths` + `expectedMarkers`.
     */
    assembleFromPlan(plan = {}, catalog = DEFAULT_REACT_SLOT_CATALOG, slotPayloads = {}, themePresetId = '') {
      const files = {};
      const lockedPaths = [];
      const expectedMarkers = [];

      const catalogList = Array.isArray(catalog) && catalog.length > 0 ? catalog : DEFAULT_REACT_SLOT_CATALOG;
      const catalogById = new Map(catalogList.map((c) => [c.id, c]));

      const preset = getThemePreset(themePresetId || plan?.themePresetId);
      files[THEME_TOKENS_CSS_PATH] = renderThemeTokensCss(preset.id);
      lockedPaths.push(THEME_TOKENS_CSS_PATH);

      files['src/index.css'] = `@import "tailwindcss";\n@import "./styles/ui-tokens.css";\n`;
      lockedPaths.push('src/index.css');

      const importLines = [];
      const renderLines = [];
      const contentJson = {};

      const sections = Array.isArray(plan?.sections) ? plan.sections : [];
      const copiedByComponentId = new Map();

      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        const comp = catalogById.get(sec.componentId);
        if (!comp || typeof comp.code !== 'string') continue;

        const marker = sec.marker || `wf-sec-${sec.slot || i + 1}`;
        expectedMarkers.push(marker);

        let entry = copiedByComponentId.get(comp.id);
        if (!entry) {
          const slug = toSafeSlug(comp.id);
          const ext = comp.framework === 'tsx' || /\.tsx$/i.test(comp.targetPath || '') ? '.tsx' : '.jsx';
          const targetPath = comp.targetPath || `src/components/ui/${slug}${ext}`;
          const ident = toPascalIdentifier(comp.id);
          // Verbatim copy of verified component source
          files[targetPath] = comp.code;
          lockedPaths.push(targetPath);
          const relImport = `./${targetPath.replace(/^src\//, '')}`;
          importLines.push(`import ${ident} from '${relImport}';`);
          entry = { ident, targetPath, wrapsExternal: Boolean(comp.wrapExternal) };
          copiedByComponentId.set(comp.id, entry);
        }

        contentJson[marker] = slotPayloads[marker] ?? comp.defaultSlotPayload ?? {};

        if (entry.wrapsExternal) {
          renderLines.push(
            `      <section data-wf-component="${marker}" data-wf-component-id="${comp.id}"><${entry.ident} data={siteContent[${JSON.stringify(marker)}]} /></section>`
          );
        } else {
          renderLines.push(
            `      <${entry.ident} data={siteContent[${JSON.stringify(marker)}]} marker=${JSON.stringify(marker)} componentId=${JSON.stringify(comp.id)} />`
          );
        }
      }

      // Optional custom sections for medium/high tiers (stubs created unlocked so FILL can populate them)
      const customSections = Array.isArray(plan?.customSections) ? plan.customSections : [];
      for (let i = 0; i < customSections.length; i++) {
        const cs = customSections[i];
        const filePath = cs.filePath && cs.filePath.startsWith('src/')
          ? cs.filePath
          : `src/components/custom/${toSafeSlug(cs.id || `custom-${i + 1}`)}.jsx`;
        const ident = toPascalIdentifier(`Custom_${cs.id || i + 1}`);
        const marker = cs.marker || `wf-sec-custom-${i + 1}`;
        expectedMarkers.push(marker);

        if (!files[filePath]) {
          files[filePath] = `import React from 'react';

export default function ${ident}() {
  return (
    <section data-wf-component="${marker}" className="py-12 px-4 sm:px-6" style={{ backgroundColor: 'var(--wf-bg)', color: 'var(--wf-text)' }}>
      <div className="mx-auto max-w-6xl rounded-xl border p-6" style={{ backgroundColor: 'var(--wf-surface)', borderColor: 'var(--wf-border)' }}>
        <h2 className="text-2xl font-semibold">${String(cs.title || 'Custom Section').replace(/[<>&"`${}]/g, '')}</h2>
      </div>
    </section>
  );
}
`;
        }
        const relImport = `./${filePath.replace(/^src\//, '')}`;
        importLines.push(`import ${ident} from '${relImport}';`);
        renderLines.push(`      <${ident} />`);
      }

      files[SITE_CONTENT_DATA_PATH] = JSON.stringify(contentJson, null, 2);

      files['src/App.jsx'] = `import React from 'react';
import siteContent from './data/site-content.json';
${importLines.join('\n')}

export default function App() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--wf-bg)', color: 'var(--wf-text)' }}>
${renderLines.join('\n')}
    </div>
  );
}
`;

      // Lock entry/wiring files in strict slot-assembled mode so weak models cannot break imports
      lockedPaths.push('index.html', 'src/main.jsx');
      if (plan?.mode === 'slot-assembled') {
        lockedPaths.push('src/App.jsx');
      }

      return {
        files,
        lockedPaths: Array.from(new Set(lockedPaths)),
        expectedMarkers,
        themePresetId: preset.id,
        contentDataPath: SITE_CONTENT_DATA_PATH,
        planStackId: plan?.stackId || 'react-sandbox',
      };
    },

    /**
     * Deterministically updates `src/data/site-content.json` inside the candidate buffer.
     */
    applySlotPayloads(candidate, mergedPayloads = {}) {
      const jsonText = JSON.stringify(mergedPayloads, null, 2);
      return candidate.writeFile(SITE_CONTENT_DATA_PATH, jsonText, { systemOverride: true });
    },
  };
}
