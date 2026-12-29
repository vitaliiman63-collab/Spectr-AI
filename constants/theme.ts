export const colors = {
  background: '#0D1117',
  surface: '#161B22',
  surfaceElevated: '#21262D',
  surfaceBorder: '#30363D',
  textPrimary: '#E6EDF3',
  textSecondary: '#9EA7B0',
  textMuted: '#7D8590',
  accentPrimary: '#58A6FF',
  signalActive: '#3FB950',
  aiDetection: '#D29922',
  aiHighConfidence: '#F85149',
  noiseFloor: 'rgba(31, 111, 235, 0.2)',
  recording: '#F85149',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const typography = {
  title: {
    fontSize: 20,
    fontWeight: '700' as const,
  },
  section: {
    fontSize: 16,
    fontWeight: '600' as const,
  },
  body: {
    fontSize: 14,
    fontWeight: '400' as const,
  },
  caption: {
    fontSize: 12,
    fontWeight: '400' as const,
  },
  mono: {
    fontSize: 14,
    fontWeight: '500' as const,
    fontFamily: 'monospace',
  },
};

export const borderRadius = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
};
