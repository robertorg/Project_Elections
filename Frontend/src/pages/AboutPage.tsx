import { useEffect, useState } from 'react';
import { GitBranch, ExternalLink, Users2, Wrench, Server } from 'lucide-react';
import SeoBlock from '../components/SeoBlock';

interface Contributor {
  login: string;
  avatar_url: string;
  html_url: string;
  contributions: number;
}

export default function AboutPage() {
  const [contribs, setContribs]     = useState<Contributor[]>([]);
  const [loading, setLoading]       = useState(true);
  const [fetchErr, setFetchErr]     = useState<string | null>(null);

  useEffect(() => {
    const loadContribs = async () => {
      try {
        const response = await fetch(
          'https://api.github.com/repos/robertorondo/onpe-electoral-platform/contributors',
          { headers: { 'Accept': 'application/vnd.github.v3+json' } }
        );
        if (!response.ok) throw new Error('Failed to fetch contributors');
        const data = await response.json();
        setContribs(data);
      } catch (err) {
        setFetchErr(err instanceof Error ? err.message : 'Error al cargar colaboradores');
        console.error('Error fetching contributors:', err);
      } finally {
        setLoading(false);
      }
    };

    loadContribs();
  }, []);

  const techStack = {
    frontend: [
      { name: 'React', version: '19.2.4' },
      { name: 'TypeScript', version: '6.0.2' },
      { name: 'Vite', version: '8.0.4' },
      { name: 'React Router', version: '7.14.1' },
      { name: 'Tailwind CSS', version: '4.2.2' },
      { name: 'Lucide Icons', version: '1.8.0' },
      { name: 'D3-geo', version: '3.1.1' },
      { name: 'Lightweight Charts', version: '4.2.3' },
    ],
    backend: [
      { name: 'Python', version: '3.x' },
      { name: 'FastAPI', version: '-' },
      { name: 'Uvicorn', version: '-' },
      { name: 'APScheduler', version: '-' },
    ],
    devops: [
      { name: 'Docker', version: '-' },
      { name: 'Nginx', version: '-' },
    ],
  };

  return (
    <div className="min-h-screen py-8">
      <div className="text-center mb-12">
        <h1 className="text-4xl font-bold mb-4" style={{ color: 'var(--tx1)' }}>
          Acerca de la Plataforma Electoral Perú 2026
        </h1>
        <p className="text-lg mb-6" style={{ color: 'var(--tx2)' }}>
          Una WebApp para visualizar y analizar datos electorales en tiempo real.
        </p>
      </div>

      <div
        className="rounded-lg p-8 mb-12 border"
        style={{ backgroundColor: 'var(--bg-alt)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-3 mb-4">
          <GitBranch size={24} style={{ color: 'var(--c-rla)' }} />
          <h2 className="text-2xl font-bold" style={{ color: 'var(--tx1)' }}>
            ¿Quieres colaborar?
          </h2>
        </div>
        <p className="mb-4" style={{ color: 'var(--tx2)' }}>
          Este proyecto es de código abierto y buscamos colaboradores apasionados por la democracia electoral.
          Si tienes ideas, mejoras o quieres ayudar, ¡nos encantaría tenerte en el equipo!
        </p>
        <a
          href="https://github.com/robertorondo/onpe-electoral-platform"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-lg font-semibold transition-all hover:opacity-80"
          style={{ backgroundColor: 'var(--c-rla)', color: 'var(--bg)' }}
        >
          <GitBranch size={18} />
          Ver Repositorio
          <ExternalLink size={16} />
        </a>
      </div>

      <div className="mb-12">
        <h2 className="text-2xl font-bold mb-6 flex items-center gap-2" style={{ color: 'var(--tx1)' }}>
          <Users2 size={28} />
          Desarrolladores y Colaboradores
        </h2>

        {loading && (
          <div className="text-center py-12" style={{ color: 'var(--tx2)' }}>
            Cargando colaboradores...
          </div>
        )}

        {fetchErr && (
          <div
            className="p-4 rounded-lg"
            style={{ backgroundColor: '#fee', color: '#c33' }}
          >
            No se pudieron cargar los colaboradores: {fetchErr}
          </div>
        )}

        {!loading && !fetchErr && contribs.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {contribs.map((c) => (
              <a
                key={c.login}
                href={c.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="group p-4 rounded-lg border transition-all hover:scale-105"
                style={{ backgroundColor: 'var(--bg-alt)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center gap-4">
                  <img
                    src={c.avatar_url}
                    alt={c.login}
                    className="w-16 h-16 rounded-full object-cover"
                  />
                  <div className="flex-1">
                    <h3
                      className="font-semibold group-hover:opacity-80 transition-opacity"
                      style={{ color: 'var(--c-rla)' }}
                    >
                      {c.login}
                    </h3>
                    <p className="text-sm" style={{ color: 'var(--tx2)' }}>
                      {c.contributions} contribuciones
                    </p>
                  </div>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="text-2xl font-bold mb-8 flex items-center gap-2" style={{ color: 'var(--tx1)' }}>
          <Wrench size={28} />
          Stack
        </h2>

        <div className="mb-8">
          <h3
            className="text-xl font-semibold mb-4 pb-2 border-b"
            style={{ color: 'var(--c-rla)', borderColor: 'var(--border)' }}
          >
            Frontend
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {techStack.frontend.map((tech) => (
              <div
                key={tech.name}
                className="p-3 rounded-lg border text-center"
                style={{ backgroundColor: 'var(--bg-alt)', borderColor: 'var(--border)' }}
              >
                <div className="font-semibold text-sm" style={{ color: 'var(--tx1)' }}>{tech.name}</div>
                <div className="text-xs" style={{ color: 'var(--tx2)' }}>{tech.version}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="mb-8">
          <h3
            className="text-xl font-semibold mb-4 pb-2 border-b"
            style={{ color: 'var(--c-rla)', borderColor: 'var(--border)' }}
          >
            Backend
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {techStack.backend.map((tech) => (
              <div
                key={tech.name}
                className="p-3 rounded-lg border text-center"
                style={{ backgroundColor: 'var(--bg-alt)', borderColor: 'var(--border)' }}
              >
                <div className="font-semibold text-sm" style={{ color: 'var(--tx1)' }}>{tech.name}</div>
                <div className="text-xs" style={{ color: 'var(--tx2)' }}>{tech.version}</div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3
            className="text-xl font-semibold mb-4 pb-2 border-b"
            style={{ color: 'var(--c-rla)', borderColor: 'var(--border)' }}
          >
            DevOps & Infraestructura
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {techStack.devops.map((tech) => (
              <div
                key={tech.name}
                className="p-3 rounded-lg border text-center"
                style={{ backgroundColor: 'var(--bg-alt)', borderColor: 'var(--border)' }}
              >
                <div className="font-semibold text-sm" style={{ color: 'var(--tx1)' }}>{tech.name}</div>
                <div className="text-xs" style={{ color: 'var(--tx2)' }}>{tech.version}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        className="rounded-lg p-8 mt-12 border"
        style={{ backgroundColor: 'var(--bg-alt)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-3 mb-4">
          <Server size={24} style={{ color: 'var(--c-rla)' }} />
          <h2 className="text-2xl font-bold" style={{ color: 'var(--tx1)' }}>
            Infraestructura
          </h2>
        </div>
        <p className="mb-2" style={{ color: 'var(--tx2)' }}>
          Este proyecto está containerizado con Docker y desplegado con Nginx.
        </p>
      </div>
      <SeoBlock>
        <h1>Acerca de la Plataforma Electoral Perú 2026</h1>
        <p>
          La Plataforma Electoral Perú 2026 es una plataforma de código abierto para visualizar en tiempo real los
          resultados de las elecciones presidenciales Perú 2026. Desarrollada para ofrecer
          transparencia y acceso a los datos oficiales de la ONPE de manera clara y actualizada.
        </p>
        <h2>Tecnología y equipo</h2>
        <ul>
          <li>Datos en tiempo real de la ONPE oficial</li>
          <li>Código abierto disponible en GitHub</li>
          <li>Desarrollado por la comunidad peruana</li>
          <li>Actualizaciones automáticas de la ONPE</li>
        </ul>
      </SeoBlock>
    </div>
  );
}
