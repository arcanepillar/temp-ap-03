/**
 * @module client/image-editing
 * Browser-native image transforms for Canvas media. Edited output is returned
 * as a File so the app can reuse the existing presign/upload/complete pipeline
 * for dev storage and production R2.
 */

export type CanvasImageEditMode = 'resize-1200' | 'square';

export interface EditableMediaAssetInput {
  contentType: string;
  filename: string;
  publicUrl: string | null;
  status: 'pending' | 'ready';
}

const editableContentTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Returns true when Canvas can safely transform the media asset in-browser. */
export function canEditMediaAsset(asset: EditableMediaAssetInput): boolean {
  return asset.status === 'ready' && Boolean(asset.publicUrl) && editableContentTypes.has(asset.contentType);
}

/** Builds a deterministic edited filename while avoiding data URL asset names. */
export function buildEditedMediaFilename(filename: string, mode: CanvasImageEditMode, extension = 'webp'): string {
  const basename = filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'image';
  const suffix = mode === 'square' ? 'square' : '1200w';
  return `${basename}-${suffix}.${extension}`;
}

/**
 * Creates an edited image file from a ready media asset. The original remains
 * untouched; callers upload the returned file as a new media asset.
 */
export async function createEditedImageFile(asset: EditableMediaAssetInput, mode: CanvasImageEditMode): Promise<File> {
  if (!canEditMediaAsset(asset) || !asset.publicUrl) {
    throw new Error('This media asset cannot be edited in Canvas.');
  }

  const loaded = await loadImageFromUrl(asset.publicUrl);
  try {
    const image = loaded.image;
    const dimensions = calculateEditedDimensions(image.naturalWidth, image.naturalHeight, mode);
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas image editing is not available in this browser.');

    context.drawImage(
      image,
      dimensions.sourceX,
      dimensions.sourceY,
      dimensions.sourceWidth,
      dimensions.sourceHeight,
      0,
      0,
      dimensions.width,
      dimensions.height,
    );

    const blob = await canvasToBlob(canvas, 'image/webp');
    const contentType = blob.type || 'image/webp';
    const extension = contentType === 'image/png' ? 'png' : contentType === 'image/jpeg' ? 'jpg' : 'webp';
    return new File([blob], buildEditedMediaFilename(asset.filename, mode, extension), { type: contentType });
  } finally {
    loaded.revoke();
  }
}

function calculateEditedDimensions(width: number, height: number, mode: CanvasImageEditMode) {
  if (!width || !height) throw new Error('Image dimensions are unavailable.');

  if (mode === 'square') {
    const sourceSize = Math.min(width, height);
    const outputSize = Math.min(sourceSize, 1200);
    return {
      height: outputSize,
      sourceHeight: sourceSize,
      sourceWidth: sourceSize,
      sourceX: Math.floor((width - sourceSize) / 2),
      sourceY: Math.floor((height - sourceSize) / 2),
      width: outputSize,
    };
  }

  const scale = Math.min(1, 1200 / Math.max(width, height));
  return {
    height: Math.max(1, Math.round(height * scale)),
    sourceHeight: height,
    sourceWidth: width,
    sourceX: 0,
    sourceY: 0,
    width: Math.max(1, Math.round(width * scale)),
  };
}

async function loadImageFromUrl(url: string): Promise<{ image: HTMLImageElement; revoke: () => void }> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load image for editing: HTTP ${response.status}`);

  const objectUrl = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = objectUrl;
    await image.decode();
    return { image, revoke: () => URL.revokeObjectURL(objectUrl) };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
        return;
      }
      reject(new Error('Canvas image export failed.'));
    }, type, 0.9);
  });
}
