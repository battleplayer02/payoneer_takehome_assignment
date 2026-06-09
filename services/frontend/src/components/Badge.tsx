import React from 'react';

type BadgeVariant = 'success' | 'danger' | 'warning' | 'primary' | 'default';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
}

const VARIANT_STYLES: Record<BadgeVariant, React.CSSProperties> = {
  success: { background: 'var(--color-success-light)', color: 'var(--color-success)', border: '1px solid rgba(34,197,94,0.3)' },
  danger: { background: 'var(--color-danger-light)', color: 'var(--color-danger)', border: '1px solid rgba(239,68,68,0.3)' },
  warning: { background: 'var(--color-warning-light)', color: 'var(--color-warning)', border: '1px solid rgba(245,158,11,0.3)' },
  primary: { background: 'var(--color-primary-light)', color: 'var(--color-primary)', border: '1px solid rgba(99,102,241,0.3)' },
  default: { background: 'var(--color-surface-2)', color: 'var(--color-text-muted)', border: '1px solid var(--color-border)' },
};

export default function Badge({ children, variant = 'default' }: BadgeProps) {
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      padding: '2px 8px',
      borderRadius: 12,
      fontSize: 11,
      fontWeight: 600,
      letterSpacing: '0.03em',
      ...VARIANT_STYLES[variant],
    }}>
      {children}
    </span>
  );
}
