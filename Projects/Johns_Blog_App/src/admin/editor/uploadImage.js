import imageCompression from 'browser-image-compression';
import { supabase } from '../../lib/supabase';

const MAX_BYTES = 2 * 1024 * 1024; // the storage bucket's own limit
const EXTENSIONS = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
};

export async function uploadImage(file, folder) {
  if (!EXTENSIONS[file.type]) {
    throw new Error('That file type is not supported. Use a JPG, PNG, WebP or GIF image.');
  }

  let upload = file;
  // GIFs are left alone: shrinking one would drop its animation.
  if (file.size > 500 * 1024 && file.type !== 'image/gif') {
    try {
      upload = await imageCompression(file, {
        maxSizeMB: 1.5, maxWidthOrHeight: 2000, useWebWorker: true, fileType: 'image/webp',
      });
    } catch (err) {
      console.warn('Image compression failed, uploading the original file:', err);
    }
  }
  if (upload.size > MAX_BYTES) throw new Error('That image is too large. Please use one under 2 MB.');

  const type = EXTENSIONS[upload.type] ? upload.type : file.type;
  const path = `${folder}/${crypto.randomUUID()}.${EXTENSIONS[type]}`;
  const { error } = await supabase.storage.from('article-images').upload(path, upload, { contentType: type });
  if (error) throw new Error(`The image could not be uploaded: ${error.message}`);
  return supabase.storage.from('article-images').getPublicUrl(path).data.publicUrl;
}
