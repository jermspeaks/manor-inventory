/**
 * Browser script for the item form. Shrinks the chosen photo to WebP (at most 1600 px on the long edge,
 * stepping quality and size down until it fits under 280 KB) and makes a small thumbnail. The converted files
 * replace the file inputs, so the form posts them as normal. Everything runs on the device; the Worker only validates.
 */
export const photoClientScript = `
(function () {
  var input = document.getElementById('photo-input');
  var thumbInput = document.getElementById('thumb-input');
  var status = document.getElementById('photo-status');
  var preview = document.getElementById('photo-preview');
  var submit = document.getElementById('item-submit');
  if (!input || !thumbInput || !window.DataTransfer) return;

  var MAX_BYTES = 280 * 1024, THUMB_PX = 240;

  function say(text) { status.textContent = text; }
  function clear() { input.value = ''; thumbInput.value = ''; preview.hidden = true; }
  function encode(bitmap, maxEdge, quality) {
    var scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/webp', quality); });
  }
  function put(target, blob, name) {
    var dt = new DataTransfer();
    dt.items.add(new File([blob], name, { type: 'image/webp' }));
    target.files = dt.files;
  }

  input.addEventListener('change', async function () {
    var file = input.files && input.files[0];
    if (!file) { clear(); say('Photos are shrunk to WebP on this device before upload.'); return; }
    if (submit) submit.disabled = true;
    say('Shrinking photo…');
    try {
      var bitmap = await createImageBitmap(file);
      var edges = [1600, 1200, 900], qualities = [0.8, 0.7, 0.6, 0.5], blob = null;
      outer: for (var i = 0; i < edges.length; i++) {
        for (var j = 0; j < qualities.length; j++) {
          blob = await encode(bitmap, edges[i], qualities[j]);
          if (!blob || blob.type !== 'image/webp') break outer;
          if (blob.size <= MAX_BYTES) break outer;
        }
      }
      if (!blob || blob.type !== 'image/webp') { clear(); say('This browser cannot make WebP images. Try Chrome, Firefox or a recent Safari.'); return; }
      if (blob.size > MAX_BYTES) { clear(); say('That photo is still too large after shrinking. Try a smaller one.'); return; }
      var thumb = await encode(bitmap, THUMB_PX, 0.7);
      put(input, blob, 'photo.webp');
      put(thumbInput, thumb, 'thumb.webp');
      preview.src = URL.createObjectURL(blob);
      preview.hidden = false;
      say('Photo ready: ' + Math.round(blob.size / 1024) + ' KB WebP (from ' + Math.round(file.size / 1024) + ' KB).');
    } catch (e) {
      clear(); say('Could not read that image. Try another photo.');
    } finally {
      if (submit) submit.disabled = false;
    }
  });
})();
`;
