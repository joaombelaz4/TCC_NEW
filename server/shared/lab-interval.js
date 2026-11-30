const UNIT_SECONDS = {
  seconds: 1,
  minutes: 60,
  hours: 60 * 60,
  days: 24 * 60 * 60,
};

export const MAX_LAB_INTERVAL_SECONDS = 365 * 24 * 60 * 60;

export function labIntervalSeconds(value, unit) {
  const multiplier = Object.hasOwn(UNIT_SECONDS, unit) ? UNIT_SECONDS[unit] : null;
  if (!Number.isSafeInteger(value) || value < 1 || !multiplier) {
    throw new RangeError('Intervalo ou unidade inválidos.');
  }

  const seconds = value * multiplier;
  if (seconds > MAX_LAB_INTERVAL_SECONDS) {
    throw new RangeError('O intervalo máximo permitido é de 365 dias.');
  }
  return seconds;
}
