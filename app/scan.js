// Finds a QR code with the camera or in a picture. Pictures never leave the phone.
import './jsqr.js';

const canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { willReadFrequently: true });
function find(source, width, height, most) {
  const k = Math.min(1, most / Math.max(width, height));
  canvas.width = Math.round(width * k); canvas.height = Math.round(height * k);
  pen.drawImage(source, 0, 0, canvas.width, canvas.height);
  return self.jsQR(pen.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? '';
}
export async function scanPicture(file) {
  const picture = await createImageBitmap(file);
  for (const most of [900, 1600, 500]) { const text = find(picture, picture.width, picture.height, most); if (text) return text; }
  return '';
}
// Calls found(text) for each code seen until it returns true. Gives back a function that turns the camera off.
export async function scanCamera(video, found) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
  let on = true;
  const stop = () => { on = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  video.srcObject = stream;
  const look = () => {
    if (!on) return;
    const text = video.readyState >= 2 ? find(video, video.videoWidth, video.videoHeight, 720) : '';
    if (text && found(text)) return stop();
    setTimeout(look, 120);
  };
  video.play().catch(() => {}); look();
  return stop;
}
