export async function stationeryReady(root: HTMLElement) {
  await document.fonts.load('12px "Times New Roman"');
  await Promise.all([...root.querySelectorAll('img')].map(image => image.decode().catch(() => undefined)));
}
