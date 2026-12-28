/**
 * Edge refraction for floating chrome. A blur alone reads as frosted plastic;
 * bending the backdrop along the rim is what makes it read as liquid glass.
 * Each surface gets an SVG displacement filter sized to it (Chromium only,
 * which is all Electron ever runs).
 */
const SELECTOR = [
  '.sidebar',
  '.search-pill',
  '.add-button',
  '.mini-player',
  '.player-controls',
  '.player-heading',
  '.player-top-actions',
  '.player-topbar > .round-button',
  '.player-panel',
  '.dropdown',
  '.context-menu',
  '.palette',
  '.modal',
  '.toast',
  '.drawer',
  '.drop-card',
  '.center-play',
  '.scrubber-tooltip'
].join(',')

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Red carries the horizontal offset, green the vertical; 128 means none. */
function displacementMap(width: number, height: number, radius: number, bezel: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return ''
  const image = context.createImageData(width, height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = x + 0.5 - width / 2
      const py = y + 0.5 - height / 2
      const qx = Math.abs(px) - (width / 2 - radius)
      const qy = Math.abs(py) - (height / 2 - radius)
      let inside: number
      let nx = 0
      let ny = 0
      if (qx > 0 && qy > 0) {
        const length = Math.hypot(qx, qy)
        inside = radius - length
        nx = (qx / length) * Math.sign(px)
        ny = (qy / length) * Math.sign(py)
      } else {
        inside = radius - Math.max(qx, qy)
        if (qx > qy) nx = Math.sign(px)
        else ny = Math.sign(py)
      }
      const bend = inside < bezel ? (1 - Math.max(inside, 0) / bezel) ** 2 : 0
      const index = (y * width + x) * 4
      image.data[index] = 128 - nx * bend * 127
      image.data[index + 1] = 128 - ny * bend * 127
      image.data[index + 2] = 128
      image.data[index + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

export function startLiquidGlass(): () => void {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.cssText = 'position:absolute;width:0;height:0'
  document.body.appendChild(svg)

  const surfaces = new Map<HTMLElement, SVGFilterElement>()
  let nextId = 0

  const shape = (element: HTMLElement): void => {
    const filter = surfaces.get(element)
    const width = element.offsetWidth
    const height = element.offsetHeight
    if (!filter || !width || !height) return
    const short = Math.min(width, height)
    const radius = Math.min(parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0, short / 2)
    // Only the outer part of the surface bends, like the rim of a thick lens.
    const bezel = Math.round(Math.min(Math.max(short * 0.18, 8), 28))
    const map = document.createElementNS(SVG_NS, 'feImage')
    map.setAttribute('href', displacementMap(width, height, radius, bezel))
    map.setAttribute('width', String(width))
    map.setAttribute('height', String(height))
    map.setAttribute('result', 'map')
    const bend = document.createElementNS(SVG_NS, 'feDisplacementMap')
    bend.setAttribute('in', 'SourceGraphic')
    bend.setAttribute('in2', 'map')
    bend.setAttribute('scale', String(bezel * 2))
    bend.setAttribute('xChannelSelector', 'R')
    bend.setAttribute('yChannelSelector', 'G')
    filter.setAttribute('width', String(width))
    filter.setAttribute('height', String(height))
    filter.replaceChildren(map, bend)
    element.style.setProperty('--lg-lens', `url(#${filter.id})`)
  }

  const resize = new ResizeObserver((entries) => {
    for (const entry of entries) shape(entry.target as HTMLElement)
  })

  const sync = (): void => {
    for (const [element, filter] of surfaces) {
      if (element.isConnected) continue
      resize.unobserve(element)
      filter.remove()
      surfaces.delete(element)
    }
    for (const element of document.querySelectorAll<HTMLElement>(SELECTOR)) {
      if (surfaces.has(element)) continue
      const filter = document.createElementNS(SVG_NS, 'filter')
      filter.id = `lg-${(nextId += 1)}`
      filter.setAttribute('filterUnits', 'userSpaceOnUse')
      filter.setAttribute('color-interpolation-filters', 'sRGB')
      svg.appendChild(filter)
      surfaces.set(element, filter)
      // A data attribute survives React rewriting className.
      element.dataset.glass = ''
      if (getComputedStyle(element).position === 'static') element.style.position = 'relative'
      resize.observe(element, { box: 'border-box' })
    }
  }

  const mutations = new MutationObserver(sync)
  mutations.observe(document.body, { childList: true, subtree: true })
  sync()

  return () => {
    mutations.disconnect()
    resize.disconnect()
    for (const element of surfaces.keys()) {
      element.style.removeProperty('--lg-lens')
      delete element.dataset.glass
    }
    surfaces.clear()
    svg.remove()
  }
}
