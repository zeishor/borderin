const LATURA_MAXIMA = 1280;

/** Poza dovezii, micșorată (destul cât să se citească un ecran de telefon), ca data URL: intră așa și în backup. */
export async function pozaDovada(foto: Blob): Promise<string> {
  const imagine = await createImageBitmap(foto);
  const scara = Math.min(1, LATURA_MAXIMA / Math.max(imagine.width, imagine.height));
  const panza = document.createElement('canvas');
  panza.width = Math.round(imagine.width * scara);
  panza.height = Math.round(imagine.height * scara);
  panza.getContext('2d')!.drawImage(imagine, 0, 0, panza.width, panza.height);
  imagine.close();
  return panza.toDataURL('image/jpeg', 0.75);
}
