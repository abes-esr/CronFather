export function getContrastTextColor(hexColor: string) {
  const cleanHex = hexColor.startsWith('#') ? hexColor.slice(1) : hexColor;

  const r = parseInt(cleanHex.substring(0, 2), 16);
  const g = parseInt(cleanHex.substring(2, 4), 16);
  const b = parseInt(cleanHex.substring(4, 6), 16);

  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128 ? 'black' : 'white';
};
