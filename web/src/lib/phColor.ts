export const PH_COLORS = {
  low: '#ef4444',
  ideal: '#06b6d4',
  elevated: '#f59e0b',
} as const;

export function getPhColor(ph: number): string {
  if (ph < 7.2) return PH_COLORS.low;
  if (ph > 7.6) return PH_COLORS.elevated;
  return PH_COLORS.ideal;
}
