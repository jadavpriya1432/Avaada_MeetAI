// src/components/UI.jsx
import React from 'react';

export function Badge({ children, color = 'default', size = 'sm' }) {
  const colors = {
    default: { bg: '#f1f3f8', text: '#4a5578', border: '#e4e7ef' },
    accent:  { bg: '#eef1fe', text: '#4f6ef7', border: '#c7d0fb' },
    green:   { bg: '#ecfdf5', text: '#059669', border: '#a7f3d0' },
    yellow:  { bg: '#fffbeb', text: '#d97706', border: '#fde68a' },
    red:     { bg: '#fef2f2', text: '#dc2626', border: '#fecaca' },
    purple:  { bg: '#f5f3ff', text: '#7c3aed', border: '#ddd6fe' },
  };
  const c = colors[color] || colors.default;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center',
      background: c.bg, color: c.text,
      border: `1px solid ${c.border}`,
      fontSize: size === 'sm' ? 11 : 12,
      fontWeight: 600, padding: size === 'sm' ? '2px 8px' : '3px 10px',
      borderRadius: 20, letterSpacing: '0.02em',
    }}>
      {children}
    </span>
  );
}

export function Button({ children, onClick, variant = 'primary', size = 'md', disabled, loading, style = {} }) {
  const variants = {
    primary:   { background: '#4f6ef7', color: '#fff', border: 'none', shadow: '0 2px 8px rgba(79,110,247,0.3)' },
    secondary: { background: '#fff', color: '#0f1623', border: '1px solid #e4e7ef', shadow: 'none' },
    ghost:     { background: 'transparent', color: '#4a5578', border: 'none', shadow: 'none' },
    danger:    { background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', shadow: 'none' },
    success:   { background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', shadow: 'none' },
  };
  const sizes = {
    sm: { padding: '5px 12px', fontSize: 12, borderRadius: 8 },
    md: { padding: '8px 18px', fontSize: 13, borderRadius: 10 },
    lg: { padding: '11px 24px', fontSize: 14, borderRadius: 12 },
  };
  const v = variants[variant] || variants.primary;
  const s = sizes[size] || sizes.md;
  const [hov, setHov] = React.useState(false);
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: v.background,
        color: v.color,
        border: v.border,
        boxShadow: hov && !disabled ? v.shadow : 'none',
        ...s,
        fontFamily: 'var(--font)',
        fontWeight: 600,
        cursor: disabled || loading ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : loading ? 0.7 : 1,
        display: 'inline-flex', alignItems: 'center', gap: 6,
        transition: 'all 0.15s',
        whiteSpace: 'nowrap',
        transform: hov && !disabled && !loading ? 'translateY(-1px)' : 'none',
        ...style,
      }}
    >
      {loading && <div style={{ width: 13, height: 13, border: '2px solid currentColor', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />}
      {children}
    </button>
  );
}

export function Card({ children, style = {}, onClick, hover = false, padding = 20 }) {
  const [hovered, setHovered] = React.useState(false);
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => (hover || onClick) && setHovered(true)}
      onMouseLeave={() => (hover || onClick) && setHovered(false)}
      style={{
        background: '#fff',
        border: `1px solid ${hovered ? '#c7d0fb' : '#e4e7ef'}`,
        borderRadius: 'var(--radius)',
        padding,
        cursor: onClick ? 'pointer' : 'default',
        transition: 'all 0.15s',
        boxShadow: hovered ? 'var(--shadow)' : 'var(--shadow-sm)',
        transform: hovered && onClick ? 'translateY(-1px)' : 'none',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function Spinner({ size = 20, color = '#4f6ef7' }) {
  return (
    <div style={{
      width: size, height: size,
      border: `2px solid ${color}22`,
      borderTopColor: color,
      borderRadius: '50%',
      animation: 'spin 0.7s linear infinite',
      flexShrink: 0,
    }} />
  );
}

export function Avatar({ name, email, size = 32, src }) {
  const [imgError, setImgError] = React.useState(false);
  const initials = name
    ? name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()
    : (email || '?')[0].toUpperCase();
  const palette = [['#4f6ef7', '#7c4dff'], ['#10b981', '#059669'], ['#f59e0b', '#ef4444'], ['#ec4899', '#8b5cf6'], ['#06b6d4', '#3b82f6']];
  const idx = (name || email || '').charCodeAt(0) % palette.length;

  const commonWrapperStyle = {
    width: size,
    height: size,
    borderRadius: '50%',
    overflow: 'hidden',
    flexShrink: 0,
  };

  if (src && !imgError) {
    return (
      <div
        style={{
          ...commonWrapperStyle,
          border: '1px solid #e4e7ef',
          background: '#f8fafc',
        }}
        title={name || email}
      >
        <img
          src={src}
          alt={name || email || 'User avatar'}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        ...commonWrapperStyle,
        background: `linear-gradient(135deg, ${palette[idx][0]}, ${palette[idx][1]})`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.36,
        fontWeight: 700,
        color: '#fff',
        letterSpacing: '-0.02em',
      }}
      title={name || email}
    >
      {initials}
    </div>
  );
}

export function StatusDot({ status }) {
  const map = {
    recording:  { color: '#ef4444', label: 'Recording', bg: '#fef2f2' },
    processing: { color: '#f59e0b', label: 'Processing', bg: '#fffbeb' },
    completed:  { color: '#10b981', label: 'Completed',  bg: '#ecfdf5' },
    scheduled:  { color: '#4f6ef7', label: 'Scheduled',  bg: '#eef1fe' },
    failed:     { color: '#94a3b8', label: 'Failed',     bg: '#f8fafc' },
  };
  const s = map[status] || map.scheduled;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      background: s.bg, color: s.color,
      padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600,
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: s.color, animation: status === 'recording' ? 'pulse 1.5s infinite' : 'none' }} />
      {s.label}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const map = {
    high:   { color: '#dc2626', bg: '#fef2f2', border: '#fecaca', label: '↑ High' },
    medium: { color: '#d97706', bg: '#fffbeb', border: '#fde68a', label: '→ Medium' },
    low:    { color: '#059669', bg: '#ecfdf5', border: '#a7f3d0', label: '↓ Low' },
  };
  const p = map[priority] || map.medium;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', background: p.bg, color: p.color, border: `1px solid ${p.border}`, padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600 }}>
      {p.label}
    </span>
  );
}

export function TaskStatusBadge({ status }) {
  const map = {
    pending:     { color: '#d97706', bg: '#fffbeb', label: 'Pending' },
    'in-progress':{ color: '#4f6ef7', bg: '#eef1fe', label: 'In Progress' },
    done:        { color: '#059669', bg: '#ecfdf5', label: 'Done' },
  };
  const s = map[status] || map.pending;
  return <span style={{ display: 'inline-flex', background: s.bg, color: s.color, padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600 }}>{s.label}</span>;
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div style={{ textAlign: 'center', padding: '40px 20px' }}>
      <div style={{ fontSize: 36, marginBottom: 12, opacity: 0.3 }}>{icon}</div>
      <div style={{ fontSize: 14, fontWeight: 600, color: '#0f1623', marginBottom: 6 }}>{title}</div>
      {description && <div style={{ fontSize: 13, color: '#8891aa', marginBottom: 16 }}>{description}</div>}
      {action}
    </div>
  );
}

export function Input({ value, onChange, placeholder, type = 'text', style = {} }) {
  const [focused, setFocused] = React.useState(false);
  return (
    <input
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{
        width: '100%', padding: '9px 13px',
        background: '#fff',
        border: `1.5px solid ${focused ? '#4f6ef7' : '#e4e7ef'}`,
        borderRadius: 10, fontSize: 13, color: '#0f1623',
        outline: 'none', transition: 'border-color 0.15s',
        fontFamily: 'var(--font)',
        boxShadow: focused ? '0 0 0 3px rgba(79,110,247,0.1)' : 'none',
        ...style,
      }}
    />
  );
}

export function SectionHeader({ title, subtitle, action }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
      <div>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: '#0f1623', marginBottom: 2 }}>{title}</h2>
        {subtitle && <p style={{ fontSize: 13, color: '#8891aa' }}>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
