import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

export const ratedTheme = defineTheme({
  name: 'rated',
  extends: neutralTheme,
  motion: { tempo: 0.8, character: 'crisp' },
  tokens: {
    '--color-accent': 'var(--rg-accent)',
    '--color-accent-muted': 'color-mix(in srgb, var(--rg-accent) 12%, transparent)',
    '--color-success': 'var(--rg-good)',
    '--color-success-muted': 'var(--rg-good-soft)',
    '--color-on-accent': 'var(--rg-on-accent)',
    '--color-text-accent': 'var(--rg-accent)',
    '--color-icon-accent': 'var(--rg-accent)',
    '--color-background-body': 'var(--rg-bg)',
    '--color-background-surface': 'var(--rg-surface)',
    '--color-background-card': 'var(--rg-surface-2)',
    '--color-background-popover': 'var(--rg-surface-2)',
    '--color-background-inverted': 'var(--rg-n-700)',
    '--color-text-primary': 'var(--rg-text)',
    '--color-text-secondary': 'var(--rg-text-2)',
    '--color-border': 'var(--rg-border)',
    '--color-border-emphasized': 'var(--rg-border-strong)',
    '--font-family-body': '"Space Grotesk", system-ui, sans-serif',
    '--font-family-heading': '"Space Grotesk", system-ui, sans-serif',
    '--font-family-code': '"JetBrains Mono", monospace',
  },
  components: {
    tab: {
      base: {
        color: 'var(--rg-text-2)',
        fontWeight: '600',
      },
      selected: {
        color: 'var(--rg-text)',
      },
    },
    'tab-indicator': {
      base: {
        backgroundColor: 'var(--rg-accent)',
      },
    },
    'segmented-control': {
      base: {
        backgroundColor: 'var(--rg-n-950)',
        border: '1px solid var(--rg-border)',
        borderRadius: '10px',
      },
    },
    'segmented-control-item': {
      base: {
        color: 'var(--rg-text-2)',
        fontFamily: 'var(--rg-font-mono)',
        fontSize: '11px',
        fontWeight: '600',
        borderRadius: '7px',
      },
      selected: {
        backgroundColor: 'var(--rg-accent)',
        color: 'var(--rg-on-accent)',
      },
    },
    switch: {
      base: {
        backgroundColor: 'var(--rg-n-700)',
        border: '1px solid var(--rg-border-strong)',
      },
      checked: {
        backgroundColor: 'var(--rg-accent)',
        borderColor: 'var(--rg-accent)',
      },
    },
    'switch-thumb': {
      base: {
        backgroundColor: 'var(--rg-n-100)',
      },
      checked: {
        backgroundColor: 'var(--rg-on-accent)',
      },
    },
    tooltip: {
      base: {
        backgroundColor: 'var(--rg-surface-2)',
        color: 'var(--rg-text)',
        border: '1px solid var(--rg-border-strong)',
        borderRadius: '8px',
        fontSize: '12px',
      },
    },
    kbd: {
      base: {
        backgroundColor: 'var(--rg-n-900)',
        color: 'var(--rg-text-2)',
        border: '1px solid var(--rg-border-strong)',
        borderRadius: '5px',
        fontFamily: 'var(--rg-font-mono)',
        fontSize: '11px',
        fontWeight: '600',
      },
    },
  },
});
