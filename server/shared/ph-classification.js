const PH_CLASSIFICATIONS = [
  { key: 'strong_acid', label: 'Ácido forte', color: '#ef4444' },
  { key: 'acid', label: 'Ácido', color: '#f97316' },
  { key: 'neutral', label: 'Neutro', color: '#22c55e' },
  { key: 'base', label: 'Base ou alcalino', color: '#86efac' },
  { key: 'strong_base', label: 'Base forte', color: '#3b82f6' },
];

export function classifyPh(ph) {
  if (typeof ph !== 'number' || !Number.isFinite(ph) || ph < 0 || ph > 14) {
    throw new RangeError('O pH deve ser um número entre 0 e 14.');
  }

  if (ph <= 3) return PH_CLASSIFICATIONS[0];
  if (ph < 7) return PH_CLASSIFICATIONS[1];
  if (ph === 7) return PH_CLASSIFICATIONS[2];
  if (ph <= 10) return PH_CLASSIFICATIONS[3];
  return PH_CLASSIFICATIONS[4];
}

export const phClassifications = PH_CLASSIFICATIONS;
