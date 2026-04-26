import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';

const Dashboard       = lazy(() => import('./pages/Dashboard'));
const MapPage         = lazy(() => import('./pages/MapPage'));
const CandidatosPage  = lazy(() => import('./pages/CandidatosPage'));
const HistorialPage   = lazy(() => import('./pages/HistorialPage'));
const PrediccionPage  = lazy(() => import('./pages/PrediccionPage'));
const AboutPage       = lazy(() => import('./pages/AboutPage'));
const APIPage         = lazy(() => import('./pages/APIPage'));
const UbigeoPage      = lazy(() => import('./pages/UbigeoPage'));
const ChatPage        = lazy(() => import('./pages/ChatPage'));
const ActasPage       = lazy(() => import('./pages/ActasPage'));
const ResultadosPeru2026 = lazy(() => import('./pages/ResultadosPeru2026'));
const NotFound        = lazy(() => import('./pages/NotFound'));

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/mapa': 'Mapa',
  '/candidatos': 'Candidatos',
  '/prediccion': 'Predicción',
  '/historial': 'Historial',
  '/chat': 'Asistente IA',
  '/about': 'Acerca de',
  '/API_DOCS': 'API Documentation',
  '/ubigeo': 'Códigos UBIGEO',
  '/actas': 'Actas Electorales',
  '/resultados-elecciones-peru-2026': 'Resultados en tiempo real de las elecciones Perú 2026',
};

const APP_NAME = 'Peru Electoral Data Analytics Platform';

function TitleSync() {
  const { pathname } = useLocation();
  useEffect(() => {
    const page = ROUTE_TITLES[pathname] ?? APP_NAME;
    document.title = `${page} | ${APP_NAME}`;
  }, [pathname]);
  return null;
}

function AppFooter() {
  const { pathname } = useLocation();
  if (pathname === '/chat') return null;
  return (
    <div className="text-center mt-8 pt-6 pb-5 text-[10px] border-t" style={{ color: 'var(--tx0)', borderColor: 'var(--border)' }}>
      <div className="font-semibold mb-1.5">{APP_NAME}</div>
      <div className="flex items-center justify-center flex-wrap gap-x-2 gap-y-1">
        <span>© 2026</span>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <TitleSync />
      <div className="max-w-[1600px] mx-auto px-5 py-4">
        <Navbar />
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/mapa" element={<MapPage />} />
            <Route path="/candidatos" element={<CandidatosPage />} />
            <Route path="/prediccion" element={<PrediccionPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/historial" element={<HistorialPage />} />
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/API_DOCS" element={<APIPage />} />
            <Route path="/ubigeo" element={<UbigeoPage />} />
            <Route path="/actas" element={<ActasPage />} />
            <Route path="/resultados-elecciones-peru-2026" element={<ResultadosPeru2026 />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        <AppFooter />
      </div>
    </BrowserRouter>
  );
}
