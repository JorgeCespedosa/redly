// Reduce una foto del móvil (3-8 MB) a un JPEG de unos 200 KB antes de subirla.
// Así sube rápido aunque la conexión sea lenta.
export async function reducirFoto(archivo: File, ladoMax = 1600, calidad = 0.72): Promise<Blob> {
  const img = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, ladoMax / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * escala);
  canvas.height = Math.round(img.height * escala);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return new Promise((ok, mal) =>
    canvas.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo leer la foto'))), 'image/jpeg', calidad));
}
