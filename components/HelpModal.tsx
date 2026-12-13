import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  HelpCircle,
  BookOpen,
  GraduationCap,
  ClipboardCheck,
  CreditCard,
  Calendar,
  Wrench,
  Video,
  LayoutDashboard,
  BookMarked,
  Library as LibraryIcon,
  Award,
  Bell,
  FileCheck2,
  MessagesSquare,
  ShieldAlert,
  BarChart3,
  Sparkles,
  Cookie,
  Accessibility,
  IdCard,
  HeartHandshake,
} from 'lucide-react';
import { useInstitutionalSettings, formatClp } from '../services/settingsService';

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: 'student' | 'teacher' | 'admin';
  onOpenUpdates?: () => void;
  onOpenLegal?: (tab: 'cookies' | 'privacy') => void;
}

const HelpModal: React.FC<HelpModalProps> = ({
  isOpen,
  onClose,
  userRole,
  onOpenUpdates,
  onOpenLegal,
}) => {
  const settings = useInstitutionalSettings();
  const isStaff = userRole === 'teacher' || userRole === 'admin';

  useEffect(() => {
    if (isOpen) {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, onClose]);

  const sections: Array<{
    title: string;
    icon: React.ReactNode;
    description: string;
    howToUse: string;
    role: 'all' | 'student' | 'staff';
  }> = [
    {
      title: isStaff ? 'Inicio (Tablero Docente / Dirección)' : 'Inicio (Tablero Principal)',
      icon: <LayoutDashboard className="w-5 h-5 text-[#10b981]" />,
      description: isStaff
        ? 'Resumen de estudiantes activos, historial reciente de comunicados y accesos directos a notas, solicitudes, comunidad y administración.'
        : 'Resumen de tu módulo vigente, acceso «Continuar donde quedaste», última clase publicada, promedio general, asistencia, pagos y avisos.',
      howToUse: isStaff
        ? 'Cómo usar: Ingresa notas o publica avisos desde los accesos directos del tablero.'
        : 'Cómo usar: Revisa tus indicadores al entrar y presiona «Reanudar clase» o «Mi Carnet Digital» con un toque.',
      role: 'all',
    },
    {
      title: 'Perfil y Notas · Hoja de Vida y Carnet Digital',
      icon: <IdCard className="w-5 h-5 text-[#fad02c]" />,
      description:
        'Expediente personal (acceso «Perfil» en la barra inferior) con tu Carnet Estudiantil Digital descargable en Imagen PNG o PDF, notas, cuotas y asistencias.',
      howToUse:
        'Cómo usar: Descarga tu carnet desde la parte superior, revisa tus calificaciones mes a mes o entra directo a «Justificar falta».',
      role: 'student',
    },
    {
      title: 'Malla Curricular',
      icon: <BookMarked className="w-5 h-5 text-[#0a3352] dark:text-[#fad02c]" />,
      description:
        'Plan completo de los 6 años (24 módulos en 3 ciclos) para visualizar asignaturas aprobadas, en curso y pendientes.',
      howToUse:
        'Cómo usar: Navega año por año para conocer tu trayectoria y proyectar los próximos módulos.',
      role: 'student',
    },
    {
      title: 'Asistencia y Justificativos Rápidos',
      icon: <ClipboardCheck className="w-5 h-5 text-[#10b981]" />,
      description:
        'Registro digital de asistencia mediante escaneo QR o enlace compartido por tu profesor, junto al historial en calendario y acceso directo a justificar una inasistencia.',
      howToUse:
        'Cómo usar: Escanea el QR proyectado en clase o toca cualquier fecha sin marcar en el calendario para enviar tu justificativo.',
      role: 'student',
    },
    {
      title: 'Solicitudes y Justificativos',
      icon: <FileCheck2 className="w-5 h-5 text-sky-600 dark:text-cyan-300" />,
      description: isStaff
        ? 'Bandeja para revisar justificativos de inasistencia, prórrogas y consultas enviadas por los estudiantes, con respuesta y correo automático.'
        : 'Canal formal para justificar inasistencias con respaldo, pedir prórrogas o realizar consultas académicas.',
      howToUse: isStaff
        ? 'Cómo usar: Filtra por Pendientes, revisa adjuntos, escribe una respuesta y aprueba o rechaza (puede sumar asistencia directa).'
        : 'Cómo usar: Elige el tipo de solicitud, adjunta respaldo si corresponde y sigue el estado desde el historial.',
      role: 'all',
    },
    {
      title: 'Chat Grupal · Comunidad, Archivos y Enlaces',
      icon: <MessagesSquare className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
      description:
        'Acceso directo «Chat» en la barra inferior con globo de mensajes no leídos. Permite mencionar con @, responder citando y compartir archivos (hasta 8 MB) o enlaces web.',
      howToUse:
        'Cómo usar: Entra desde «Chat» en la barra inferior, escribe @ para mencionar, toca la flecha para citar o usa el clip para adjuntar archivos o enlaces.',
      role: 'all',
    },
    {
      title: 'Certificados Oficiales con QR',
      icon: <Award className="w-5 h-5 text-[#f97316]" />,
      description:
        'Emisión digital en PDF de Alumno Regular, Concentración de Notas, Certificado Financiero y Egreso/Graduación con validación QR.',
      howToUse:
        'Cómo usar: Selecciona el documento habilitado para descargar el PDF; cualquier entidad puede validar el código QR en línea.',
      role: 'all',
    },
    {
      title: 'Clases Grabadas y Progreso por Video',
      icon: <Video className="w-5 h-5 text-[#f97316]" />,
      description:
        'Listas de reproducción oficiales de YouTube organizadas por ciclo y módulo, con registro personal de clases vistas y reanudación rápida.',
      howToUse:
        'Cómo usar: Despliega un módulo para ver cada video, marca tus clases vistas en la casilla y retoma luego desde el Tablero.',
      role: 'all',
    },
    {
      title: 'Muro Vivo de Oración',
      icon: <HeartHandshake className="w-5 h-5 text-rose-500" />,
      description:
        'Espacio dedicado a la intercesión y gratitud separado del chat rápido. Permite publicar con tu nombre o de forma anónima, confirmar oración y registrar testimonios respondidos.',
      howToUse:
        'Cómo usar: Ábrelo desde «Explorar Portal» o tu Tablero, pulsa «Orar por esto» en cada tarjeta y celebra cuando una petición sea respondida.',
      role: 'all',
    },
    {
      title: 'Biblia Online · Cuaderno Exegético y Plan de Lectura',
      icon: <BookOpen className="w-5 h-5 text-[#10b981]" />,
      description:
        'Lector bíblico en la nube con notas exegéticas por versículo etiquetadas por asignatura, Plan de Lectura ligado al módulo en curso y envío directo de versículos al Chat SBL.',
      howToUse:
        'Cómo usar: Sigue el Plan de Lectura en la parte superior, haz clic en un versículo para anotar o compartir en el chat y consulta todo en «Cuaderno Exegético».',
      role: 'all',
    },
    {
      title: 'Configuración, Lectura y Accesibilidad Global',
      icon: <Accessibility className="w-5 h-5 text-sky-700 dark:text-cyan-300" />,
      description:
        'Reúne tema claro/oscuro, instalación de la app y ajustes de lectura: tamaño de letra (desde Mínima hasta Máxima), lectura cálida, alto contraste, espaciado amplio y menos animaciones.',
      howToUse:
        'Cómo usar: Presiona «Configuración» en la barra superior (o «Lectura» dentro de la Biblia Online) para adaptar todo el portal.',
      role: 'all',
    },
    {
      title: 'Biblioteca Digital y Documentos',
      icon: <LibraryIcon className="w-5 h-5 text-emerald-600" />,
      description:
        'Repositorio de libros teológicos, reglamentos y formularios oficiales del seminario en formato PDF.',
      howToUse:
        'Cómo usar: Filtra por categoría o título y abre cualquier documento en el visor integrado.',
      role: 'all',
    },
    {
      title: 'Anuncios y Calendario',
      icon: <Bell className="w-5 h-5 text-pink-500" />,
      description:
        'Comunicados institucionales o mensajes personales del cuerpo docente y fechas clave del año académico.',
      howToUse:
        'Cómo usar: Consulta primero los avisos urgentes y navega mes a mes en el calendario.',
      role: 'all',
    },
    {
      title: 'Pagos y Tesorería',
      icon: <CreditCard className="w-5 h-5 text-[#0a3352] dark:text-blue-400" />,
      description: `Cuenta bancaria institucional vigente para matrícula (${formatClp(settings.enrollment_fee_clp)}) y mensualidad (${formatClp(settings.monthly_fee_clp)}) en modalidad Regular.`,
      howToUse:
        'Cómo usar: Copia los datos de transferencia y remite tu comprobante detallando nombre completo y mes cancelado.',
      role: 'all',
    },
    {
      title: 'Herramientas de Estudio',
      icon: <Wrench className="w-5 h-5 text-[#fad02c]" />,
      description:
        'Accesos a utilidades exegéticas y recursos externos de apoyo para el estudio bíblico y ministerial.',
      howToUse:
        'Cómo usar: Selecciona el recurso que necesites para abrirlo en una pestaña independiente.',
      role: 'all',
    },
    {
      title: 'Gestión Docente · Radar, Bitácora Pastoral y Recordatorio Masivo',
      icon: <ShieldAlert className="w-5 h-5 text-rose-500" />,
      description:
        'Ingreso individual o masivo de notas, asistencia QR, Radar de Retención con Bitácora de Acompañamiento Pastoral privada, revisión de solicitudes y Recordatorio Masivo por correo.',
      howToUse:
        'Cómo usar: Entra desde «Gestión» y usa «Bitácora» en el Radar de Retención para registrar conversaciones confidenciales y fechas de seguimiento por alumno.',
      role: 'staff',
    },
    {
      title: 'Administración Central y Administrador General',
      icon: <BarChart3 className="w-5 h-5 text-[#0a3352] dark:text-[#fad02c]" />,
      description: `Control de usuarios, Admisión Online, parámetros editables, estadísticas, informes PDF/Excel (${settings.module_hours_default} hrs/módulo), playlists y opciones exclusivas del Administrador General (eliminar alumnos y modo mantención).`,
      howToUse:
        'Cómo usar: Entra desde «Admin» en la barra inferior; el Administrador General cuenta además con las opciones de Mantención Web y eliminación de cuentas de alumno.',
      role: 'staff',
    },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="sbl-glass-strong rounded-[2.25rem] w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col"
          >
            {/* Header */}
            <div className="p-6 sm:p-8 border-b border-slate-200/70 dark:border-white/10 bg-white/55 dark:bg-[#06182c]/70 backdrop-blur-md flex justify-between items-center shrink-0">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-[#0a3352] dark:bg-[#fad02c] rounded-2xl flex items-center justify-center shadow-md shrink-0">
                  <HelpCircle className="w-6 h-6 text-[#fad02c] dark:text-[#041423]" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="help-modal-title" className="text-xl sm:text-2xl font-black sbl-section-heading">
                    {userRole === 'student'
                      ? 'Manual y Guía del Estudiante'
                      : userRole === 'teacher'
                        ? 'Manual y Guía Docente'
                        : 'Manual y Guía del Portal'}
                  </h2>
                  <p className="text-[10px] font-black text-sky-700 dark:text-cyan-300 uppercase tracking-widest">
                    Qué hace y cómo usar cada herramienta
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar guía del portal"
                className="w-10 h-10 sbl-card-inner rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 transition-all sbl-focus-ring cursor-pointer shrink-0"
              >
                <X className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-grow overflow-y-auto p-6 sm:p-8 space-y-5 scrollbar-hide">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl sbl-glass-subtle border border-cyan-500/20">
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                  Explora las herramientas disponibles para tu perfil en el <span className="font-black text-sky-800 dark:text-[#fad02c]">Seminario Bíblico Logos</span>. También puedes revisar el detalle de las novedades recientes.
                </p>
                {onOpenUpdates && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenUpdates();
                    }}
                    className="whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs flex items-center gap-2 shadow-sm hover:opacity-95 cursor-pointer sbl-focus-ring"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Recorrido Portal 2.0</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3.5">
                {sections
                  .filter((s) => {
                    if (s.role === 'all') return true;
                    if (s.role === 'staff') return isStaff;
                    return userRole === 'student';
                  })
                  .map((section, idx) => (
                    <div key={idx} className="flex gap-4 p-4 sm:p-5 sbl-card-inner rounded-2xl hover:border-cyan-500/40 transition-all group">
                      <div className="shrink-0 w-10 h-10 sbl-glass-subtle rounded-xl flex items-center justify-center transition-all">
                        {section.icon}
                      </div>
                      <div className="space-y-1.5">
                        <h4 className="font-black text-slate-900 dark:text-white text-sm">{section.title}</h4>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-medium">{section.description}</p>
                        <p className="text-[11px] text-sky-800 dark:text-[#fad02c] font-bold leading-snug">{section.howToUse}</p>
                      </div>
                    </div>
                  ))}
              </div>

              <div className="sbl-hero-card p-6 rounded-3xl text-white mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h4 className="font-black mb-1.5 flex items-center gap-2 text-sm">
                    <Calendar className="w-4 h-4 text-cyan-300 dark:text-[#fad02c]" /> Soporte, Secretaría y Privacidad
                  </h4>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    Consultas académicas o rectificación de datos: <span className="text-cyan-300 dark:text-[#fad02c] font-bold">seminariobiblicop@gmail.com</span>.
                  </p>
                </div>
                {onOpenLegal && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLegal('cookies');
                    }}
                    className="whitespace-nowrap shrink-0 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs flex items-center gap-2 cursor-pointer"
                  >
                    <Cookie className="w-4 h-4 text-[#fad02c]" />
                    <span>Cookies y Privacidad</span>
                  </button>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="p-5 sm:p-6 bg-white/55 dark:bg-[#06182c]/70 backdrop-blur-md border-t border-slate-200/70 dark:border-white/10 flex justify-center shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] px-10 py-3 rounded-2xl font-black shadow-lg transition-all active:scale-95 cursor-pointer text-xs sm:text-sm tracking-wide sbl-focus-ring"
              >
                ENTENDIDO, ¡GRACIAS!
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default HelpModal;
