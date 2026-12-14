import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './styles.css'
import { Home, HostPick } from './pages/Home'
import { HostGame } from './pages/Host'
import { Play } from './pages/Play'
import { Maker } from './pages/Maker'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/j/:code" element={<Play />} />
        <Route path="/host" element={<HostPick />} />
        <Route path="/host/:code" element={<HostGame />} />
        <Route path="/make" element={<Maker />} />
        <Route path="/make/:id" element={<Maker />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
