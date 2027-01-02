import { bookingsAPI, uploadAPI } from './api'

const MAX_SIDE = 1600 // pixels, plenty for the full-size viewer

/** Phone photos are often bigger than the upload limit, so shrink them in the browser first */
async function shrink(file) {
  const picture = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(picture.width * scale)
  canvas.height = Math.round(picture.height * scale)
  const pen = canvas.getContext('2d')
  pen.fillStyle = 'white' // behind transparent pictures
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  return new File([blob], 'photo.jpg', { type: 'image/jpeg' })
}

export async function uploadPhotos(files) {
  const form = new FormData()
  for (const file of files) form.append('files', await shrink(file))
  const { data } = await uploadAPI.images(form)
  return data.image_urls
}

/** Photos of the gear at pickup or return. The server stamps the time, and they can't be changed. */
export async function addConditionPhotos(bookingId, stage, files) {
  const form = new FormData()
  form.append('stage', stage)
  for (const file of files) form.append('files', await shrink(file))
  await bookingsAPI.addPhotos(bookingId, form)
}
