import { useEffect, useMemo, useRef, useState } from 'react'
import { Stage, Layer, Image as KImage, Rect, Transformer } from 'react-konva'
import Konva from 'konva'
import { downloadDataUrl, fileToImage } from '../lib/image'
import { useAuth } from '../lib/auth'
import { saveMesa, listMesas, type MesaDoc } from '../lib/db'

type Item = {
  id: string
  name: string
  src: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  opacity: number
  visible: boolean
  locked: boolean
}

function useHtmlImage(src: string | null) {
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    if (!src) { setImage(null); return }
    const img = new window.Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => setImage(img)
    img.src = src
    return () => { img.onload = null }
  }, [src])
  return image
}

function CanvasItem({ item, selected, onSelect, onChange }: { item: Item; selected: boolean; onSelect: () => void; onChange: (patch: Partial<Item>) => void }) {
  const img = useHtmlImage(item.src)
  const ref = useRef<Konva.Image>(null)
  const trRef = useRef<Konva.Transformer>(null)
  useEffect(() => {
    if (selected && trRef.current && ref.current) {
      trRef.current.nodes([ref.current])
      trRef.current.getLayer()?.batchDraw()
    }
  }, [selected, item.width, item.height])
  return (
    <>
      <KImage
        ref={ref}
        image={img ?? undefined}
        x={item.x}
        y={item.y}
        width={item.width}
        height={item.height}
        rotation={item.rotation}
        opacity={item.opacity}
        visible={item.visible}
        draggable={!item.locked}
        onClick={onSelect}
        onTap={onSelect}
        onDragEnd={(e) => onChange({ x: e.target.x(), y: e.target.y() })}
        onTransformEnd={() => {
          const node = ref.current
          if (!node) return
          const scaleX = node.scaleX()
          const scaleY = node.scaleY()
          node.scaleX(1); node.scaleY(1)
          onChange({
            x: node.x(),
            y: node.y(),
            rotation: node.rotation(),
            width: Math.max(10, node.width() * scaleX),
            height: Math.max(10, node.height() * scaleY),
          })
        }}
      />
      {selected && !item.locked && <Transformer ref={trRef} rotateEnabled={true} boundBoxFunc={(oldBox, newBox) => (newBox.width < 10 || newBox.height < 10 ? oldBox : newBox)} />}
    </>
  )
}

const cmToPx = (cm: number, dpi: number) => Math.round((cm / 2.54) * dpi)
const pxToCm = (px: number, dpi: number) => (px / dpi) * 2.54

export default function Mesa() {
  const { user } = useAuth()
  const [items, setItems] = useState<Item[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [rollCm, setRollCm] = useState(58)
  const [sheetCm, setSheetCm] = useState(100)
  const [dpi, setDpi] = useState(300)
  const [gapCm, setGapCm] = useState(0.5)
  const [zoom, setZoom] = useState(0.25)
  const [showGrid, setShowGrid] = useState(true)
  const [mesaName, setMesaName] = useState('Mi pliego')
  const [cloudMesas, setCloudMesas] = useState<MesaDoc[]>([])
  const [status, setStatus] = useState('')
  const [transparentExport, setTransparentExport] = useState(true)
  const [exporting, setExporting] = useState(false)
  const stageRef = useRef<Konva.Stage>(null)

  const W = cmToPx(rollCm, dpi)
  const H = cmToPx(sheetCm, dpi)
  // display scale: show at screen-friendly size; 1.0 would be huge at 300dpi
  const displayScale = zoom
  const selected = items.find((i) => i.id === selectedId) || null

  // when dpi changes, rescale items to keep physical size
  const prevDpi = useRef(dpi)
  useEffect(() => {
    if (prevDpi.current === dpi) return
    const ratio = dpi / prevDpi.current
    setItems((p) => p.map((i) => ({ ...i, x: i.x * ratio, y: i.y * ratio, width: i.width * ratio, height: i.height * ratio })))
    prevDpi.current = dpi
  }, [dpi])

  async function addFiles(files: FileList | null) {
    if (!files) return
    const added: Item[] = []
    let offset = items.length * 30
    for (const file of Array.from(files)) {
      const r = await fileToImage(file)
      // default: 10cm wide, keep aspect
      const targetW = cmToPx(10, dpi)
      const scale = Math.min(1, targetW / r.width, (W * 0.9) / r.width)
      added.push({
        id: crypto.randomUUID(), name: file.name, src: r.dataUrl,
        x: cmToPx(1, dpi) + (offset % Math.max(100, W - 200)),
        y: cmToPx(1, dpi) + (offset % Math.max(100, H - 200)),
        width: Math.round(r.width * scale), height: Math.round(r.height * scale),
        rotation: 0, opacity: 1, visible: true, locked: false,
      })
      offset += 40
    }
    setItems((p) => [...p, ...added])
    if (added[0]) setSelectedId(added[0].id)
  }

  function update(id: string, patch: Partial<Item>) { setItems((p) => p.map((i) => (i.id === id ? { ...i, ...patch } : i))) }
  function removeSelected() { if (!selectedId) return; setItems((p) => p.filter((i) => i.id !== selectedId)); setSelectedId(null) }
  function duplicateSelected() {
    if (!selected) return
    const copy = { ...selected, id: crypto.randomUUID(), name: selected.name + ' copia', x: selected.x + cmToPx(0.5, dpi), y: selected.y + cmToPx(0.5, dpi) }
    setItems((p) => [...p, copy]); setSelectedId(copy.id)
  }
  function duplicateMany(n: number) {
    if (!selected) return
    const copies: Item[] = []
    for (let i = 1; i <= n; i++) {
      copies.push({ ...selected, id: crypto.randomUUID(), name: `${selected.name} copia ${i}`, x: selected.x + cmToPx(0.5*i, dpi), y: selected.y + cmToPx(0.5*i, dpi) })
    }
    setItems((p) => [...p, ...copies])
    if (copies[0]) setSelectedId(copies[copies.length-1].id)
  }
  function bringForward() {
    if (!selectedId) return
    setItems((p) => { const idx = p.findIndex(i=>i.id===selectedId); if (idx<0||idx===p.length-1) return p; const n=[...p]; const [it]=n.splice(idx,1); n.splice(idx+1,0,it); return n })
  }
  function sendBack() {
    if (!selectedId) return
    setItems((p) => { const idx = p.findIndex(i=>i.id===selectedId); if (idx<=0) return p; const n=[...p]; const [it]=n.splice(idx,1); n.splice(idx-1,0,it); return n })
  }

  function align(kind: 'left' | 'center' | 'right' | 'top' | 'middle') {
    if (!selected) return
    const patch: Partial<Item> = {}
    if (kind === 'left') patch.x = 0
    if (kind === 'center') patch.x = Math.round((W - selected.width) / 2)
    if (kind === 'right') patch.x = W - selected.width
    if (kind === 'top') patch.y = 0
    if (kind === 'middle') patch.y = Math.round((H - selected.height) / 2)
    update(selected.id, patch)
  }

  function orderSimple() {
    // simple shelf ordering across roll width
    const gap = cmToPx(gapCm, dpi)
    const margin = cmToPx(0.3, dpi)
    const sorted = [...items].filter(i=>i.visible).sort((a,b)=>b.height-a.height || b.width-a.width)
    let x = margin, y = margin, rowH = 0
    const placed = sorted.map((it) => {
      let nx = x, ny = y
      if (nx > margin && nx + it.width + margin > W) {
        ny = y + rowH + gap
        nx = margin
        y = ny
        rowH = 0
      }
      const placedItem = { ...it, x: nx, y: ny, rotation: 0 }
      x = nx + it.width + gap
      rowH = Math.max(rowH, it.height)
      return placedItem
    })
    const byId = new Map(placed.map(p=>[p.id,p]))
    setItems(items.map(i => byId.get(i.id) || i))
    // auto grow sheet height if needed
    const bottom = placed.reduce((m,p)=>Math.max(m, p.y+p.height), 0)
    const needed = Math.ceil(pxToCm(bottom, dpi) + 2)
    if (needed > sheetCm) setSheetCm(needed)
    setStatus('Ordenado (básico). Ajustá manual si querés.')
  }

  function autoFitSheet() {
    if (items.length === 0) return
    const bottom = Math.max(...items.map((i) => i.y + i.height))
    const neededCm = Math.ceil(pxToCm(bottom, dpi) + 2)
    setSheetCm(Math.max(20, neededCm))
  }

  function exportPng() {
    const stage = stageRef.current
    if (!stage) return
    const prev = selectedId
    setExporting(true)
    setSelectedId(null)
    setStatus('Exportando PNG...')
    // wait a frame so selection/grid can hide
    setTimeout(() => {
      try {
        const uri = stage.toDataURL({ pixelRatio: 1 / displayScale })
        downloadDataUrl(uri, `${mesaName.replace(/[^a-zA-Z0-9-_]+/g,'_')}-${rollCm}cm-${dpi}dpi.png`)
        setStatus(`PNG exportado (${W}×${H}px, ${dpi} DPI).`)
      } catch (e) {
        console.error(e)
        setStatus('Error al exportar PNG. Probá con un DPI menor o menos imágenes.')
      } finally {
        setExporting(false)
        setSelectedId(prev)
      }
    }, 120)
  }

  function exportMesaJson() {
    const payload = { version: 1, name: mesaName, rollCm, sheetCm, dpi, gapCm, items }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${mesaName.replace(/[^a-zA-Z0-9-_]+/g,'_')}.exodo.mesa.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    setStatus('Mesa guardada como archivo .json.')
  }

  async function importMesaJson(file?: File) {
    if (!file) return
    try {
      const text = await file.text()
      const data = JSON.parse(text)
      if (!Array.isArray(data.items)) throw new Error('Archivo inválido')
      setMesaName(data.name || 'Mi pliego')
      setRollCm(Number(data.rollCm) || 58)
      setSheetCm(Number(data.sheetCm) || 100)
      setDpi(Number(data.dpi) || 300)
      setGapCm(Number(data.gapCm) || 0.5)
      setItems(data.items)
      setStatus('Mesa cargada.')
    } catch (e) {
      setStatus('No se pudo cargar el archivo de mesa.')
    }
  }

  async function saveToCloud() {
    if (!user) { setStatus('Iniciá sesión en Ajustes para guardar en Firebase.'); return }
    try {
      const id = (window as any).__mesaId || crypto.randomUUID()
      ;(window as any).__mesaId = id
      const doc: MesaDoc = { id, name: mesaName, rollCm, sheetCm, dpi, items }
      await saveMesa(user.uid, doc)
      setStatus('Mesa guardada en Firebase.')
      const list = await listMesas(user.uid)
      setCloudMesas(list)
    } catch (e: unknown) {
      setStatus(e instanceof Error ? e.message : 'Error al guardar en Firebase.')
    }
  }

  async function loadCloudList() {
    if (!user) return
    try { setCloudMesas(await listMesas(user.uid)) } catch { /* ignore */ }
  }
  useEffect(() => { loadCloudList() }, [user?.uid]) // eslint-disable-line

  function loadMesaDoc(doc: MesaDoc) {
    setMesaName(doc.name || 'Mi pliego')
    setRollCm(doc.rollCm || 58)
    setSheetCm(doc.sheetCm || 100)
    setDpi(doc.dpi || 300)
    setItems((doc.items as Item[]) || [])
    ;(window as any).__mesaId = doc.id
    setStatus(`Mesa "${doc.name}" cargada desde Firebase.`)
  }

  const meters = useMemo(() => {
    if (items.length === 0) return 0
    const bottom = Math.max(...items.map((i) => i.y + i.height))
    return pxToCm(bottom, dpi) / 100
  }, [items, dpi])

  const usedCm = useMemo(() => {
    if (items.length === 0) return 0
    return Math.max(...items.map((i) => i.y + i.height)) / dpi * 2.54
  }, [items, dpi])

  const usedArea = useMemo(() => items.reduce((s, i) => s + (pxToCm(i.width, dpi) * pxToCm(i.height, dpi)), 0), [items, dpi])
  const sheetArea = useMemo(() => rollCm * (usedCm || sheetCm), [rollCm, usedCm, sheetCm])
  const util = sheetArea > 0 ? Math.min(100, (usedArea / sheetArea) * 100) : 0

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) { e.preventDefault(); removeSelected() }
      if (e.key === 'Escape') setSelectedId(null)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId, items, dpi])

  const grid: any[] = []
  if (showGrid) {
    const step = cmToPx(1, dpi) // 1cm
    for (let x = 0; x <= W; x += step) grid.push(<Rect key={`vx${x}`} x={x} y={0} width={Math.max(1, dpi/96)} height={H} fill="#e8e8e8" listening={false} />)
    for (let y = 0; y <= H; y += step) grid.push(<Rect key={`hy${y}`} x={0} y={y} width={W} height={Math.max(1, dpi/96)} fill="#e8e8e8" listening={false} />)
  }

  return (
    <div>
      <div className="hero" style={{ paddingBottom: 10 }}>
        <div className="eyebrow">MESA · EDITOR DE PLIEGOS DTF</div>
        <h2 style={{ fontSize: 34 }}>Mesa de trabajo</h2>
        <p>Armá tu lámina: subí diseños, acomodalos, ajustá bobina/DPI y exportá PNG real. Guardá la mesa en Firebase o como archivo.</p>
      </div>

      <div className="mesa-wrap">
        <div className="panel">
          <h3>Lámina</h3>
          <div className="field"><label>Nombre del pliego</label><input value={mesaName} onChange={(e)=>setMesaName(e.target.value)} /></div>
          <div className="field"><label>Ancho bobina (cm)</label><input type="number" value={rollCm} min={10} max={200} onChange={(e)=>setRollCm(+e.target.value||58)} /></div>
          <div className="field"><label>Alto lámina (cm)</label><input type="number" value={sheetCm} min={20} max={500} onChange={(e)=>setSheetCm(+e.target.value||100)} /></div>
          <div className="field"><label>DPI exportación</label>
            <select value={dpi} onChange={e=>setDpi(+e.target.value)}>
              <option value={150}>150 DPI (rápido)</option>
              <option value={300}>300 DPI (impresión)</option>
            </select>
          </div>
          <div className="field"><label>Separación ordenar (cm)</label><input type="number" step={0.1} min={0} value={gapCm} onChange={e=>setGapCm(+e.target.value||0)} /></div>
          <div className="field"><label>Zoom vista: {Math.round(zoom*100)}%</label><input type="range" min={5} max={100} value={Math.round(zoom*100)} onChange={(e)=>setZoom(+e.target.value/100)} /></div>
          <div className="field row">
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={showGrid} onChange={e=>setShowGrid(e.target.checked)} /> Grilla 1 cm</label>
          </div>
          <div className="field row">
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={transparentExport} onChange={e=>setTransparentExport(e.target.checked)} /> Exportar fondo transparente</label>
          </div>
          <div className="field">
            <label>Agregar diseños</label>
            <input type="file" accept="image/*" multiple onChange={(e)=>addFiles(e.target.files)} />
          </div>
          <div className="row">
            <button className="btn" onClick={exportPng} disabled={items.length===0}>Bajar PNG</button>
            <button className="btn secondary" onClick={orderSimple} disabled={items.length===0}>Ordenar</button>
          </div>
          <div className="row" style={{marginTop:8}}>
            <button className="btn ghost small" onClick={autoFitSheet} disabled={items.length===0}>Ajustar alto</button>
            <button className="btn ghost small" onClick={exportMesaJson} disabled={items.length===0}>Guardar .json</button>
            <label className="btn ghost small" style={{cursor:'pointer'}}>
              Cargar .json
              <input type="file" accept="application/json,.json,.mesa" style={{display:'none'}} onChange={e=>importMesaJson(e.target.files?.[0])} />
            </label>
          </div>
          <div className="row" style={{marginTop:8}}>
            <button className="btn secondary small" onClick={saveToCloud} disabled={items.length===0}>Guardar en Firebase</button>
          </div>
          {status && <div className="notice" style={{ marginTop: 12 }}>{status}</div>}
          <div className="notice" style={{ marginTop: 12, lineHeight: 1.8 }}>
            <b>Lámina:</b> {rollCm} × {usedCm.toFixed(1)} cm<br/>
            <b>Pixeles:</b> {W} × {H} px<br/>
            <b>Metros:</b> {meters.toFixed(2)} m<br/>
            <b>Diseños:</b> {items.length} · <b>Aprovech.:</b> {util.toFixed(1)}%
          </div>
          <div className="hint" style={{marginTop:10}}>Atajos: <span className="kbd">Supr</span> borrar · <span className="kbd">Ctrl+D</span> duplicar · <span className="kbd">Esc</span> deseleccionar</div>

          {user && (
            <div style={{marginTop:14}}>
              <div className="section-title">MESAS EN FIREBASE</div>
              <div style={{display:'flex',flexDirection:'column',gap:6}}>
                {cloudMesas.map(m => (
                  <button key={m.id} className="layer-item" style={{textAlign:'left'}} onClick={()=>loadMesaDoc(m)}>
                    <span style={{flex:1}}>{m.name}</span>
                    <span className="muted small">{m.rollCm}cm</span>
                  </button>
                ))}
                {cloudMesas.length===0 && <div className="muted small">No hay mesas guardadas en la nube.</div>}
              </div>
            </div>
          )}
        </div>

        <div className="canvas-shell checker">
          <div style={{ width: Math.round(W * displayScale), height: Math.round(H * displayScale), margin: '0 auto', boxShadow: '0 8px 30px rgba(0,0,0,.35)' }}>
            <Stage
              ref={stageRef}
              width={Math.round(W * displayScale)}
              height={Math.round(H * displayScale)}
              scaleX={displayScale}
              scaleY={displayScale}
              style={{ background: transparentExport ? 'transparent' : '#f7f7f7' }}
              onMouseDown={(e) => { if (e.target === e.target.getStage()) setSelectedId(null) }}
              onTap={(e) => { if (e.target === e.target.getStage()) setSelectedId(null) }}
            >
              <Layer>
                {!transparentExport && <Rect x={0} y={0} width={W} height={H} fill="#ffffff" listening={false} />}
                {!exporting && showGrid && grid}
                {items.map((item) => (
                  <CanvasItem key={item.id} item={item} selected={!exporting && item.id === selectedId} onSelect={() => setSelectedId(item.id)} onChange={(patch) => update(item.id, patch)} />
                ))}
              </Layer>
            </Stage>
          </div>
        </div>

        <div className="panel">
          <h3>Capas / Selección</h3>
          {selected ? (
            <>
              <div className="field"><label>Nombre</label><div className="muted small">{selected.name}</div></div>
              <div className="field"><label>Ancho (cm)</label><input type="number" step={0.1} value={pxToCm(selected.width, dpi).toFixed(2)} onChange={e=>{const wcm=+e.target.value||1; const ratio=wcm/pxToCm(selected.width,dpi); update(selected.id,{width: cmToPx(wcm,dpi), height: Math.round(selected.height*ratio)})}} /></div>
              <div className="field"><label>Alto (cm)</label><input type="number" step={0.1} value={pxToCm(selected.height, dpi).toFixed(2)} onChange={e=>{const hcm=+e.target.value||1; const ratio=hcm/pxToCm(selected.height,dpi); update(selected.id,{height: cmToPx(hcm,dpi), width: Math.round(selected.width*ratio)})}} /></div>
              <div className="field"><label>Opacidad: {Math.round(selected.opacity*100)}%</label><input type="range" min={0} max={100} value={Math.round(selected.opacity*100)} onChange={e=>update(selected.id,{opacity:+e.target.value/100})} /></div>
              <div className="row" style={{marginBottom:8}}>
                <button className="btn secondary small" onClick={duplicateSelected}>Duplicar</button>
                <button className="btn ghost small" onClick={()=>duplicateMany(4)}>+4 copias</button>
                <button className="btn ghost small" onClick={removeSelected}>Borrar</button>
              </div>
              <div className="row" style={{marginBottom:8}}>
                <button className="btn ghost small" onClick={bringForward}>Adelante</button>
                <button className="btn ghost small" onClick={sendBack}>Atrás</button>
              </div>
              <div className="row" style={{marginBottom:8}}>
                <button className="btn ghost small" onClick={()=>align('left')}>Izq</button>
                <button className="btn ghost small" onClick={()=>align('center')}>Centro</button>
                <button className="btn ghost small" onClick={()=>align('right')}>Der</button>
              </div>
              <div className="row">
                <button className="btn ghost small" onClick={()=>update(selected.id,{locked: !selected.locked})}>{selected.locked ? 'Desbloquear' : 'Bloquear'}</button>
                <button className="btn ghost small" onClick={()=>update(selected.id,{visible: !selected.visible})}>{selected.visible ? 'Ocultar' : 'Mostrar'}</button>
              </div>
            </>
          ) : <div className="muted small">Seleccioná un diseño en la lámina.</div>}

          <div className="section-title">CAPAS ({items.length})</div>
          <div className="layer-list">
            {[...items].reverse().map((it) => (
              <button key={it.id} className={`layer-item ${it.id===selectedId?'active':''}`} onClick={()=>setSelectedId(it.id)} style={{textAlign:'left'}}>
                <span style={{width:18, opacity: it.visible?1:.3}}>▣</span>
                <span style={{flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{it.name}</span>
                {it.locked && <span className="muted">🔒</span>}
              </button>
            ))}
            {items.length===0 && <div className="muted small">No hay capas todavía.</div>}
          </div>
        </div>
      </div>
    </div>
  )
}
