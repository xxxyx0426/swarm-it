// Three.js 3D Warehouse Stage Renderer.
// Visibility and material modes are driven declaratively by MODES[mode].layers.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  MODES,
  ACTION_ORDER,
  ACTION_LABELS,
  ACTION_VECTORS,
  OUTCOME_LABELS,
  REJECTED_OUTCOMES,
  TILE_LABELS,
  robotColor,
  analyzeVision,
} from './model.js'

function makeHazardTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#f59e0b'
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = '#1e293b'
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i + 16, 0)
    ctx.lineTo(i - 48, 128)
    ctx.lineTo(i - 64, 128)
    ctx.closePath()
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeBadgeSprite(text, bgColor, textColor = '#0f172a') {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, 128, 64)
  ctx.fillStyle = bgColor
  ctx.beginPath()
  ctx.roundRect(14, 10, 100, 44, 14)
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'
  ctx.stroke()
  ctx.fillStyle = textColor
  ctx.font = 'bold 36px "Bahnschrift", "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, 33, 90)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(1.15, 0.575, 1)
  sprite.renderOrder = 8
  return sprite
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI
  if (diff < -Math.PI) diff += Math.PI * 2
  return a + diff * t
}

function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

export function createWarehouse3D(container, callbacks = {}) {
  const { onSelectRobot = () => {}, onInjectClosure = () => {}, onHover = () => {} } = callbacks

  let renderer = null
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  } catch {
    container.innerHTML =
      '<div class="webgl-fallback">当前环境无法初始化 WebGL 3D 渲染上下文，请开启浏览器硬件加速后重试。</div>'
    return {
      supported: false,
      setTrace() {},
      setState() {},
      setCameraPreset() {},
      setBlockMode() {},
      resize() {},
      dispose() {},
    }
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.domElement.setAttribute('aria-label', '3D 立体仓储与多智能体仿真舞台')
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0c1720')
  scene.fog = new THREE.FogExp2('#0c1720', 0.009)

  const camera = new THREE.PerspectiveCamera(44, 16 / 10, 0.1, 180)
  camera.position.set(0, 14, 15)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.maxPolarAngle = Math.PI * 0.48
  controls.minDistance = 3
  controls.maxDistance = 280
  camera.far = 480
  let manualCamera = false
  controls.addEventListener('start', () => { manualCamera = true })

  // Studio + industrial warehouse lighting
  const hemi = new THREE.HemisphereLight('#d9eeff', '#526b7b', 1.64)
  scene.add(hemi)

  const dirLight = new THREE.DirectionalLight('#fff7e8', 2.25)
  dirLight.position.set(14, 24, 12)
  dirLight.castShadow = true
  dirLight.shadow.mapSize.set(2048, 2048)
  dirLight.shadow.camera.near = 2
  dirLight.shadow.camera.far = 75
  const dCam = 24
  dirLight.shadow.camera.left = -dCam
  dirLight.shadow.camera.right = dCam
  dirLight.shadow.camera.top = dCam
  dirLight.shadow.camera.bottom = -dCam
  dirLight.shadow.bias = -0.0006
  scene.add(dirLight)

  const rimLight = new THREE.DirectionalLight('#38bdf8', 0.55)
  rimLight.position.set(-16, 12, -14)
  scene.add(rimLight)

  // Persistent layer groups
  const worldGroup = new THREE.Group()
  const staticGroup = new THREE.Group()
  const rackGroup = new THREE.Group()
  const jobGroup = new THREE.Group()
  const closureGroup = new THREE.Group()
  const robotGroup = new THREE.Group()
  const trailGroup = new THREE.Group()
  const targetGroup = new THREE.Group()
  const actionGroup = new THREE.Group()
  const outcomeGroup = new THREE.Group()
  const visionGroup = new THREE.Group()
  const radioGroup = new THREE.Group()
  const compassGroup = new THREE.Group()
  const previewGroup = new THREE.Group()

  worldGroup.add(
    staticGroup,
    rackGroup,
    jobGroup,
    closureGroup,
    trailGroup,
    targetGroup,
    visionGroup,
    radioGroup,
    compassGroup,
    actionGroup,
    outcomeGroup,
    robotGroup,
    previewGroup,
  )
  scene.add(worldGroup)

  // Shared materials and reusable textures/geometries
  const hazardTex = makeHazardTexture()
  const uprightMat = new THREE.MeshStandardMaterial({
    color: '#2563eb',
    roughness: 0.42,
    metalness: 0.55,
  })
  const beamMat = new THREE.MeshStandardMaterial({
    color: '#ea580c',
    roughness: 0.38,
    metalness: 0.35,
  })
  const ghostWireMat = new THREE.LineBasicMaterial({
    color: '#60a5fa',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  })
  const palletMat = new THREE.MeshStandardMaterial({ color: '#925f34', roughness: 0.82 })
  const crateMat = new THREE.MeshStandardMaterial({ roughness: 0.58, metalness: 0.08 })

  // Hover preview barrier for temporary roadblock injection
  const previewMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.52, 0.86),
    new THREE.MeshStandardMaterial({
      color: '#f43f5e',
      emissive: '#f43f5e',
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  )
  previewMesh.position.y = 0.26
  previewMesh.visible = false
  previewGroup.add(previewMesh)

  // Compass group built once and transformed around selected robot
  const compassParts = buildCompassVisual(compassGroup)

  let currentTrace = null
  let derived = null
  let floorHitPlane = null
  let ghostWireframe = null
  let crateInstanced = null
  let palletInstanced = null
  let robotEntries = []

  let viewState = {
    mode: 'warehouse',
    tick: 0,
    phase: 0,
    selected: 0,
    thought: null,
    cameraPreset: 'orbit',
    blockMode: false,
  }

  let hoveredCell = null
  let hoveredRobot = -1
  let disposed = false
  let animId = 0

  function wx(x) {
    return derived ? x - (derived.width - 1) / 2 : x
  }
  function wz(y) {
    return derived ? y - (derived.height - 1) / 2 : y
  }
  function gridFromWorld(pt) {
    if (!derived) return null
    const x = Math.round(pt.x + (derived.width - 1) / 2)
    const y = Math.round(pt.z + (derived.height - 1) / 2)
    if (x < 0 || y < 0 || x >= derived.width || y >= derived.height) return null
    return { x, y }
  }

  function clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0]
      group.remove(child)
      child.traverse?.(obj => {
        if (obj.geometry && !obj.userData?.sharedGeo) obj.geometry.dispose?.()
        if (obj.material && !obj.userData?.sharedMat) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const m of mats) {
            if (m?.map && !obj.userData?.sharedTex) m.map.dispose?.()
            m?.dispose?.()
          }
        }
      })
    }
  }

  function buildStaticMap() {
    clearGroup(staticGroup)
    clearGroup(rackGroup)
    ghostWireframe = null
    crateInstanced = null
    palletInstanced = null
    floorHitPlane = null
    if (!derived || !currentTrace) return

    const { width, height, floors, walls } = derived

    // Base warehouse concrete slab + safety border
    const slabGeo = new THREE.BoxGeometry(width + 1.2, 0.24, height + 1.2)
    const slabMat = new THREE.MeshStandardMaterial({
      color: '#13212c',
      roughness: 0.88,
      metalness: 0.12,
    })
    const slab = new THREE.Mesh(slabGeo, slabMat)
    slab.position.y = -0.14
    slab.receiveShadow = true
    staticGroup.add(slab)

    // Invisible raycast plane at y = 0
    const planeGeo = new THREE.PlaneGeometry(width, height)
    planeGeo.rotateX(-Math.PI / 2)
    floorHitPlane = new THREE.Mesh(
      planeGeo,
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    staticGroup.add(floorHitPlane)

    // Instanced epoxy floor tiles
    if (floors.length > 0) {
      const tileGeo = new THREE.BoxGeometry(0.94, 0.03, 0.94)
      const tileMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.75,
        metalness: 0.15,
      })
      const tileMesh = new THREE.InstancedMesh(tileGeo, tileMat, floors.length)
      tileMesh.receiveShadow = true
      const dummy = new THREE.Object3D()
      const color = new THREE.Color()
      floors.forEach((cell, idx) => {
        dummy.position.set(wx(cell.x), -0.005, wz(cell.y))
        dummy.updateMatrix()
        tileMesh.setMatrixAt(idx, dummy.matrix)
        const checker = (cell.x + cell.y) % 2 === 0 ? '#304956' : '#34515e'
        color.set(checker)
        tileMesh.setColorAt(idx, color)
      })
      tileMesh.instanceMatrix.needsUpdate = true
      if (tileMesh.instanceColor) tileMesh.instanceColor.needsUpdate = true
      staticGroup.add(tileMesh)
    }

    // Multi-tier industrial 3D storage racks on `#` cells
    if (walls.length > 0) {
      const postGeo = new THREE.BoxGeometry(0.08, 1.56, 0.08)
      postGeo.userData = { sharedGeo: true }
      const postMesh = new THREE.InstancedMesh(postGeo, uprightMat, walls.length * 4)
      postMesh.castShadow = true
      postMesh.receiveShadow = true
      postMesh.userData = { sharedMat: true }

      const beamGeo = new THREE.BoxGeometry(0.88, 0.055, 0.86)
      const beamMesh = new THREE.InstancedMesh(beamGeo, beamMat, walls.length * 3)
      beamMesh.castShadow = true
      beamMesh.receiveShadow = true
      beamMesh.userData = { sharedMat: true }

      // Ghost wireframe boxes for clean blueprint look in paths/neural modes
      const ghostPositions = []
      const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.88, 1.54, 0.88))
      const edgeArr = boxEdges.attributes.position.array

      // Count pallets and crates deterministically from wall hash
      const crateSpecs = []
      const cratePalette = ['#d99b52', '#c8843f', '#0d9488', '#3b82f6', '#eab308', '#64748b']
      const shelfHeights = [0.16, 0.66, 1.16]

      const dummy = new THREE.Object3D()
      let postIdx = 0
      let beamIdx = 0

      for (const wall of walls) {
        const cx = wx(wall.x)
        const cz = wz(wall.y)

        for (const ox of [-0.4, 0.4]) {
          for (const oz of [-0.4, 0.4]) {
            dummy.position.set(cx + ox, 0.78, cz + oz)
            dummy.rotation.set(0, 0, 0)
            dummy.scale.set(1, 1, 1)
            dummy.updateMatrix()
            postMesh.setMatrixAt(postIdx++, dummy.matrix)
          }
        }

        for (let tier = 0; tier < 3; tier++) {
          const sy = shelfHeights[tier]
          dummy.position.set(cx, sy, cz)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          beamMesh.setMatrixAt(beamIdx++, dummy.matrix)

          const h = (wall.hash >>> (tier * 5)) & 31
          if (h % 5 !== 0) {
            const twoBoxes = (h & 3) !== 0
            if (twoBoxes) {
              crateSpecs.push({
                x: cx - 0.19,
                y: sy + 0.04,
                z: cz,
                sx: 0.34,
                sy: 0.26 + ((h & 4) ? 0.05 : 0),
                sz: 0.64,
                color: cratePalette[(h + tier) % cratePalette.length],
              })
              crateSpecs.push({
                x: cx + 0.19,
                y: sy + 0.04,
                z: cz,
                sx: 0.34,
                sy: 0.24 + ((h & 8) ? 0.06 : 0),
                sz: 0.62,
                color: cratePalette[(h + tier + 2) % cratePalette.length],
              })
            } else {
              crateSpecs.push({
                x: cx,
                y: sy + 0.04,
                z: cz,
                sx: 0.66,
                sy: 0.3,
                sz: 0.66,
                color: cratePalette[(h + tier + 1) % cratePalette.length],
              })
            }
          }
        }

        for (let i = 0; i < edgeArr.length; i += 3) {
          ghostPositions.push(edgeArr[i] + cx, edgeArr[i + 1] + 0.77, edgeArr[i + 2] + cz)
        }
      }

      boxEdges.dispose()
      postMesh.instanceMatrix.needsUpdate = true
      beamMesh.instanceMatrix.needsUpdate = true
      rackGroup.add(postMesh, beamMesh)

      const ghostGeo = new THREE.BufferGeometry()
      ghostGeo.setAttribute('position', new THREE.Float32BufferAttribute(ghostPositions, 3))
      ghostWireframe = new THREE.LineSegments(ghostGeo, ghostWireMat)
      ghostWireframe.userData = { sharedMat: true }
      rackGroup.add(ghostWireframe)

      if (crateSpecs.length > 0) {
        const palletGeo = new THREE.BoxGeometry(1, 0.045, 1)
        palletInstanced = new THREE.InstancedMesh(palletGeo, palletMat, crateSpecs.length)
        palletInstanced.userData = { sharedMat: true }

        const boxGeo = new THREE.BoxGeometry(1, 1, 1)
        crateInstanced = new THREE.InstancedMesh(boxGeo, crateMat, crateSpecs.length)
        crateInstanced.castShadow = true
        crateInstanced.receiveShadow = true
        crateInstanced.userData = { sharedMat: true }

        const c = new THREE.Color()
        crateSpecs.forEach((spec, idx) => {
          dummy.position.set(spec.x, spec.y + 0.02, spec.z)
          dummy.scale.set(spec.sx + 0.04, 1, spec.sz + 0.04)
          dummy.updateMatrix()
          palletInstanced.setMatrixAt(idx, dummy.matrix)

          dummy.position.set(spec.x, spec.y + 0.045 + spec.sy / 2, spec.z)
          dummy.scale.set(spec.sx, spec.sy, spec.sz)
          dummy.updateMatrix()
          crateInstanced.setMatrixAt(idx, dummy.matrix)
          c.set(spec.color)
          crateInstanced.setColorAt(idx, c)
        })
        palletInstanced.instanceMatrix.needsUpdate = true
        crateInstanced.instanceMatrix.needsUpdate = true
        if (crateInstanced.instanceColor) crateInstanced.instanceColor.needsUpdate = true
        rackGroup.add(palletInstanced, crateInstanced)
      }
    }
  }

  function buildRobots() {
    clearGroup(robotGroup)
    robotEntries = []
    if (!derived) return

    const wheelGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.06, 14)
    wheelGeo.rotateZ(Math.PI / 2)
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 })
    const chassisGeo = new THREE.BoxGeometry(0.62, 0.14, 0.72)
    const cowlGeo = new THREE.BoxGeometry(0.54, 0.11, 0.62)
    const domeGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.08, 16)
    const ledGeo = new THREE.BoxGeometry(0.38, 0.045, 0.04)
    const cargoGeo = new THREE.BoxGeometry(0.42, 0.28, 0.42)
    const ringGeo = new THREE.RingGeometry(0.44, 0.54, 32)
    ringGeo.rotateX(-Math.PI / 2)

    for (let id = 0; id < derived.agentCount; id++) {
      const hex = robotColor(id)
      const root = new THREE.Group()
      root.userData = { robotId: id }

      const bodyGroup = new THREE.Group()
      root.add(bodyGroup)

      const chassisMat = new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.45,
        metalness: 0.6,
      })
      const chassis = new THREE.Mesh(chassisGeo.clone(), chassisMat)
      chassis.position.y = 0.12
      chassis.castShadow = true
      chassis.receiveShadow = true
      chassis.userData = { robotId: id }
      bodyGroup.add(chassis)

      const cowlMat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.3,
        metalness: 0.25,
      })
      const cowl = new THREE.Mesh(cowlGeo.clone(), cowlMat)
      cowl.position.y = 0.22
      cowl.castShadow = true
      cowl.userData = { robotId: id }
      bodyGroup.add(cowl)

      const domeMat = new THREE.MeshStandardMaterial({
        color: '#334155',
        metalness: 0.7,
        roughness: 0.2,
      })
      const dome = new THREE.Mesh(domeGeo.clone(), domeMat)
      dome.position.set(0, 0.3, -0.14)
      dome.userData = { robotId: id }
      bodyGroup.add(dome)

      // Front LED strip faces -Z (North at rotation.y = 0)
      const ledMat = new THREE.MeshStandardMaterial({
        color: '#e0f2fe',
        emissive: '#38bdf8',
        emissiveIntensity: 1.4,
      })
      const led = new THREE.Mesh(ledGeo.clone(), ledMat)
      led.position.set(0, 0.16, -0.365)
      bodyGroup.add(led)

      for (const wxOff of [-0.31, 0.31]) {
        for (const wzOff of [-0.21, 0.21]) {
          const w = new THREE.Mesh(wheelGeo.clone(), wheelMat.clone())
          w.position.set(wxOff, 0.085, wzOff)
          bodyGroup.add(w)
        }
      }

      // Carried cargo box on lift deck
      const cargoMat = new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#b45309',
        emissiveIntensity: 0.18,
        roughness: 0.5,
      })
      const cargo = new THREE.Mesh(cargoGeo.clone(), cargoMat)
      cargo.position.set(0, 0.42, 0.03)
      cargo.castShadow = true
      cargo.visible = false
      cargo.userData = { robotId: id }
      bodyGroup.add(cargo)

      // Selection / status halo on floor
      const ringMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const selectRing = new THREE.Mesh(ringGeo.clone(), ringMat)
      selectRing.position.y = 0.02
      selectRing.visible = false
      root.add(selectRing)

      const badge = makeBadgeSprite(`#${id}`, hex)
      badge.position.set(0, 1.1, 0)
      root.add(badge)

      const startPos = currentTrace.scenario.starts[id]
      root.position.set(wx(startPos.x), 0, wz(startPos.y))
      robotGroup.add(root)

      robotEntries.push({
        id,
        hex,
        root,
        bodyGroup,
        chassisMat,
        cowlMat,
        ledMat,
        cargo,
        selectRing,
        ringMat,
        badge,
        heading: 0,
      })
    }

    wheelGeo.dispose()
    chassisGeo.dispose()
    cowlGeo.dispose()
    domeGeo.dispose()
    ledGeo.dispose()
    cargoGeo.dispose()
    ringGeo.dispose()
  }

  function applyRackLayerStyle(modeConfig) {
    const rackStyle = modeConfig.layers.racks
    if (rackStyle === 'solid') {
      uprightMat.transparent = false
      uprightMat.opacity = 1
      uprightMat.depthWrite = true
      uprightMat.color.set('#2563eb')
      beamMat.transparent = false
      beamMat.opacity = 1
      beamMat.depthWrite = true
      beamMat.color.set('#ea580c')
      if (ghostWireframe) ghostWireframe.visible = false
    } else if (rackStyle === 'ghost') {
      uprightMat.transparent = true
      uprightMat.opacity = 0.11
      uprightMat.depthWrite = false
      uprightMat.color.set('#38bdf8')
      beamMat.transparent = true
      beamMat.opacity = 0.09
      beamMat.depthWrite = false
      beamMat.color.set('#60a5fa')
      if (ghostWireframe) {
        ghostWireframe.visible = true
        ghostWireMat.opacity = 0.24
      }
    } else {
      // 'dim' for vision mode
      uprightMat.transparent = true
      uprightMat.opacity = 0.34
      uprightMat.depthWrite = true
      uprightMat.color.set('#1e293b')
      beamMat.transparent = true
      beamMat.opacity = 0.28
      beamMat.depthWrite = true
      beamMat.color.set('#334155')
      if (ghostWireframe) {
        ghostWireframe.visible = true
        ghostWireMat.opacity = 0.12
      }
    }
    const showCrates = Boolean(modeConfig.layers.crates)
    if (crateInstanced) crateInstanced.visible = showCrates
    if (palletInstanced) palletInstanced.visible = showCrates
  }

  function rebuildTickOverlays() {
    clearGroup(jobGroup)
    clearGroup(closureGroup)
    clearGroup(trailGroup)
    clearGroup(targetGroup)
    clearGroup(actionGroup)
    clearGroup(outcomeGroup)
    clearGroup(visionGroup)
    clearGroup(radioGroup)

    if (!currentTrace || !derived) {
      compassGroup.visible = false
      return
    }

    const modeConfig = MODES[viewState.mode] || MODES.warehouse
    const layers = modeConfig.layers
    applyRackLayerStyle(modeConfig)

    const tick = Math.max(0, Math.min(viewState.tick, currentTrace.records.length - 1))
    const record = currentTrace.records[tick]
    const nextRecord = tick + 1 < currentTrace.records.length ? currentTrace.records[tick + 1] : null
    const selected = Math.max(0, Math.min(viewState.selected, derived.agentCount - 1))

    // 1. Active pickup crates & dropoff pads
    if (layers.jobs) {
      const pads = derived.padsByTick[tick] || { pickups: [], dropoffs: [] }
      for (const p of pads.pickups) {
        const g = new THREE.Group()
        g.position.set(wx(p.x), 0.02, wz(p.y))
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.32, 0.44, 24),
          new THREE.MeshBasicMaterial({
            color: '#ffbf36',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          }),
        )
        ring.rotateX(-Math.PI / 2)
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.28, 0.32),
          new THREE.MeshStandardMaterial({
            color: '#ffbf36',
            emissive: '#d97706',
            emissiveIntensity: 0.45,
            roughness: 0.35,
          }),
        )
        box.position.y = 0.2
        box.rotation.y = Math.PI / 4
        box.castShadow = true
        g.add(ring, box)
        jobGroup.add(g)
      }

      for (const d of pads.dropoffs) {
        const g = new THREE.Group()
        g.position.set(wx(d.x), 0.022, wz(d.y))
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(d.pending ? 0.34 : 0.26, 0.44, 28),
          new THREE.MeshBasicMaterial({
            color: '#14b8a6',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: d.pending ? 0.38 : 0.92,
          }),
        )
        ring.rotateX(-Math.PI / 2)
        g.add(ring)
        if (!d.pending) {
          const beacon = new THREE.Mesh(
            new THREE.CylinderGeometry(0.28, 0.34, 0.28, 20, 1, true),
            new THREE.MeshBasicMaterial({
              color: '#2dd4bf',
              transparent: true,
              opacity: 0.24,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          )
          beacon.position.y = 0.14
          g.add(beacon)
        }
        jobGroup.add(g)
      }
    }

    // 2. Dynamic roadblock hazard barriers (`frame.closed`)
    if (layers.closures) {
      for (const c of record.frame.closed) {
        const g = new THREE.Group()
        g.position.set(wx(c.x), 0, wz(c.y))
        const basePad = new THREE.Mesh(
          new THREE.BoxGeometry(0.88, 0.04, 0.88),
          new THREE.MeshBasicMaterial({
            color: '#f43f5e',
            transparent: true,
            opacity: 0.28,
          }),
        )
        basePad.position.y = 0.02
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(0.82, 0.24, 0.16),
          new THREE.MeshStandardMaterial({
            map: hazardTex,
            roughness: 0.5,
          }),
        )
        bar.userData = { sharedTex: true }
        bar.position.y = 0.34
        bar.castShadow = true
        const legGeo = new THREE.BoxGeometry(0.08, 0.38, 0.28)
        const legMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 })
        const legL = new THREE.Mesh(legGeo, legMat)
        legL.position.set(-0.32, 0.19, 0)
        const legR = new THREE.Mesh(legGeo.clone(), legMat.clone())
        legR.position.set(0.32, 0.19, 0)
        const lamp = new THREE.Mesh(
          new THREE.SphereGeometry(0.075, 12, 12),
          new THREE.MeshBasicMaterial({ color: '#fb7185' }),
        )
        lamp.position.set(0, 0.52, 0)
        lamp.userData = { pulseLamp: true }
        g.add(basePad, bar, legL, legR, lamp)
        closureGroup.add(g)
      }
    }

    // 3. Past 3D trails (`layers.trails`)
    if (layers.trails && tick > 0) {
      for (let id = 0; id < derived.agentCount; id++) {
        const isSel = id === selected
        const rawTrail = derived.trails[id]
        const pts = []
        const yOff = 0.055 + (id % 5) * 0.012 + (isSel ? 0.03 : 0)
        for (let k = 0; k <= tick; k++) {
          const p = rawTrail[k]
          const prev = k > 0 ? rawTrail[k - 1] : null
          if (!prev || prev.x !== p.x || prev.y !== p.y) {
            pts.push(new THREE.Vector3(wx(p.x), yOff, wz(p.y)))
          }
        }
        if (pts.length >= 2) {
          const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.12)
          const segs = Math.min(220, Math.max(12, pts.length * 4))
          const radius = isSel ? 0.048 : 0.026
          const tubeGeo = new THREE.TubeGeometry(curve, segs, radius, 6, false)
          const tubeMat = new THREE.MeshBasicMaterial({
            color: robotColor(id),
            transparent: true,
            opacity: layers.robots === 'focus' && !isSel ? 0.25 : isSel ? 0.95 : 0.68,
          })
          trailGroup.add(new THREE.Mesh(tubeGeo, tubeMat))
        }
      }
    }

    // 4. Dashed target navigation lines (`layers.targets`)
    if (layers.targets) {
      for (let id = 0; id < derived.agentCount; id++) {
        if (layers.robots === 'focus' && id !== selected) continue
        const r = record.frame.robots[id]
        if (!r.target) continue
        const startV = new THREE.Vector3(wx(r.position.x), 0.12, wz(r.position.y))
        const endV = new THREE.Vector3(wx(r.target.x), 0.12, wz(r.target.y))
        if (startV.distanceToSquared(endV) < 0.01) continue
        const lineGeo = new THREE.BufferGeometry().setFromPoints([startV, endV])
        const lineMat = new THREE.LineDashedMaterial({
          color: r.carrying ? '#2dd4bf' : '#fbbf24',
          dashSize: 0.22,
          gapSize: 0.14,
          transparent: true,
          opacity: id === selected ? 0.92 : 0.52,
        })
        const line = new THREE.Line(lineGeo, lineMat)
        line.computeLineDistances()
        targetGroup.add(line)
      }
    }

    // 5. Next-step 3D action & broadcast intent arrows (`layers.actions`)
    if (layers.actions && nextRecord && nextRecord.actions.length === derived.agentCount) {
      for (let id = 0; id < derived.agentCount; id++) {
        if (layers.robots === 'focus' && id !== selected) continue
        const r = record.frame.robots[id]
        const act = nextRecord.actions[id]
        if (!act) continue
        const cx = wx(r.position.x)
        const cz = wz(r.position.y)

        if (act.direction && act.direction !== 'Wait') {
          const arrow = makeActionArrow(act.direction, '#ffbf36', 0.92, 1)
          arrow.position.set(cx, 0.34, cz)
          actionGroup.add(arrow)
        } else {
          const waitRing = new THREE.Mesh(
            new THREE.RingGeometry(0.18, 0.25, 20),
            new THREE.MeshBasicMaterial({
              color: '#94a3b8',
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.75,
            }),
          )
          waitRing.rotateX(-Math.PI / 2)
          waitRing.position.set(cx, 0.44, cz)
          actionGroup.add(waitRing)
        }

        if (act.intent && act.intent !== 'Wait') {
          const vec = ACTION_VECTORS[act.direction] || { dx: 0, dy: 0 }
          const intentArrow = makeActionArrow(act.intent, '#38bdf8', 0.65, 0.78)
          intentArrow.position.set(cx + vec.dx * 0.45, 0.44, cz + vec.dy * 0.45)
          actionGroup.add(intentArrow)
        }
      }
    }

    // 6. Conflict / rejection beacons (`layers.outcomes`)
    if (layers.outcomes && nextRecord) {
      const deadlockLimit = currentTrace.scenario.settings.deadlock
      for (let id = 0; id < derived.agentCount; id++) {
        const r = nextRecord.frame.robots[id]
        const rejected = REJECTED_OUTCOMES.has(r.last)
        const deadlocked = r.stall >= deadlockLimit
        if (!rejected && !deadlocked) continue
        const cx = wx(r.position.x)
        const cz = wz(r.position.y)
        const ringColor = deadlocked ? '#ef4444' : '#fb7185'
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.46, 0.6, 24),
          new THREE.MeshBasicMaterial({
            color: ringColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.88,
          }),
        )
        ring.rotateX(-Math.PI / 2)
        ring.position.set(cx, 0.04, cz)
        outcomeGroup.add(ring)

        const label = deadlocked ? '停滞' : OUTCOME_LABELS[r.last] || r.last
        const tag = makeBadgeSprite(label.slice(0, 4), '#be123c', '#ffffff')
        tag.position.set(cx, 1.78, cz)
        outcomeGroup.add(tag)
      }
    }

    // 7. Local sensory vision grid + occlusion fog + sensor noise discrepancy (`layers.vision`)
    if (layers.vision) {
      const vis = analyzeVision(currentTrace, tick, selected)
      const side = vis.side
      const boundary = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-side / 2, 0, -side / 2),
          new THREE.Vector3(side / 2, 0, -side / 2),
          new THREE.Vector3(side / 2, 0, side / 2),
          new THREE.Vector3(-side / 2, 0, side / 2),
        ]),
        new THREE.LineBasicMaterial({ color: '#2dd4bf', transparent: true, opacity: 0.9 }),
      )
      boundary.position.set(wx(vis.center.x), 0.06, wz(vis.center.y))
      visionGroup.add(boundary)

      for (const cell of vis.cells) {
        if (!cell.inside) continue
        const cx = wx(cell.x)
        const cz = wz(cell.y)

        if (cell.unknown) {
          // Volumetric dark occlusion / packet-loss fog block
          const fog = new THREE.Mesh(
            new THREE.BoxGeometry(0.88, 0.72, 0.88),
            new THREE.MeshStandardMaterial({
              color: '#0f172a',
              roughness: 0.95,
              transparent: true,
              opacity: 0.68,
              depthWrite: false,
            }),
          )
          fog.position.set(cx, 0.36, cz)
          visionGroup.add(fog)
        } else {
          let tileColor = '#2dd4bf'
          let opacity = 0.24
          if (cell.perceived === '#') {
            tileColor = '#60a5fa'
            opacity = 0.38
          } else if (cell.perceived === '!') {
            tileColor = '#f43f5e'
            opacity = 0.45
          } else if (cell.perceived === 'o') {
            tileColor = '#38bdf8'
            opacity = 0.42
          } else if (cell.perceived === '@') {
            tileColor = '#fbbf24'
            opacity = 0.45
          }
          const pad = new THREE.Mesh(
            new THREE.PlaneGeometry(0.88, 0.88),
            new THREE.MeshBasicMaterial({
              color: tileColor,
              transparent: true,
              opacity,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          )
          pad.rotateX(-Math.PI / 2)
          pad.position.set(cx, 0.035, cz)
          visionGroup.add(pad)
        }

        if (cell.noisy) {
          // Pulsing coral-amber discrepancy beacon where sensor noise flipped perception vs ground truth
          const noiseEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 0.42, 0.9))
          const noiseFrame = new THREE.LineSegments(
            noiseEdges,
            new THREE.LineBasicMaterial({ color: '#fb7185' }),
          )
          noiseFrame.position.set(cx, 0.22, cz)
          const noisePad = new THREE.Mesh(
            new THREE.RingGeometry(0.24, 0.4, 4),
            new THREE.MeshBasicMaterial({
              color: '#fb7185',
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.88,
            }),
          )
          noisePad.rotateX(-Math.PI / 2)
          noisePad.position.set(cx, 0.055, cz)
          visionGroup.add(noiseFrame, noisePad)
        }
      }
    }

    // 8. Radio range Manhattan diamond & parabolic message arcs (`layers.radio`)
    if (layers.radio) {
      const radioRange = currentTrace.scenario.settings.radio
      const selRobot = record.frame.robots[selected]
      if (selRobot && radioRange > 0) {
        const cx = wx(selRobot.position.x)
        const cz = wz(selRobot.position.y)
        const diamondPts = [
          new THREE.Vector3(cx, 0.08, cz - radioRange),
          new THREE.Vector3(cx + radioRange, 0.08, cz),
          new THREE.Vector3(cx, 0.08, cz + radioRange),
          new THREE.Vector3(cx - radioRange, 0.08, cz),
          new THREE.Vector3(cx, 0.08, cz - radioRange),
        ]
        const diamondGeo = new THREE.BufferGeometry().setFromPoints(diamondPts)
        const diamondMat = new THREE.LineDashedMaterial({
          color: '#38bdf8',
          dashSize: 0.3,
          gapSize: 0.16,
          transparent: true,
          opacity: 0.72,
        })
        const diamond = new THREE.Line(diamondGeo, diamondMat)
        diamond.computeLineDistances()
        radioGroup.add(diamond)

        const messages = record.views[selected]?.messages || []
        for (const msg of messages) {
          const sx = wx(msg.position.x)
          const sz = wz(msg.position.y)
          const start = new THREE.Vector3(sx, 0.38, sz)
          const end = new THREE.Vector3(cx, 0.42, cz)
          const mid = new THREE.Vector3((sx + cx) / 2, 1.15 + start.distanceTo(end) * 0.12, (sz + cz) / 2)
          const curve = new THREE.QuadraticBezierCurve3(start, mid, end)
          const arcGeo = new THREE.TubeGeometry(curve, 24, 0.025, 6, false)
          const arcMat = new THREE.MeshBasicMaterial({
            color: '#38bdf8',
            transparent: true,
            opacity: 0.85,
          })
          radioGroup.add(new THREE.Mesh(arcGeo, arcMat))

          // Sender's advertised target reservation cell
          const targetMarker = new THREE.Mesh(
            new THREE.RingGeometry(0.16, 0.26, 16),
            new THREE.MeshBasicMaterial({
              color: robotColor(msg.sender),
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.9,
            }),
          )
          targetMarker.rotateX(-Math.PI / 2)
          targetMarker.position.set(wx(msg.target.x), 0.06, wz(msg.target.y))
          radioGroup.add(targetMarker)
        }
      }
    }

    // 9. 3D 5-way neural probability compass (`layers.compass`)
    updateCompassVisual(compassGroup, compassParts, layers.compass ? viewState.thought : null)
  }

  function makeActionArrow(direction, hexColor, opacity = 0.9, scale = 1) {
    const vec = ACTION_VECTORS[direction] || { dx: 0, dy: 0 }
    const group = new THREE.Group()
    const mat = new THREE.MeshStandardMaterial({
      color: hexColor,
      emissive: hexColor,
      emissiveIntensity: 0.45,
      transparent: opacity < 1,
      opacity,
      roughness: 0.3,
    })
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.38, 10), mat)
    shaft.rotateX(Math.PI / 2)
    shaft.position.z = -0.24
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 12), mat.clone())
    head.rotateX(-Math.PI / 2)
    head.position.z = -0.52
    group.add(shaft, head)
    group.scale.setScalar(scale)
    group.rotation.y = Math.atan2(-vec.dx, -vec.dy)
    return group
  }

  function buildCompassVisual(group) {
    group.visible = false
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.64, 40),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    )
    baseRing.rotateX(-Math.PI / 2)
    baseRing.position.y = 0.06
    group.add(baseRing)

    const petals = {}
    for (const dir of ['North', 'East', 'South', 'West']) {
      const vec = ACTION_VECTORS[dir]
      const holder = new THREE.Group()
      holder.rotation.y = Math.atan2(-vec.dx, -vec.dy)
      const mat = new THREE.MeshStandardMaterial({
        color: '#64748b',
        emissive: '#38bdf8',
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.85,
        roughness: 0.3,
      })
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.55, 14), mat)
      cone.rotateX(-Math.PI / 2)
      cone.position.set(0, 0.14, -0.82)
      holder.add(cone)
      group.add(holder)
      petals[dir] = { holder, cone, mat }
    }

    const waitMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      emissive: '#38bdf8',
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.82,
    })
    const waitPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.6, 16), waitMat)
    waitPillar.position.set(0, 0.82, 0)
    group.add(waitPillar)

    return { petals, waitPillar, waitMat }
  }

  function updateCompassVisual(group, parts, thought) {
    if (!thought || !thought.probs || thought.probs.length < 5) {
      group.visible = false
      return
    }
    group.visible = true
    const probs = thought.probs
    const chosen = thought.chosen
    const recorded = thought.recorded

    for (let i = 0; i < 4; i++) {
      const dir = ACTION_ORDER[i]
      const p = Math.max(0.04, probs[i] || 0)
      const entry = parts.petals[dir]
      const isChosen = chosen === dir
      const isRecorded = recorded === dir && recorded !== chosen
      entry.cone.scale.set(0.75 + p * 0.85, 0.55 + p * 1.45, 0.75 + p * 0.85)
      entry.cone.position.z = -0.66 - p * 0.36
      if (isChosen) {
        entry.mat.color.set('#ffbf36')
        entry.mat.emissive.set('#f59e0b')
        entry.mat.emissiveIntensity = 0.85
        entry.mat.opacity = 0.98
      } else if (isRecorded) {
        entry.mat.color.set('#38bdf8')
        entry.mat.emissive.set('#0284c7')
        entry.mat.emissiveIntensity = 0.65
        entry.mat.opacity = 0.92
      } else {
        entry.mat.color.set('#475569')
        entry.mat.emissive.set('#14b8a6')
        entry.mat.emissiveIntensity = 0.18 + p * 0.4
        entry.mat.opacity = 0.45 + p * 0.45
      }
    }

    const pw = Math.max(0.05, probs[4] || 0)
    const waitChosen = chosen === 'Wait'
    const waitRecorded = recorded === 'Wait' && recorded !== chosen
    parts.waitPillar.scale.set(0.8 + pw * 0.6, 0.35 + pw * 1.35, 0.8 + pw * 0.6)
    parts.waitPillar.position.y = 0.65 + pw * 0.35
    if (waitChosen) {
      parts.waitMat.color.set('#ffbf36')
      parts.waitMat.emissive.set('#f59e0b')
      parts.waitMat.emissiveIntensity = 0.85
      parts.waitMat.opacity = 0.96
    } else if (waitRecorded) {
      parts.waitMat.color.set('#38bdf8')
      parts.waitMat.emissive.set('#0284c7')
      parts.waitMat.emissiveIntensity = 0.65
      parts.waitMat.opacity = 0.9
    } else {
      parts.waitMat.color.set('#475569')
      parts.waitMat.emissive.set('#14b8a6')
      parts.waitMat.emissiveIntensity = 0.18 + pw * 0.35
      parts.waitMat.opacity = 0.35 + pw * 0.5
    }
  }

  function updateRobotTransforms(nowMs) {
    if (!currentTrace || !derived || robotEntries.length === 0) return
    const maxIdx = currentTrace.records.length - 1
    const tick = Math.max(0, Math.min(viewState.tick, maxIdx))
    const phase = Math.max(0, Math.min(1, viewState.phase || 0))
    const ease = smoothstep(phase)

    const curRec = currentTrace.records[tick]
    const nextRec = tick + 1 <= maxIdx && phase > 0.001 ? currentTrace.records[tick + 1] : null
    const prevRec = tick > 0 ? currentTrace.records[tick - 1] : null

    const modeConfig = MODES[viewState.mode] || MODES.warehouse
    const focusMode = modeConfig.layers.robots === 'focus'
    const selected = Math.max(0, Math.min(viewState.selected, derived.agentCount - 1))
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.006)

    for (let id = 0; id < robotEntries.length; id++) {
      const entry = robotEntries[id]
      const r0 = curRec.frame.robots[id]
      if (!r0) continue

      let x = wx(r0.position.x)
      let z = wz(r0.position.y)
      let targetHeading = entry.heading

      if (nextRec) {
        const r1 = nextRec.frame.robots[id]
        const act = nextRec.actions[id]
        const dx = r1.position.x - r0.position.x
        const dy = r1.position.y - r0.position.y
        if (dx !== 0 || dy !== 0) {
          x = wx(r0.position.x + dx * ease)
          z = wz(r0.position.y + dy * ease)
          targetHeading = Math.atan2(-dx, -dy)
        } else if (act && act.direction !== 'Wait' && REJECTED_OUTCOMES.has(r1.last)) {
          // Physical recoil micro-animation on rejected move
          const vec = ACTION_VECTORS[act.direction] || { dx: 0, dy: 0 }
          const bump = Math.sin(phase * Math.PI) * 0.22
          x += vec.dx * bump
          z += vec.dy * bump
          targetHeading = Math.atan2(-vec.dx, -vec.dy)
        }
      } else if (prevRec) {
        const rp = prevRec.frame.robots[id]
        const dx = r0.position.x - rp.position.x
        const dy = r0.position.y - rp.position.y
        if (dx !== 0 || dy !== 0) {
          targetHeading = Math.atan2(-dx, -dy)
        } else if (curRec.actions?.[id]?.direction && curRec.actions[id].direction !== 'Wait') {
          const vec = ACTION_VECTORS[curRec.actions[id].direction]
          targetHeading = Math.atan2(-vec.dx, -vec.dy)
        }
      }

      entry.heading = lerpAngle(entry.heading, targetHeading, 0.24)
      entry.root.position.set(x, 0, z)
      entry.bodyGroup.rotation.y = entry.heading
      entry.cargo.visible = Boolean(r0.carrying)

      const isSel = id === selected
      const isHovered = id === hoveredRobot
      const result = currentTrace.records[tick + 1]?.frame.robots[id].last
      entry.selectRing.visible = isSel || isHovered || REJECTED_OUTCOMES.has(result)
      if (isSel) {
        entry.ringMat.color.set('#ffbf36')
        entry.ringMat.opacity = 0.72 + pulse * 0.25
        entry.selectRing.scale.setScalar(1 + pulse * 0.08)
      } else if (REJECTED_OUTCOMES.has(result)) {
        entry.ringMat.color.set('#fb7185')
        entry.ringMat.opacity = 0.78
        entry.selectRing.scale.setScalar(1)
      } else {
        entry.ringMat.color.set(entry.hex)
        entry.ringMat.opacity = 0.55
        entry.selectRing.scale.setScalar(1)
      }

      const dimmed = focusMode && !isSel
      entry.cowlMat.transparent = dimmed
      entry.cowlMat.opacity = dimmed ? 0.35 : 1
      entry.chassisMat.transparent = dimmed
      entry.chassisMat.opacity = dimmed ? 0.35 : 1
      entry.badge.material.opacity = dimmed ? 0.32 : 1
      const size = Math.min(1.5, camera.position.distanceTo(entry.root.position) * 0.05)
      entry.badge.scale.set(size, size / 2, 1)

      if (isSel && compassGroup.visible) {
        compassGroup.position.set(x, 0, z)
      }
    }

    // Camera tracking for follow & robot-eye presets
    const selEntry = robotEntries[selected]
    if (selEntry) {
      const rx = selEntry.root.position.x
      const rz = selEntry.root.position.z
      if (viewState.cameraPreset === 'follow') {
        const offset = camera.position.clone().sub(controls.target)
        controls.target.lerp(new THREE.Vector3(rx, 0.35, rz), 0.16)
        camera.position.copy(controls.target).add(offset)
      } else if (viewState.cameraPreset === 'robot-eye') {
        const dirX = -Math.sin(selEntry.heading)
        const dirZ = -Math.cos(selEntry.heading)
        const desiredPos = new THREE.Vector3(rx - dirX * 2.1, 1.35, rz - dirZ * 2.1)
        const lookAtPos = new THREE.Vector3(rx + dirX * 3.2, 0.42, rz + dirZ * 3.2)
        camera.position.lerp(desiredPos, 0.18)
        controls.target.lerp(lookAtPos, 0.2)
      }
    }
  }

  function applyCameraPreset(presetId) {
    manualCamera = false
    viewState.cameraPreset = presetId
    if (!derived) return
    const span = Math.max(derived.width, derived.height)
    const selected = Math.max(0, Math.min(viewState.selected, robotEntries.length - 1))
    const selEntry = robotEntries[selected]

    if (presetId === 'top') {
      controls.target.set(0, 0, 0)
      const distance = Math.max(derived.height * 1.62, (derived.width + 1) * 1.36 / camera.aspect)
      camera.position.set(0, distance + 1.2, 0.01)
      controls.enableRotate = true
    } else if (presetId === 'follow' && selEntry) {
      const p = selEntry.root.position
      controls.target.set(p.x, 0.35, p.z)
      camera.position.set(p.x + 5.5, 6.8, p.z + 6.2)
      controls.enableRotate = true
    } else if (presetId === 'robot-eye' && selEntry) {
      const p = selEntry.root.position
      const dirX = -Math.sin(selEntry.heading)
      const dirZ = -Math.cos(selEntry.heading)
      camera.position.set(p.x - dirX * 2.1, 1.35, p.z - dirZ * 2.1)
      controls.target.set(p.x + dirX * 3.2, 0.42, p.z + dirZ * 3.2)
      controls.enableRotate = true
    } else {
      const distance = Math.max(
        (derived.width + 0.48 * derived.height + 1) * 1.32 / camera.aspect + span * 0.18,
        (derived.height + 0.46 * derived.width + 1) * 1.13,
      )
      controls.target.set(0, -span * 0.068, 0)
      camera.position.set(0.42, 0.76, 0.82).setLength(distance).add(controls.target)
      controls.enableRotate = true
    }
    controls.update()
  }

  // Pointer interaction (raycast robot picking + floor roadblock injection + hover HUD)
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  let pointerDownAt = null

  function updateRay(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return false
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    return true
  }

  function pickRobot() {
    if (robotEntries.length === 0) return -1
    const hits = raycaster.intersectObjects(robotGroup.children, true)
    for (const hit of hits) {
      let cur = hit.object
      while (cur) {
        if (typeof cur.userData?.robotId === 'number') return cur.userData.robotId
        cur = cur.parent
      }
    }
    return -1
  }

  function pickFloorCell() {
    if (!floorHitPlane || !currentTrace) return null
    const hits = raycaster.intersectObject(floorHitPlane, false)
    if (hits.length === 0) return null
    return gridFromWorld(hits[0].point)
  }

  renderer.domElement.addEventListener('pointerdown', e => {
    pointerDownAt = { x: e.clientX, y: e.clientY }
  })

  renderer.domElement.addEventListener('pointermove', e => {
    if (!currentTrace || !derived || !updateRay(e.clientX, e.clientY)) return
    const rid = pickRobot()
    hoveredRobot = rid
    const cell = pickFloorCell()
    hoveredCell = cell

    if (viewState.blockMode && cell && currentTrace.scenario.rows[cell.y]?.[cell.x] === '.') {
      previewMesh.visible = true
      previewMesh.position.set(wx(cell.x), 0.26, wz(cell.y))
      renderer.domElement.style.cursor = 'crosshair'
    } else {
      previewMesh.visible = false
      renderer.domElement.style.cursor = rid >= 0 ? 'pointer' : 'grab'
    }

    const rect = renderer.domElement.getBoundingClientRect()
    const relX = e.clientX - rect.left
    const relY = e.clientY - rect.top

    if (rid >= 0) {
      const tick = Math.max(0, Math.min(viewState.tick, currentTrace.records.length - 1))
      const r = currentTrace.records[tick].frame.robots[rid]
      const nextAct = currentTrace.records[tick + 1]?.actions?.[rid]
      const actText = nextAct ? ACTION_LABELS[nextAct.direction] || nextAct.direction : '已结束'
      onHover({
        x: relX,
        y: relY,
        title: `AGV #${rid} (${r.position.x}, ${r.position.y})`,
        detail: `${r.carrying ? '载货配送中' : r.target ? '前往取货点' : '待命'} · ${actText} ${OUTCOME_LABELS[currentTrace.records[tick + 1]?.frame.robots[rid].last] || ''}`,
      })
    } else if (cell) {
      const tick = Math.max(0, Math.min(viewState.tick, currentTrace.records.length - 1))
      if (viewState.mode === 'vision') {
        const vis = analyzeVision(currentTrace, tick, viewState.selected)
        const match = vis.cells.find(c => c.x === cell.x && c.y === cell.y)
        if (match) {
          onHover({
            x: relX,
            y: relY,
            title: `网格 (${cell.x}, ${cell.y}) · 相对 (${match.dx >= 0 ? '+' : ''}${match.dx}, ${match.dy >= 0 ? '+' : ''}${match.dy})`,
            detail: `感知: ${TILE_LABELS[match.perceived] || match.perceived}${match.noisy ? ` · 传感器噪声 (真实为 ${TILE_LABELS[match.truth] || match.truth})` : ''}`,
          })
          return
        }
      }
      if (viewState.blockMode) {
        const isFloor = currentTrace.scenario.rows[cell.y]?.[cell.x] === '.'
        onHover({
          x: relX,
          y: relY,
          title: `坐标 (${cell.x}, ${cell.y})`,
          detail: isFloor ? '点击注入 10 步临时封路障碍' : '立体货架不可封路',
        })
      } else {
        onHover(null)
      }
    } else {
      onHover(null)
    }
  })

  renderer.domElement.addEventListener('pointerleave', () => {
    hoveredRobot = -1
    hoveredCell = null
    previewMesh.visible = false
    onHover(null)
  })

  renderer.domElement.addEventListener('pointerup', e => {
    if (!pointerDownAt || !currentTrace || !derived) return
    const moved = Math.hypot(e.clientX - pointerDownAt.x, e.clientY - pointerDownAt.y)
    pointerDownAt = null
    if (moved > 6) return
    if (!updateRay(e.clientX, e.clientY)) return

    if (viewState.blockMode) {
      const cell = pickFloorCell()
      if (cell && currentTrace.scenario.rows[cell.y]?.[cell.x] === '.') {
        onInjectClosure(cell.x, cell.y)
        return
      }
    }

    const rid = pickRobot()
    if (rid >= 0) onSelectRobot(rid)
  })

  function resize() {
    if (disposed) return
    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)
    const changed = Math.abs(camera.aspect - width / height) > 0.01
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
    if (changed && !manualCamera && ['top', 'orbit'].includes(viewState.cameraPreset)) applyCameraPreset(viewState.cameraPreset)
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  if (ro) ro.observe(container)
  resize()

  function animate(nowMs) {
    if (disposed) return
    animId = requestAnimationFrame(animate)
    updateRobotTransforms(nowMs)

    // Subtle rotation on pickup crates & pulsing on roadblock lamps
    for (const g of jobGroup.children) {
      if (g.children[1] && g.children[1].isMesh) {
        g.children[1].rotation.y = nowMs * 0.0014
        g.children[1].position.y = 0.2 + Math.sin(nowMs * 0.004) * 0.03
      }
    }
    controls.update()
    renderer.render(scene, camera)
  }
  animId = requestAnimationFrame(animate)

  function setTrace(trace, derivedData, resetCamera = false) {
    const dimsChanged =
      !derived || derived.width !== derivedData.width || derived.height !== derivedData.height
    currentTrace = trace
    derived = derivedData
    buildStaticMap()
    buildRobots()
    if (resetCamera || dimsChanged) {
      applyCameraPreset(viewState.cameraPreset)
    }
    rebuildTickOverlays()
  }

  function setState(patch) {
    const prev = { ...viewState }
    viewState = { ...viewState, ...patch }
    const needsOverlayRebuild =
      prev.mode !== viewState.mode ||
      prev.tick !== viewState.tick ||
      prev.selected !== viewState.selected
    if (needsOverlayRebuild) {
      rebuildTickOverlays()
    } else if (prev.thought !== viewState.thought) {
      updateCompassVisual(compassGroup, compassParts, viewState.mode === 'neural' ? viewState.thought : null)
    }
  }

  function setCameraPreset(presetId) {
    applyCameraPreset(presetId)
  }

  function setBlockMode(active) {
    viewState.blockMode = Boolean(active)
    if (!viewState.blockMode) previewMesh.visible = false
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(animId)
    if (ro) ro.disconnect()
    controls.dispose()
    hazardTex.dispose()
    renderer.dispose()
  }

  return {
    supported: true,
    setTrace,
    setState,
    setCameraPreset,
    setBlockMode,
    resize,
    dispose,
  }
}
