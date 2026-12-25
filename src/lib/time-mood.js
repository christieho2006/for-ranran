export const TIME_MOODS = {
  dawn: { label: '晨光' },
  day: { label: '白昼' },
  dusk: { label: '暮色' },
  night: { label: '深夜' },
};

/**
 * Local-time mood. The orange tree stays the same; only the night around it
 * changes temperature through the day.
 */
export function timeMoodForHour(hour) {
  const normalized = ((Number(hour) % 24) + 24) % 24;
  if (normalized >= 5 && normalized < 8) return 'dawn';
  if (normalized >= 8 && normalized < 16) return 'day';
  if (normalized >= 16 && normalized < 20) return 'dusk';
  return 'night';
}

export function timeMoodForDate(date = new Date()) {
  return timeMoodForHour(date.getHours());
}

export function timeMoodLabel(mood) {
  return TIME_MOODS[mood]?.label ?? TIME_MOODS.dusk.label;
}

