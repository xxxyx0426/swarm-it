// Three.js 3D Neural Network Architecture & Synaptic Flow Renderer (14 -> 12 -> 5).
// Renders live activations, excitatory/inhibitory weight×activation synapses,
// Chinese canvas-sprite labels, and animated forward-pass signal pulses.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  ACTION_ORDER,
  ACTION_LABELS,
  FEATURE_ORDER,
  FEATURE_LABELS,
} from './model.js'

function drawLabelCanvas(canvas, text, subtext, accent = '#e2e8f0', align = 'right') {
  const ctx = canvas.getContext('2d')
  const w = canvas.width
  const h = canvas.height
  ctx.clearRect(0, 0, w, h)

  ctx.fillStyle = 'rgba(15, 25, 35, 0.82)'
  ctx.beginPath()
  ctx.roundRect(4, 6, w - 8, h - 12, 12)
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = accent
  ctx.stroke()

  ctx.textAlign = align
  const xPos = align === 'right' ? w - 16 : 16
  ctx.fillStyle = '#f8fafc'
  ctx.font = '600 22px "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif'
  ctx.fillText(text, xPos, 31)

  ctx.fillStyle = accent
  ctx.font = '600 19px "Bahnschrift", Consolas, monospace'
  ctx.fillText(subtext, xPos, 54)
}

function makeDynamicSprite(widthPx, heightPx, scaleX, scaleY) {
  const canvas = document.createElement('canvas')
  canvas.width = widthPx
  canvas.height = heightPx
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(scaleX, scaleY, 1)
  return { canvas, texture, material, sprite }
}

export function createNeural3D(container, callbacks = {}) {
  const { onHoverNeuron = () => {} } = callbacks

  let renderer = null
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
  } catch {
    container.innerHTML =
      '<div class="webgl-fallback">WebGL 不可用，请在下方查看完整神经网络数值归因与动作价值表。</div>'
    return {
      supported: false,
      setActive() {},
      update() {},
      resetView() {},
      resize() {},
      dispose() {},
    }
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.domElement.setAttribute('aria-label', '3D 多层感知机神经网络激活与突触流视图')
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0b151e')

  const camera = new THREE.PerspectiveCamera(40, 1.35, 0.1, 100)
  camera.position.set(0.2, 0.4, 12.6)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.minDistance = 6
  controls.maxDistance = 38
  let manualCamera = false
  controls.addEventListener('start', () => { manualCamera = true })

  scene.add(new THREE.AmbientLight('#dbeafe', 0.95))
  const keyLight = new THREE.DirectionalLight('#ffffff', 1.35)
  keyLight.position.set(6, 10, 12)
  scene.add(keyLight)
  const backLight = new THREE.DirectionalLight('#2dd4bf', 0.55)
  backLight.position.set(-8, -4, -8)
  scene.add(backLight)

  // Subtle 3D layer backdrop planes
  const planeGroup = new THREE.Group()
  for (const [lx] of [[-3.7], [0], [3.6]]) {
    const frame = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(lx, -4.4, -0.9),
        new THREE.Vector3(lx, 4.4, -0.9),
        new THREE.Vector3(lx, 4.4, 0.9),
        new THREE.Vector3(lx, -4.4, 0.9),
      ]),
      new THREE.LineBasicMaterial({ color: '#1e3344', transparent: true, opacity: 0.45 }),
    )
    planeGroup.add(frame)
  }
  scene.add(planeGroup)

  const neuronGroup = new THREE.Group()
  scene.add(neuronGroup)

  const INPUT_COUNT = 14
  const HIDDEN_COUNT = 12
  const OUTPUT_COUNT = 5

  const inputNodes = []
  const hiddenNodes = []
  const outputNodes = []
  const pickTargets = []

  const sphereGeo = new THREE.SphereGeometry(0.22, 22, 22)

  // Layer 1: 14 sensory input neurons
  for (let k = 0; k < INPUT_COUNT; k++) {
    const y = 3.9 - (k / (INPUT_COUNT - 1)) * 7.8
    const z = (k % 2 === 0 ? 1 : -1) * 0.18
    const pos = new THREE.Vector3(-3.7, y, z)
    const mat = new THREE.MeshStandardMaterial({
      color: '#334155',
      emissive: '#0f172a',
      emissiveIntensity: 0.35,
      roughness: 0.28,
      metalness: 0.2,
    })
    const mesh = new THREE.Mesh(sphereGeo, mat)
    mesh.position.copy(pos)
    mesh.userData = { layer: 'input', index: k }
    neuronGroup.add(mesh)
    pickTargets.push(mesh)

    const label = makeDynamicSprite(256, 72, 1.82, 0.51)
    label.sprite.position.set(pos.x - 1.24, pos.y, pos.z)
    neuronGroup.add(label.sprite)

    const key = FEATURE_ORDER[k]
    drawLabelCanvas(label.canvas, FEATURE_LABELS[key] || key, '0.00', '#64748b', 'right')
    label.texture.needsUpdate = true

    inputNodes.push({ index: k, key, pos, mesh, mat, label })
  }

  // Layer 2: 12 softsign hidden neurons arranged in a 3D arc
  for (let j = 0; j < HIDDEN_COUNT; j++) {
    const y = 3.4 - (j / (HIDDEN_COUNT - 1)) * 6.8
    const angle = (j / (HIDDEN_COUNT - 1) - 0.5) * Math.PI * 0.85
    const z = Math.cos(angle) * 0.65 - 0.25
    const pos = new THREE.Vector3(0, y, z)
    const mat = new THREE.MeshStandardMaterial({
      color: '#475569',
      emissive: '#1e293b',
      emissiveIntensity: 0.4,
      roughness: 0.25,
      metalness: 0.25,
    })
    const mesh = new THREE.Mesh(sphereGeo, mat)
    mesh.position.copy(pos)
    mesh.userData = { layer: 'hidden', index: j }
    neuronGroup.add(mesh)
    pickTargets.push(mesh)
    hiddenNodes.push({ index: j, pos, mesh, mat })
  }

  // Layer 3: 5 output action Q / probability neurons + 3D halo & bar
  const haloGeo = new THREE.RingGeometry(0.32, 0.42, 28)
  for (let a = 0; a < OUTPUT_COUNT; a++) {
    const y = 2.6 - (a / (OUTPUT_COUNT - 1)) * 5.2
    const pos = new THREE.Vector3(3.6, y, 0)
    const mat = new THREE.MeshStandardMaterial({
      color: '#475569',
      emissive: '#1e293b',
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.2,
    })
    const mesh = new THREE.Mesh(sphereGeo, mat)
    mesh.position.copy(pos)
    mesh.userData = { layer: 'output', index: a }
    neuronGroup.add(mesh)
    pickTargets.push(mesh)

    const haloMat = new THREE.MeshBasicMaterial({
      color: '#ffbf36',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    })
    const halo = new THREE.Mesh(haloGeo, haloMat)
    halo.position.copy(pos)
    halo.visible = false
    neuronGroup.add(halo)

    const label = makeDynamicSprite(280, 72, 1.98, 0.51)
    label.sprite.position.set(pos.x + 1.38, pos.y, pos.z)
    neuronGroup.add(label.sprite)

    const actKey = ACTION_ORDER[a]
    drawLabelCanvas(label.canvas, ACTION_LABELS[actKey], '20.0% · Q 0.00', '#64748b', 'left')
    label.texture.needsUpdate = true

    outputNodes.push({ index: a, action: actKey, pos, mesh, mat, halo, haloMat, label })
  }

  // 228 Synaptic Connections (`14*12 + 12*5`) as dynamic vertex-colored LineSegments
  const TOTAL_EDGES = INPUT_COUNT * HIDDEN_COUNT + HIDDEN_COUNT * OUTPUT_COUNT
  const edgePositions = new Float32Array(TOTAL_EDGES * 6)
  const edgeColors = new Float32Array(TOTAL_EDGES * 6)

  let ptr = 0
  for (let j = 0; j < HIDDEN_COUNT; j++) {
    for (let k = 0; k < INPUT_COUNT; k++) {
      const p0 = inputNodes[k].pos
      const p1 = hiddenNodes[j].pos
      edgePositions[ptr] = p0.x
      edgePositions[ptr + 1] = p0.y
      edgePositions[ptr + 2] = p0.z
      edgePositions[ptr + 3] = p1.x
      edgePositions[ptr + 4] = p1.y
      edgePositions[ptr + 5] = p1.z
      ptr += 6
    }
  }
  for (let a = 0; a < OUTPUT_COUNT; a++) {
    for (let j = 0; j < HIDDEN_COUNT; j++) {
      const p0 = hiddenNodes[j].pos
      const p1 = outputNodes[a].pos
      edgePositions[ptr] = p0.x
      edgePositions[ptr + 1] = p0.y
      edgePositions[ptr + 2] = p0.z
      edgePositions[ptr + 3] = p1.x
      edgePositions[ptr + 4] = p1.y
      edgePositions[ptr + 5] = p1.z
      ptr += 6
    }
  }

  const edgeGeo = new THREE.BufferGeometry()
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3))
  const colorAttr = new THREE.BufferAttribute(edgeColors, 3)
  edgeGeo.setAttribute('color', colorAttr)

  const edgeMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const synapseLines = new THREE.LineSegments(edgeGeo, edgeMat)
  scene.add(synapseLines)

  // Animated forward-pass signal pulse particles
  const PULSE_COUNT = 32
  const pulseMeshes = []
  const pulseRoutes = []
  const pulseGeo = new THREE.SphereGeometry(0.065, 10, 10)
  for (let i = 0; i < PULSE_COUNT; i++) {
    const pm = new THREE.Mesh(
      pulseGeo,
      new THREE.MeshBasicMaterial({
        color: '#ffbf36',
        transparent: true,
        opacity: 0.9,
      }),
    )
    pm.visible = false
    scene.add(pm)
    pulseMeshes.push(pm)
  }

  let pulseStartMs = 0
  let lastThoughtRef = null
  let lastAttribRef = null
  let lastNetRef = null
  let hoveredNode = null
  let active = false
  let disposed = false
  let animId = 0

  function setEdgeColor(edgeIndex, r, g, b) {
    const base = edgeIndex * 6
    edgeColors[base] = r * 0.75
    edgeColors[base + 1] = g * 0.75
    edgeColors[base + 2] = b * 0.75
    edgeColors[base + 3] = r
    edgeColors[base + 4] = g
    edgeColors[base + 5] = b
  }

  function refreshVisuals() {
    const thought = lastThoughtRef
    const attrib = lastAttribRef
    const net = lastNetRef
    if (!thought || !attrib || !net) return

    const topSet = new Set(attrib.topDrivers.filter(d => Math.abs(d.contribution) > 1e-4).map(d => d.index))
    const chosenIdx = Math.max(0, ACTION_ORDER.indexOf(thought.chosen))
    const recordedIdx = thought.recorded != null ? ACTION_ORDER.indexOf(thought.recorded) : -1

    // Update 14 input neurons
    for (let k = 0; k < INPUT_COUNT; k++) {
      const node = inputNodes[k]
      const val = thought.inputs[k] || 0
      const isTop = topSet.has(k)
      const isHover = hoveredNode?.layer === 'input' && hoveredNode.index === k
      node.mesh.scale.setScalar(0.82 + val * 0.65 + (isHover ? 0.22 : 0))
      if (val > 0.01) {
        node.mat.color.set(isTop ? '#ffbf36' : '#38bdf8')
        node.mat.emissive.set(isTop ? '#d97706' : '#0284c7')
        node.mat.emissiveIntensity = 0.35 + val * 0.65
      } else {
        node.mat.color.set('#334155')
        node.mat.emissive.set('#0f172a')
        node.mat.emissiveIntensity = 0.2
      }
      const key = thought.features[k] || node.key
      const contrib = attrib.contributions[k] || 0
      const sub = `${val.toFixed(2)} · ${contrib >= 0 ? '+' : ''}${contrib.toFixed(2)}`
      const accent = isTop ? '#ffbf36' : val > 0.01 ? '#38bdf8' : '#64748b'
      drawLabelCanvas(node.label.canvas, FEATURE_LABELS[key] || key, sub, accent, 'right')
      node.label.texture.needsUpdate = true
    }

    // Update 12 hidden softsign neurons
    for (let j = 0; j < HIDDEN_COUNT; j++) {
      const node = hiddenNodes[j]
      const h = thought.hidden[j] || 0
      const mag = Math.abs(h)
      const isHover = hoveredNode?.layer === 'hidden' && hoveredNode.index === j
      node.mesh.scale.setScalar(0.78 + mag * 0.72 + (isHover ? 0.22 : 0))
      if (h >= 0) {
        node.mat.color.set('#2dd4bf')
        node.mat.emissive.set('#0d9488')
      } else {
        node.mat.color.set('#fb7185')
        node.mat.emissive.set('#be123c')
      }
      node.mat.emissiveIntensity = 0.22 + mag * 0.85
    }

    // Update 5 output action neurons
    for (let a = 0; a < OUTPUT_COUNT; a++) {
      const node = outputNodes[a]
      const prob = thought.probs[a] || 0
      const qVal = thought.q_values[a] || 0
      const isChosen = a === chosenIdx
      const isRecorded = a === recordedIdx && recordedIdx !== chosenIdx
      const isHover = hoveredNode?.layer === 'output' && hoveredNode.index === a
      node.mesh.scale.setScalar(0.86 + prob * 0.9 + (isHover ? 0.22 : 0))

      if (isChosen) {
        node.mat.color.set('#ffbf36')
        node.mat.emissive.set('#f59e0b')
        node.mat.emissiveIntensity = 0.9
        node.halo.visible = true
        node.haloMat.color.set('#ffbf36')
      } else if (isRecorded) {
        node.mat.color.set('#38bdf8')
        node.mat.emissive.set('#0284c7')
        node.mat.emissiveIntensity = 0.7
        node.halo.visible = true
        node.haloMat.color.set('#38bdf8')
      } else {
        node.mat.color.set('#475569')
        node.mat.emissive.set('#0f766e')
        node.mat.emissiveIntensity = 0.18 + prob * 0.5
        node.halo.visible = false
      }

      const title = `${ACTION_LABELS[node.action]}${isChosen ? ' ★' : isRecorded ? ' · 实执行' : ''}`
      const sub = `${(prob * 100).toFixed(1)}% · Q ${qVal >= 0 ? '+' : ''}${qVal.toFixed(2)}`
      const accent = isChosen ? '#ffbf36' : isRecorded ? '#38bdf8' : '#94a3b8'
      drawLabelCanvas(node.label.canvas, title, sub, accent, 'left')
      node.label.texture.needsUpdate = true
    }

    // Color 228 synapses by live signal flow (excitatory = teal, inhibitory = coral)
    let edgeIdx = 0
    const strongL1 = []
    for (let j = 0; j < HIDDEN_COUNT; j++) {
      for (let k = 0; k < INPUT_COUNT; k++) {
        const sig = attrib.edges1[j][k]
        const rawW = net.w1[j][k]
        const focusMatch =
          !hoveredNode ||
          (hoveredNode.layer === 'input' && hoveredNode.index === k) ||
          (hoveredNode.layer === 'hidden' && hoveredNode.index === j)
        const strength = Math.min(1, Math.abs(sig) * 1.45 + Math.abs(rawW) * 0.06)
        const alpha = focusMatch ? Math.max(0.03, strength) : 0.02
        if (sig >= 0) {
          setEdgeColor(edgeIdx, 0.12 * alpha, 0.85 * alpha, 0.76 * alpha)
        } else {
          setEdgeColor(edgeIdx, 0.98 * alpha, 0.36 * alpha, 0.48 * alpha)
        }
        if (Math.abs(sig) > 0.04) {
          strongL1.push({ k, j, mag: Math.abs(sig), pos: sig >= 0 })
        }
        edgeIdx++
      }
    }

    const strongL2 = []
    for (let a = 0; a < OUTPUT_COUNT; a++) {
      for (let j = 0; j < HIDDEN_COUNT; j++) {
        const sig = attrib.edges2[a][j]
        const intoChosen = a === chosenIdx
        const focusMatch =
          !hoveredNode ||
          (hoveredNode.layer === 'hidden' && hoveredNode.index === j) ||
          (hoveredNode.layer === 'output' && hoveredNode.index === a)
        const boost = intoChosen ? 1.6 : 0.65
        const strength = Math.min(1, Math.abs(sig) * boost + 0.04)
        const alpha = focusMatch ? strength : 0.02
        if (sig >= 0) {
          setEdgeColor(
            edgeIdx,
            (intoChosen ? 0.35 : 0.12) * alpha,
            0.9 * alpha,
            0.78 * alpha,
          )
        } else {
          setEdgeColor(edgeIdx, 0.98 * alpha, 0.38 * alpha, 0.48 * alpha)
        }
        if (intoChosen || Math.abs(sig) > 0.08) {
          strongL2.push({ j, a, mag: Math.abs(sig) * (intoChosen ? 2 : 0.8), pos: sig >= 0 })
        }
        edgeIdx++
      }
    }
    colorAttr.needsUpdate = true

    // Build top signal routes for animated forward-pass particles
    strongL1.sort((x, y) => y.mag - x.mag)
    strongL2.sort((x, y) => y.mag - x.mag)
    pulseRoutes.length = 0
    const half = PULSE_COUNT / 2
    for (let i = 0; i < half; i++) {
      const e1 = strongL1[i % Math.max(1, strongL1.length)]
      if (e1) {
        pulseRoutes.push({
          stage: 0,
          from: inputNodes[e1.k].pos,
          to: hiddenNodes[e1.j].pos,
          color: e1.pos ? '#2dd4bf' : '#fb7185',
          offset: (i / half) * 0.35,
        })
      }
    }
    for (let i = 0; i < half; i++) {
      const e2 = strongL2[i % Math.max(1, strongL2.length)]
      if (e2) {
        pulseRoutes.push({
          stage: 1,
          from: hiddenNodes[e2.j].pos,
          to: outputNodes[e2.a].pos,
          color: e2.a === chosenIdx && e2.pos ? '#ffbf36' : e2.pos ? '#2dd4bf' : '#fb7185',
          offset: (i / half) * 0.35,
        })
      }
    }
  }

  // Hover raycasting over 31 neurons
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()

  renderer.domElement.addEventListener('pointermove', e => {
    if (!lastThoughtRef || !lastAttribRef) return
    const rect = renderer.domElement.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    const hits = raycaster.intersectObjects(pickTargets, false)
    const nextHover = hits.length > 0 ? hits[0].object.userData : null

    const changed =
      nextHover?.layer !== hoveredNode?.layer || nextHover?.index !== hoveredNode?.index
    hoveredNode = nextHover
    if (changed) refreshVisuals()

    if (!hoveredNode) {
      renderer.domElement.style.cursor = 'grab'
      onHoverNeuron(null)
      return
    }
    renderer.domElement.style.cursor = 'pointer'
    const relX = e.clientX - rect.left
    const relY = e.clientY - rect.top

    if (hoveredNode.layer === 'input') {
      const item = lastAttribRef.items[hoveredNode.index]
      onHoverNeuron({
        x: relX,
        y: relY,
        title: `输入特征 x[${item.index}] · ${item.label}`,
        detail: `观测值 ${item.input.toFixed(3)} · ∂Q/∂x = ${item.gradient >= 0 ? '+' : ''}${item.gradient.toFixed(3)} · 归因贡献 ${item.contribution >= 0 ? '+' : ''}${item.contribution.toFixed(3)}`,
      })
    } else if (hoveredNode.layer === 'hidden') {
      const j = hoveredNode.index
      const z = lastThoughtRef.pre_hidden[j]
      const h = lastThoughtRef.hidden[j]
      onHoverNeuron({
        x: relX,
        y: relY,
        title: `隐藏神经元 H${j} (Softsign)`,
        detail: `线性加权 z = ${z >= 0 ? '+' : ''}${z.toFixed(3)} · 激活输出 h = ${h >= 0 ? '+' : ''}${h.toFixed(3)}`,
      })
    } else {
      const a = hoveredNode.index
      const act = ACTION_ORDER[a]
      onHoverNeuron({
        x: relX,
        y: relY,
        title: `输出神经元 · ${ACTION_LABELS[act]}`,
        detail: `动作价值 Q = ${lastThoughtRef.q_values[a].toFixed(3)} · Softmax 显示权重 ${(lastThoughtRef.probs[a] * 100).toFixed(1)}%`,
      })
    }
  })

  renderer.domElement.addEventListener('pointerleave', () => {
    if (hoveredNode) {
      hoveredNode = null
      refreshVisuals()
    }
    onHoverNeuron(null)
  })

  renderer.domElement.addEventListener('dblclick', () => {
    resetView()
  })

  function animate(nowMs) {
    if (disposed || !active) {
      animId = 0
      return
    }
    animId = requestAnimationFrame(animate)

    // Keep output halos facing camera
    for (const out of outputNodes) {
      if (out.halo.visible) out.halo.quaternion.copy(camera.quaternion)
    }

    // Animate forward-pass signal pulses continuously with extra burst on tick change
    const elapsed = ((nowMs - pulseStartMs) * 0.00095) % 1.35
    for (let i = 0; i < PULSE_COUNT; i++) {
      const mesh = pulseMeshes[i]
      const route = pulseRoutes[i]
      if (!route) {
        mesh.visible = false
        continue
      }
      const localWindow = route.stage === 0 ? elapsed * 1.8 - route.offset : (elapsed - 0.38) * 1.8 - route.offset
      if (localWindow >= 0 && localWindow <= 1) {
        mesh.visible = true
        mesh.position.lerpVectors(route.from, route.to, localWindow)
        mesh.material.color.set(route.color)
        mesh.material.opacity = Math.sin(localWindow * Math.PI) * 0.95
      } else {
        mesh.visible = false
      }
    }

    controls.update()
    renderer.render(scene, camera)
  }

  function ensureLoop() {
    if (active && !disposed && !animId) {
      animId = requestAnimationFrame(animate)
    }
  }

  function resize() {
    if (disposed) return
    const w = Math.max(1, container.clientWidth)
    const h = Math.max(1, container.clientHeight)
    camera.aspect = w / h
    if (!manualCamera && w > 1 && h > 1) resetView()
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    if (active) renderer.render(scene, camera)
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  if (ro) ro.observe(container)

  function setActive(flag) {
    active = Boolean(flag)
    if (active) {
      resize()
      ensureLoop()
    } else if (animId) {
      cancelAnimationFrame(animId)
      animId = 0
    }
  }

  function update(thought, attrib, net) {
    lastThoughtRef = thought
    lastAttribRef = attrib
    lastNetRef = net
    pulseStartMs = performance.now()
    refreshVisuals()
    if (active) renderer.render(scene, camera)
  }

  function resetView() {
    controls.target.set(0, 0, 0)
    manualCamera = false
    camera.position.set(0.2, 0.4, Math.max(12.6, 17.35 / camera.aspect))
    controls.update()
  }

  function dispose() {
    disposed = true
    if (animId) cancelAnimationFrame(animId)
    if (ro) ro.disconnect()
    controls.dispose()
    sphereGeo.dispose()
    haloGeo.dispose()
    pulseGeo.dispose()
    edgeGeo.dispose()
    renderer.dispose()
  }

  return {
    supported: true,
    setActive,
    update,
    resetView,
    resize,
    dispose,
  }
}
