/** @type {import('tailwindcss').Config} */

/** Token helper — keeps `/<alpha-value>` modifiers working against CSS vars. */
const c = (name) => `rgb(var(--vh-${name}) / <alpha-value>)`;

export default {
  darkMode: ['class', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: c('canvas'),
        panel: c('panel'),
        panel2: c('panel-2'),
        line: c('line'),
        lineStrong: c('line-strong'),
        ink: c('ink'),
        muted: c('ink-muted'),
        faint: c('ink-faint'),
        accent: c('accent'),
        accentInk: c('accent-ink'),
        charge: c('charge'),
        solar: c('solar'),
        warn: c('warn'),
        alert: c('alert'),
        // Same hues, taken to a readable contrast. Use these whenever the
        // colour carries *text*; the plain token is for fills.
        accentText: c('accent-text'),
        chargeText: c('charge-text'),
        solarText: c('solar-text'),
        warnText: c('warn-text'),
        alertText: c('alert-text'),
        heroInk: c('hero-ink'),
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        // instrument type scale — labels are small and disciplined, numbers are loud
        legend: ['0.625rem', { lineHeight: '0.875rem', letterSpacing: '0.08em', fontWeight: '600' }],
        micro: ['0.6875rem', { lineHeight: '1rem' }],
        meta: ['0.75rem', { lineHeight: '1.05rem' }],
        body: ['0.8125rem', { lineHeight: '1.2rem' }],
        title: ['0.9375rem', { lineHeight: '1.25rem', letterSpacing: '-0.01em' }],
        screen: ['1.375rem', { lineHeight: '1.65rem', letterSpacing: '-0.02em' }],
        readout: ['1.75rem', { lineHeight: '1.9rem', letterSpacing: '-0.02em' }],
        hero: ['3.75rem', { lineHeight: '1', letterSpacing: '-0.045em' }],
      },
      borderRadius: {
        well: '0.625rem',
        control: '0.875rem',
        panel: '1.125rem',
        hero: '1.5rem',
      },
      boxShadow: {
        sm: 'var(--vh-shadow-sm)',
        panel: 'var(--vh-shadow-panel)',
        lift: 'var(--vh-shadow-lift)',
        hero: 'var(--vh-shadow-hero)',
      },
      transitionTimingFunction: {
        DEFAULT: 'var(--vh-ease)',
        out: 'var(--vh-ease-out)',
      },
      transitionDuration: {
        DEFAULT: 'var(--vh-dur)',
        fast: 'var(--vh-dur-fast)',
        slow: 'var(--vh-dur-slow)',
      },
      keyframes: {
        rise: {
          from: { opacity: '0', transform: 'translate3d(0, 10px, 0)' },
          to: { opacity: '1', transform: 'none' },
        },
        sheetIn: {
          from: { opacity: '0', transform: 'translate3d(0, 16px, 0) scale(0.98)' },
          to: { opacity: '1', transform: 'none' },
        },
        scrimIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        sweep: { to: { transform: 'rotate(360deg)' } },
        blip: {
          '0%, 100%': { opacity: '0.15', transform: 'scale(0.6)' },
          '50%': { opacity: '1', transform: 'scale(1.15)' },
        },
        breathe: { '0%, 100%': { opacity: '1' }, '50%': { opacity: '0.28' } },
        flow: { to: { strokeDashoffset: '-24' } },
        shimmer: { to: { backgroundPosition: '200% 0' } },
      },
      animation: {
        rise: 'rise var(--vh-dur-slow) var(--vh-ease) both',
        sheetIn: 'sheetIn var(--vh-dur) var(--vh-ease-out) both',
        scrimIn: 'scrimIn var(--vh-dur-fast) linear both',
        sweep: 'sweep 3.2s linear infinite',
        blip: 'blip 2.4s ease-in-out infinite',
        breathe: 'breathe 2s ease-in-out infinite',
        flow: 'flow 1.1s linear infinite',
        shimmer: 'shimmer 1.4s linear infinite',
      },
    },
  },
  plugins: [],
};
