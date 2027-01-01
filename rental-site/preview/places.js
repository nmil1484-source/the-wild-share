// A short version of backend/src/places.py
const STATES = Object.fromEntries('alabama AL,alaska AK,arizona AZ,arkansas AR,california CA,colorado CO,connecticut CT,delaware DE,district of columbia DC,florida FL,georgia GA,hawaii HI,idaho ID,illinois IL,indiana IN,iowa IA,kansas KS,kentucky KY,louisiana LA,maine ME,maryland MD,massachusetts MA,michigan MI,minnesota MN,mississippi MS,missouri MO,montana MT,nebraska NE,nevada NV,new hampshire NH,new jersey NJ,new mexico NM,new york NY,north carolina NC,north dakota ND,ohio OH,oklahoma OK,oregon OR,pennsylvania PA,rhode island RI,south carolina SC,south dakota SD,tennessee TN,texas TX,utah UT,vermont VT,virginia VA,washington WA,west virginia WV,wisconsin WI,wyoming WY'
  .split(',').map((pair) => [pair.slice(0, -3), pair.slice(-2)]))
const MILES_PER_DEGREE = 69.1

const simplify = (text) => text.toLowerCase().replace(/,/g, ' ').replace(/\./g, '').split(/\s+/).filter(Boolean).join(' ').replace(/\bsaint /g, 'st ').replace(/\bfort /g, 'ft ').replace(/\bmount /g, 'mt ')

const files = {}
const rows = (name) => (files[name] ??= fetch(new URL(`./${name}`, document.baseURI)).then((answer) => answer.text())
  .then((text) => text.trim().split('\n').map((line) => line.replace('\r', '').split(','))).catch(() => []))

async function locate(words, state) {
  if (/^\d{5}$/.test(words)) {
    const zip = (await rows('us_zips.csv')).find(([code]) => code === words)
    return zip ? [Number(zip[1]), Number(zip[2])] : null
  }
  if (!words) return null
  const town = (await rows('us_places.csv')).find(([name, code]) => simplify(name) === words && (!state || code === state))
  return town ? [Number(town[2]), Number(town[3])] : null
}

/** Where a typed place is, which listings name it, and how far others are */
export async function nearPlace(text) {
  let words = simplify(text)
  let state = null
  for (const [name, code] of Object.entries(STATES)) {
    for (const ending of [name, code.toLowerCase()]) {
      if (words === ending || (words.endsWith(` ${ending}`) && !(name === 'virginia' && words.endsWith('west virginia')))) {
        words = words.slice(0, -ending.length).trim()
        state = code
      }
    }
    if (state) break
  }
  const center = await locate(words, state)
  return {
    center,
    matches: (location) => simplify(location || '').includes(words) && (!state || (location || '').endsWith(state)),
    miles: (item) => (item.latitude == null ? Infinity
      : Math.hypot((item.latitude - center[0]) * MILES_PER_DEGREE, (item.longitude - center[1]) * MILES_PER_DEGREE * Math.cos(center[0] * Math.PI / 180))),
  }
}

export async function suggest(text) {
  const start = simplify(text)
  return (await rows('us_places.csv')).filter(([name, state]) => simplify(`${name} ${state}`).startsWith(start)).slice(0, 8).map(([name, state]) => `${name}, ${state}`)
}
