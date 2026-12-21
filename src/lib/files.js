import mammoth from 'mammoth'

export const ACCEPT_ATTRIBUTE =
  '.pdf,.jpg,.jpeg,.png,.webp,.txt,.md,.docx,application/pdf,image/jpeg,image/png,image/webp,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export const UNSUPPORTED_FILE_MESSAGE =
  'This file type is not supported. Please export it as a PDF.'

export const DOCX_HINT =
  'Images inside Word files are ignored. For diagrams, export as PDF instead.'

export const UPLOAD_HINT = 'Upload PDF, photos, text or Word files'

export const MAX_IMAGE_SIDE = 2000
export const JPEG_QUALITY = 0.85
export const MAX_IMAGES_PER_CALL = 6

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp'])
const OTHER_EXTENSIONS = { pdf: 'pdf', txt: 'text', md: 'text', docx: 'docx' }

export function getExtension(fileName) {
  const match = String(fileName ?? '').toLowerCase().match(/\.([a-z0-9]+)$/)
  return match ? match[1] : ''
}

export function baseName(fileName) {
  return String(fileName ?? '').replace(/\.[^.]+$/, '')
}

export function getFileKind(file) {
  const ext = getExtension(file?.name)
  if (IMAGE_EXTENSIONS.has(ext)) return 'images'
  return OTHER_EXTENSIONS[ext] ?? null
}

export function isSupportedFile(file) {
  return getFileKind(file) !== null
}

// Group a selection into work items. All selected images become ONE item,
// sorted by file name. Other supported files stay separate.
export function groupFiles(files) {
  const images = []
  const groups = []
  const unsupported = []

  for (const file of files) {
    const kind = getFileKind(file)
    if (kind === 'images') {
      images.push(file)
    } else if (kind) {
      groups.push({
        kind,
        files: [file],
        name: baseName(file.name),
        fileName: file.name,
      })
    } else {
      unsupported.push(file.name)
    }
  }

  if (images.length > 0) {
    images.sort((a, b) => a.name.localeCompare(b.name))
    groups.push({
      kind: 'images',
      files: images,
      name: baseName(images[0].name),
      fileName:
        images.length === 1
          ? images[0].name
          : `${images[0].name} + ${images.length - 1} more`,
    })
  }

  return { groups, unsupported }
}

export function recordToSource(record) {
  if (!record) return null
  const kind = record.kind ?? 'pdf'
  if (kind === 'images' && Array.isArray(record.images) && record.images.length > 0) {
    return {
      kind: 'images',
      files: record.images,
      name: baseName(record.fileName || record.images[0].name),
      fileName: record.fileName || record.images[0].name,
    }
  }
  if (!record.blob) return null
  return {
    kind,
    files: [record.blob],
    name: baseName(record.fileName || record.blob.name || 'file'),
    fileName: record.fileName || record.blob.name || 'file',
  }
}

export function sourceToRecord(source) {
  if (source.kind === 'images') {
    return {
      kind: 'images',
      fileName: source.fileName,
      blob: source.files[0],
      images: source.files,
    }
  }
  return {
    kind: source.kind,
    fileName: source.fileName,
    blob: source.files[0],
  }
}

export async function resizeImageToJpeg(file, maxSide = MAX_IMAGE_SIDE, quality = JPEG_QUALITY) {
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Could not read this image.'))
      img.src = objectUrl
    })

    const width = image.naturalWidth || image.width
    const height = image.naturalHeight || image.height
    const scale = Math.min(1, maxSide / Math.max(width, height))
    const targetWidth = Math.max(1, Math.round(width * scale))
    const targetHeight = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not process this image.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, targetWidth, targetHeight)
    context.drawImage(image, 0, 0, targetWidth, targetHeight)

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error('Could not process this image.'))),
        'image/jpeg',
        quality,
      )
    })
    return blob
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export async function extractDocxText(file) {
  const arrayBuffer = await file.arrayBuffer()
  const { value } = await mammoth.extractRawText({ arrayBuffer })
  return String(value ?? '')
}
