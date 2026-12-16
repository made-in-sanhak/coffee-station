export function normalizeMenuSize(size: string): string {
  return size === '기본' ? 'Regular' : size;
}

export function normalizeMenuTemperature(temperature: string): string {
  return temperature.trim().toUpperCase();
}
