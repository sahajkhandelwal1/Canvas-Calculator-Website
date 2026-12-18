// Local copies of the original Canvas Plus presets. Map saved URLs, too.
export const photos = [
  {
    name: 'Mountain Peak',
    src: '/mountain.jpg',
    original: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&q=80',
  },
  {
    name: 'Yosemite Dawn',
    src: '/yosemite.jpg',
    original: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1920&q=80',
  },
  {
    name: 'Ocean Waves',
    src: '/ocean.jpg',
    original: 'https://images.unsplash.com/photo-1505142468610-359e7d316be0?w=1920&q=80',
  },
]
export function coverPhoto(url) {
  return photos.find((p) => p.original === url)?.src || url || photos[0].src
}
