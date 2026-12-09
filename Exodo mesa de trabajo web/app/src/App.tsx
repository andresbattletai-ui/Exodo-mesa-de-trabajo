import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Home from './pages/Home'
import Mesa from './pages/Mesa'
import Bot from './pages/Bot'
import Designs from './pages/Designs'
import Settings from './pages/Settings'
import RemoveBg from './pages/tools/RemoveBg'
import Upscale from './pages/tools/Upscale'
import Halftone from './pages/tools/Halftone'
import Knockout from './pages/tools/Knockout'
import ColorTools from './pages/tools/ColorTools'
import Vectorize from './pages/tools/Vectorize'
import Gangsheet from './pages/tools/Gangsheet'
import SemiTransparency from './pages/tools/SemiTransparency'
import ImageTools from './pages/tools/ImageTools'
import Mockup from './pages/Mockup'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/app" element={<Home />} />
        <Route path="/mesa" element={<Mesa />} />
        <Route path="/mockups" element={<Mockup />} />
        <Route path="/bot" element={<Bot />} />
        <Route path="/mis-disenos" element={<Designs />} />
        <Route path="/ajustes" element={<Settings />} />

        <Route path="/tools/quitar-fondo" element={<RemoveBg />} />
        <Route path="/tools/upscale" element={<Upscale />} />
        <Route path="/tools/semitono" element={<Halftone />} />
        <Route path="/tools/calado" element={<Knockout />} />
        <Route path="/tools/color" element={<ColorTools />} />
        <Route path="/tools/vectorizar" element={<Vectorize />} />
        <Route path="/tools/gangsheet" element={<Gangsheet />} />
        <Route path="/tools/semitransparencias" element={<SemiTransparency />} />
        <Route path="/tools/efectos" element={<ImageTools />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
