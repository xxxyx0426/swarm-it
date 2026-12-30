// Offline vector icon set for the Swarm it! 3D multi-agent lab.

const GLYPHS = {
  warehouse: 'm3 7 9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10 M7.5 5l9 4',
  paths: 'M5 18a2 2 0 1 0 0 .1M19 6a2 2 0 1 0 0 .1M7 18h6a4 4 0 0 0 0-8h-2a4 4 0 0 1 0-8h6M16 3l3 3-3 3',
  vision: 'M2 12c4.5-8 15.5-8 20 0-4.5 8-15.5 8-20 0Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  neural: 'M6 6a2 2 0 1 0 0 .1M6 12a2 2 0 1 0 0 .1M6 18a2 2 0 1 0 0 .1M12 8a2 2 0 1 0 0 .1M12 16a2 2 0 1 0 0 .1M18 12a2 2 0 1 0 0 .1M8 6.5l2.3 1M8 11.5l2.3-2.5M8 12.5l2.3 2.5M8 17.5l2.3-1M13.8 8.8l2.5 2.4M13.8 15.2l2.5-2.4',
  camera: 'M4 7h3l2-2h6l2 2h3v12H4z M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7',
  chart: 'M3 3v18h18 M7 16v-6 M12 16V6 M17 16v-9',
  cpu: 'M6 6h12v12H6z M9.5 9.5h5v5h-5z M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3',
  sliders: 'M3 6h5m4 0h9 M3 12h10m4 0h4 M3 18h6m4 0h8 M8 4v4 M17 10v4 M9 16v4',
  download: 'M12 3v12m-4.5-4.5L12 15l4.5-4.5 M4 16v4h16v-4',
  upload: 'M12 15V3m-4.5 4.5L12 3l4.5 4.5 M4 16v4h16v-4',
  dice: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2 M8.5 8.5h.1M15.5 8.5h.1M8.5 15.5h.1M15.5 15.5h.1M12 12h.1',
  layers: 'm12 3 9.5 4.8L12 12.5 2.5 7.8z M2.5 12l9.5 4.8 9.5-4.8 M2.5 16.2 12 21l9.5-4.8',
  down: 'm6 9 6 6 6-6',
  undo: 'm8 5-5 5 5 5 M3 10h11a5.5 5.5 0 1 1 0 11h-3',
  reset: 'M3 11a9 9 0 1 1 2.2 6.8 M3 4v7h7',
  play: 'M7 4.5v15l12.5-7.5Z',
  pause: 'M7 5h3.2v14H7zM13.8 5H17v14h-3.2z',
  prev: 'M18 5.5v13L7.5 12z M5 5.5v13',
  next: 'M6 5.5v13L16.5 12z M19 5.5v13',
  expand: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
  collapse: 'M9 4v5H4 M15 4v5h5 M20 15h-5v5 M4 15h5v5',
  close: 'M6 6l12 12M6 18 18 6',
  barrier: 'M3 8h18v6H3z M6 8l-3 4 M10 14l4.5-6 M17 14l4-5 M6 14v5M18 14v5',
  robot: 'M5 8h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2 M12 8V4 M10 4h4 M8.5 12v2.5 M15.5 12v2.5',
  signal: 'M12 18h.1 M8.5 14.5a5 5 0 0 1 7 0 M5.5 11.5a9 9 0 0 1 13 0',
  check: 'm4.5 12.5 5 5L19.5 7',
  alert: 'M12 3 2 20h20z M12 9v4.5 M12 17h.1',
  spark: 'M3 16l5-5 4 3 6-8 3 2',
}

export function icon(name, size = 16) {
  const filled = name === 'play' || name === 'pause'
  const d = GLYPHS[name] || GLYPHS.warehouse
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`
}

export function paintIcons(parent = document) {
  for (const el of parent.querySelectorAll('[data-icon]')) {
    el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size || 16))
  }
}
