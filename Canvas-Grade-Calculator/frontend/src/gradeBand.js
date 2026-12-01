// Map a letter grade ("A-", "B+", "F") to a CSS class that colors it by band.
export const gradeBandClass = (letter) => {
  const band = String(letter ?? '').trim().charAt(0).toUpperCase()
  if (band === 'E') return 'grade-band-f'
  return 'ABCDF'.includes(band) && band ? `grade-band-${band.toLowerCase()}` : ''
}
