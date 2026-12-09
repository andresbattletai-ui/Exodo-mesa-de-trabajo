import { useEffect, useRef } from 'react'
import * as THREE from 'three'

type Props = {
  imageUrl: string
  templateId: 'tee' | 'oversize' | 'mug' | 'totebag' | 'card' | 'custom'
  rotX: number
  rotY: number
  rotZ: number
}

export default function Mockup3D({ imageUrl, templateId, rotX, rotY, rotZ }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const w = Math.min(920, mount.clientWidth || 920)
    const h = Math.round(w * 0.72)

    const scene = new THREE.Scene()
    scene.background = null

    const camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 100)
    camera.position.set(0, 0.2, 4.2)

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setSize(w, h)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    mount.innerHTML = ''
    mount.appendChild(renderer.domElement)
    rendererRef.current = renderer

    const ambient = new THREE.AmbientLight(0xffffff, 0.95)
    scene.add(ambient)
    const key = new THREE.DirectionalLight(0xffffff, 0.9)
    key.position.set(2.5, 3, 4)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xffffff, 0.35)
    fill.position.set(-3, 1, 2)
    scene.add(fill)

    const group = new THREE.Group()
    scene.add(group)

    const loader = new THREE.TextureLoader()
    loader.setCrossOrigin('anonymous')
    const tex = loader.load(imageUrl)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy()

    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.05 })

    if (templateId === 'mug') {
      // cylinder mug
      const geom = new THREE.CylinderGeometry(1, 1, 1.8, 64, 1, true)
      // rotate texture to face camera
      const mesh = new THREE.Mesh(geom, mat)
      mesh.rotation.y = Math.PI
      group.add(mesh)

      // inner white
      const inner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.94, 0.94, 1.72, 48, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xf2f2f2, side: THREE.BackSide })
      )
      group.add(inner)

      // rim
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.97, 0.05, 16, 80),
        new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.4 })
      )
      rim.rotation.x = Math.PI / 2
      rim.position.y = 0.9
      group.add(rim)

      // bottom
      const bottom = new THREE.Mesh(
        new THREE.CircleGeometry(0.96, 48),
        new THREE.MeshStandardMaterial({ color: 0xf0f0f0 })
      )
      bottom.rotation.x = -Math.PI / 2
      bottom.position.y = -0.9
      group.add(bottom)

      // handle
      const handle = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.09, 16, 60, Math.PI * 1.2),
        new THREE.MeshStandardMaterial({ color: 0xf3f3f3, roughness: 0.45 })
      )
      handle.position.set(1.05, 0, 0)
      handle.rotation.z = Math.PI / 2
      handle.rotation.y = Math.PI / 2
      group.add(handle)

      group.position.y = -0.1
    } else if (templateId === 'card') {
      const geom = new THREE.BoxGeometry(3.2, 1.9, 0.04)
      const sideMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.7 })
      const mesh = new THREE.Mesh(geom, [sideMat, sideMat, sideMat, sideMat, mat, mat])
      group.add(mesh)
    } else if (templateId === 'totebag') {
      const geom = new THREE.BoxGeometry(2.1, 2.5, 0.35)
      const sideMat = new THREE.MeshStandardMaterial({ color: 0xe9dec8, roughness: 0.9 })
      const mesh = new THREE.Mesh(geom, [sideMat, sideMat, sideMat, sideMat, mat, sideMat])
      group.add(mesh)
      // handles
      const handleMat = new THREE.MeshStandardMaterial({ color: 0xd8caa9, roughness: 0.9 })
      const h1 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 12, 40, Math.PI), handleMat)
      h1.position.set(-0.35, 1.35, 0)
      group.add(h1)
      const h2 = h1.clone()
      h2.position.set(0.35, 1.35, 0)
      group.add(h2)
    } else {
      // tee / oversize / custom: slightly curved plane
      const geom = new THREE.PlaneGeometry(2.6, 2.6, 30, 30)
      const pos = geom.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const y = pos.getY(i)
        const z = Math.cos(x * 0.55) * 0.18 + Math.cos(y * 0.25) * 0.04
        pos.setZ(i, z)
      }
      geom.computeVertexNormals()
      const mesh = new THREE.Mesh(geom, mat)
      group.add(mesh)
      // subtle back panel
      const back = new THREE.Mesh(
        geom.clone(),
        new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.9, side: THREE.BackSide })
      )
      back.position.z = -0.02
      group.add(back)
    }

    const baseRotX = THREE.MathUtils.degToRad(rotX)
    const baseRotY = THREE.MathUtils.degToRad(rotY)
    const baseRotZ = THREE.MathUtils.degToRad(rotZ)

    let raf = 0
    const animate = () => {
      group.rotation.x = baseRotX
      group.rotation.y = baseRotY
      group.rotation.z = baseRotZ
      renderer.render(scene, camera)
      raf = requestAnimationFrame(animate)
    }
    animate()

    const onResize = () => {
      if (!mount) return
      const nw = Math.min(920, mount.clientWidth || 920)
      const nh = Math.round(nw * 0.72)
      renderer.setSize(nw, nh)
      camera.aspect = nw / nh
      camera.updateProjectionMatrix()
    }
    window.addEventListener('resize', onResize)

    return () => {
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(raf)
      renderer.dispose()
      tex.dispose()
      geomDispose(group)
      mount.innerHTML = ''
    }
  }, [imageUrl, templateId, rotX, rotY, rotZ])

  function geomDispose(obj: THREE.Object3D) {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(material)) material.forEach((m) => m.dispose())
      else material?.dispose()
    })
  }

  function download3D() {
    const r = rendererRef.current
    if (!r) return
    const a = document.createElement('a')
    a.href = r.domElement.toDataURL('image/png')
    a.download = `mockup-3d-${templateId}.png`
    a.click()
  }

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <div ref={mountRef} style={{ width: '100%', maxWidth: 920, minHeight: 320 }} />
      <button className="btn ghost" onClick={download3D}>Descargar PNG (vista 3D)</button>
    </div>
  )
}
