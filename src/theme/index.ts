export const AppTheme = {
  colors: {
    // Brand & Status
    primary: '#00ffc2', // Equivalent to primaryContainer in the design
    onPrimary: '#007255',
    success: '#36ffc4',
    onSuccess: '#002116',
    danger: '#93000a',
    onDanger: '#ffdad6',
    warning: '#ffd9d4', // tertiary_container
    
    // Tonal Surface Layers
    background: '#131313',
    surfaceLowest: '#0e0e0e',
    card: '#1c1b1b', // surfaceContainerLow
    cardHigh: '#2a2a2a', // surfaceContainerHigh
    cardHighest: '#353534',
    
    // Borders & UI Accents
    border: 'rgba(58, 74, 67, 0.15)', // outlineVariant (Ghost Border) at 15% opacity
    outline: '#83958c',
    
    // Typography 
    textPrimary: '#e5e2e1', // onSurface
    textSecondary: '#b9cbc1', // onSurfaceVariant
  },
  typography: {
    // Relying on default system fonts if 'Inter' isn't explicitly loaded, but structuring it for Inter style
    display: { fontSize: 48, fontWeight: '700' as const, color: '#e5e2e1', letterSpacing: -0.96 },
    h1: { fontSize: 24, fontWeight: '700' as const, color: '#e5e2e1' },
    h2: { fontSize: 20, fontWeight: '600' as const, color: '#e5e2e1' },
    h3: { fontSize: 18, fontWeight: '600' as const, color: '#e5e2e1' },
    body: { fontSize: 16, fontWeight: '400' as const, color: '#e5e2e1' },
    label: { fontSize: 14, fontWeight: '600' as const, color: '#b9cbc1', letterSpacing: 0.7, textTransform: 'uppercase' as const },
    caption: { fontSize: 14, fontWeight: '400' as const, color: '#b9cbc1' },
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
  borderRadius: {
    sm: 8,
    md: 12,
    lg: 16,
    full: 9999,
  }
};

