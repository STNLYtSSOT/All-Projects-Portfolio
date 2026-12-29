const SIZE = 512;

async function decode(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Turns any photo the browser can open into a small square JPEG. Phone photos
 * are usually larger than the storage limit, or in a format it refuses.
 */
export async function toAvatarImage(file: File): Promise<Blob> {
  let image: HTMLImageElement;
  try {
    image = await decode(file);
  } catch {
    throw new Error('This photo could not be opened. Please choose a JPEG or PNG.');
  }
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  const size = Math.min(SIZE, side);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context || !size) throw new Error('This photo could not be opened. Please choose a JPEG or PNG.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, size, size);
  context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  if (!blob) throw new Error('This photo could not be prepared. Please try another one.');
  return blob;
}
