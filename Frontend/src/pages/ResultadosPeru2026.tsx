import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export default function ResultadosPeru2026() {
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setTimeout(() => {
      navigate('/', { replace: true });
    }, 100);
    return () => clearTimeout(timer);
  }, [navigate]);

  useEffect(() => {
    document.title = 'Resultados en tiempo real de las elecciones Perú 2026 | ONPE Data Platform';

    const descMeta = document.createElement('meta');
    descMeta.name = 'description';
    descMeta.content = 'Consulta los resultados en tiempo real de las elecciones presidenciales Perú 2026. Datos oficiales ONPE actualizados minuto a minuto.';
    document.head.appendChild(descMeta);

    const titleOg = document.createElement('meta');
    titleOg.setAttribute('property', 'og:title');
    titleOg.content = 'Resultados en tiempo real de las elecciones Perú 2026';
    document.head.appendChild(titleOg);

    const descOg = document.createElement('meta');
    descOg.setAttribute('property', 'og:description');
    descOg.content = 'Consulta los resultados en tiempo real de las elecciones presidenciales Perú 2026. Datos oficiales ONPE actualizados minuto a minuto.';
    document.head.appendChild(descOg);

    const imgOg = document.createElement('meta');
    imgOg.setAttribute('property', 'og:image');
    imgOg.content = '/preview.png';
    document.head.appendChild(imgOg);

    const urlOg = document.createElement('meta');
    urlOg.setAttribute('property', 'og:url');
    urlOg.content = `${window.location.origin}/resultados-elecciones-peru-2026`;
    document.head.appendChild(urlOg);

    const cardTw = document.createElement('meta');
    cardTw.setAttribute('name', 'twitter:card');
    cardTw.content = 'summary_large_image';
    document.head.appendChild(cardTw);

    const titleTw = document.createElement('meta');
    titleTw.setAttribute('name', 'twitter:title');
    titleTw.content = 'Resultados en tiempo real de las elecciones Perú 2026';
    document.head.appendChild(titleTw);

    const descTw = document.createElement('meta');
    descTw.setAttribute('name', 'twitter:description');
    descTw.content = 'Consulta los resultados en tiempo real de las elecciones presidenciales Perú 2026. Datos oficiales ONPE actualizados minuto a minuto.';
    document.head.appendChild(descTw);

    const imgTw = document.createElement('meta');
    imgTw.setAttribute('name', 'twitter:image');
    imgTw.content = '/preview.png';
    document.head.appendChild(imgTw);

    return () => {
      document.head.removeChild(descMeta);
      document.head.removeChild(titleOg);
      document.head.removeChild(descOg);
      document.head.removeChild(imgOg);
      document.head.removeChild(urlOg);
      document.head.removeChild(cardTw);
      document.head.removeChild(titleTw);
      document.head.removeChild(descTw);
      document.head.removeChild(imgTw);
    };
  }, []);

  return (
    <div style={{ textAlign: 'center', marginTop: '4rem' }}>
      <h1>Resultados en tiempo real de las elecciones Perú 2026</h1>
      <p>Redirigiendo al dashboard de resultados...</p>
    </div>
  );
}
