/**
 * Identité visuelle — ECOLE COMMUNAUTAIRE ZAYTOUN (المدرسة الجماعاتية الزيتون)
 * Palette inspirée de l'olivier : vert profond, vert sauge, blanc pur et neutres chauds.
 */
export const Colors = {
  primary: '#1E6B43',
  primaryDark: '#144D30',
  primaryLight: '#E8F3EC',
  primaryMuted: '#3E8E63',

  accent: '#B5842E',
  accentLight: '#F9F3E6',

  background: '#FAF8F4',
  surface: '#FFFFFF',
  surfaceWarm: '#F3EFE6',

  text: '#1C241F',
  textSecondary: '#546159',
  textMuted: '#7C8881',

  border: '#E2DFD7',
  borderLight: '#EFECE4',

  success: '#1F7A4C',
  successBg: '#E6F5EC',
  warning: '#C77D1A',
  warningBg: '#FDF3E1',
  danger: '#C63838',
  dangerBg: '#FCEAEA',
  info: '#1D6FA5',
  infoBg: '#E8F3FA',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;

export const Typography = {
  title: {
    fontSize: 22,
    fontWeight: '700' as const,
    color: Colors.text,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '600' as const,
    color: Colors.text,
  },
  body: {
    fontSize: 15,
    fontWeight: '400' as const,
    color: Colors.text,
    lineHeight: 22,
  },
  caption: {
    fontSize: 13,
    fontWeight: '400' as const,
    color: Colors.textSecondary,
  },
  label: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: Colors.text,
  },
} as const;
