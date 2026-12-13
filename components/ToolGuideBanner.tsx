import React, { useState } from 'react';
import { TabType } from '../types';
import { HelpCircle, ChevronDown, ChevronUp, Sparkles, CheckCircle2 } from 'lucide-react';
import { getInstitutionalSettingsSync, formatClp } from '../services/settingsService';

interface ToolGuideInfo {
  title: string;
  whatItDoes: string;
  howToUse: string[];
  tip?: string;
}

type RoleKey = 'student' | 'teacher' | 'admin';

function getRoleSpecificGuide(activeTab: TabType, role: RoleKey): ToolGuideInfo | null {
  const isStaff = role === 'teacher' || role === 'admin';
  const settings = getInstitutionalSettingsSync();

  switch (activeTab) {
    case TabType.DASHBOARD:
      return isStaff
        ? {
            title: 'Tablero Principal (Docencia y Dirección)',
            whatItDoes:
              'Centraliza el resumen de alumnos activos, los últimos comunicados emitidos y los accesos directos a notas, solicitudes, comunidad y administración.',
            howToUse: [
              'Usa «Ingresar Notas» o «Crear Comunicado» para resolver tareas docentes diarias en un clic.',
              'Revisa las tarjetas inferiores para entrar directo a Solicitudes, Chat de Comunidad o Admisión.',
              'Abre «Configuración» arriba si deseas achicar o agrandar el tamaño de fuente o activar lectura cómoda.',
            ],
            tip:
              role === 'admin'
                ? 'Desde la pestaña Administración puedes ajustar aranceles, ciclo, playlists y promociones sin republicar.'
                : 'En Gestión Profe dispones del Radar de Retención y la Planilla Masiva de Calificaciones.',
          }
        : {
            title: 'Tablero Principal',
            whatItDoes:
              'Resume tu módulo actual, te permite reanudar tu última clase vista y muestra tu estado financiero, asistencias, notas y avisos recientes.',
            howToUse: [
              'En «Continuar donde quedaste» o «Última clase» abre directamente la grabación más reciente de tu año.',
              'Revisa tu estado financiero y tu promedio actualizado en el módulo en curso.',
              'Usa «Mi Carnet Digital», «Marcar asistencia» o «Solicitudes» como accesos rápidos.',
            ],
            tip: 'En la barra superior tienes el botón «Configuración» para tema, tamaño de letra, novedades, ayuda e instalación.',
          };

    case TabType.MY_GRADES:
      return {
        title: 'Perfil y Notas · Hoja de Vida y Carnet Digital',
        whatItDoes:
          'Reúne tu Carnet Estudiantil Digital con código QR (descargable en imagen PNG o PDF), tus notas por módulo, cuotas mensuales y asistencias.',
        howToUse: [
          'En la parte superior descarga tu Carnet Estudiantil en formato Imagen (PNG) o PDF con respaldo QR.',
          'Revisa tus calificaciones, cuotas mensuales o entra directo a «Justificar falta» desde tu tarjeta de asistencias.',
          'Verifica tus pagos mensuales o envía una consulta en «Solicitudes» si requieres aclaración.',
        ],
      };

    case TabType.ACADEMIC_PROGRESS:
      return {
        title: 'Avance Curricular',
        whatItDoes:
          'Visualiza los 6 años de formación (24 módulos distribuidos en 3 ciclos) y el estado de cada asignatura en tu trayectoria.',
        howToUse: [
          'Explora los bloques de 1° a 6° Año para revisar el plan bíblico completo.',
          'Compara tus módulos aprobados con las asignaturas pendientes por cursar.',
        ],
      };

    case TabType.ATTENDANCE:
      return {
        title: 'Asistencia',
        whatItDoes:
          'Permite registrar tu presencia en cada sesión mediante código QR o enlace directo compartido por tu docente y justificar faltas desde el calendario.',
        howToUse: [
          'Escanea el código QR proyectado en clase o abre el enlace enviado por el profesor.',
          'Confirma que aparezca el comprobante con fecha y nombre del módulo.',
          'Si faltaste a una clase, toca la fecha sin marcar en el calendario o el botón «Justificar esta falta» arriba.',
        ],
      };

    case TabType.CERTIFICATES:
      return {
        title: 'Certificados Oficiales con QR',
        whatItDoes:
          isStaff
            ? 'Genera y verifica certificados digitales con código QR (Alumno Regular, Concentración de Notas, Financiero y Egreso).'
            : 'Emite y descarga en PDF tus certificados de Alumno Regular, Concentración de Notas, Financiero o Egreso con validación QR.',
        howToUse: [
          'Selecciona el documento habilitado según el nivel y modalidad académica.',
          'Presiona «Generar / Descargar PDF» para obtener el certificado firmado digitalmente.',
          'Cualquier entidad puede verificar su validez escaneando el código QR impreso.',
        ],
        tip: isStaff
          ? 'Los estudiantes en modalidad Oyente no generan certificados oficiales conducentes a título.'
          : 'Los alumnos en modalidad Oyente no emiten certificados oficiales conducentes a título.',
      };

    case TabType.RECORDED_CLASSES:
      return {
        title: 'Clases Grabadas',
        whatItDoes:
          isStaff
            ? 'Catálogo completo de listas de reproducción YouTube de los 24 módulos con estado de visibilidad y control por video.'
            : 'Reúne las grabaciones de tus módulos habilitados en YouTube y guarda automáticamente tu avance video por video.',
        howToUse: [
          'Elige el ciclo académico vigente en la parte superior.',
          'Haz clic en un módulo para desplegar sus videos o abrir la lista completa en YouTube.',
          isStaff
            ? 'Los módulos marcados como ocultos solo son visibles para docentes y administradores hasta liberarlos en Administración → Playlists.'
            : 'Marca cada clase vista con su casilla para actualizar la barra de progreso y retomar luego desde el Tablero.',
        ],
      };

    case TabType.LIBRARY:
      return {
        title: 'Biblioteca Digital',
        whatItDoes:
          'Almacena libros teológicos y documentos de consulta en PDF organizados por categoría.',
        howToUse: [
          'Usa el buscador o los filtros superiores para ubicar un título.',
          'Presiona «Abrir» para leer en el visor integrado o descargarlo.',
        ],
      };

    case TabType.REQUESTS:
      return isStaff
        ? {
            title: 'Gestión de Solicitudes y Justificativos',
            whatItDoes:
              'Bandeja centralizada para revisar justificativos de inasistencia, prórrogas de pago, consultas y solicitudes recibidas.',
            howToUse: [
              'Filtra por «Pendientes» o «En Revisión» y abre los archivos o enlaces de respaldo.',
              'Redacta la respuesta institucional y presiona «Aprobar» o «Rechazar» (puedes acreditar la asistencia en un clic).',
              'Al resolver un caso se crea aviso interno y notificación automática al correo del estudiante.',
            ],
          }
        : {
            title: 'Centro de Solicitudes y Justificativos',
            whatItDoes:
              'Canal formal para enviar justificativos de inasistencia, solicitar prórrogas, pedir certificados o realizar consultas académicas.',
            howToUse: [
              'Presiona «Nueva Solicitud», elige el tipo de trámite y detalla el motivo o fecha.',
              'Adjunta un respaldo en imagen/PDF o enlace si corresponde y envíala.',
              'Revisa tu historial para seguir el estado y recibir aviso por correo cuando sea respondida.',
            ],
          };

    case TabType.COMMUNITY:
      return {
        title: 'Comunidad · Chat Grupal en Vivo',
        whatItDoes:
          isStaff
            ? 'Salas en tiempo real por curso y canales generales, con menciones (@), respuestas citadas tipo WhatsApp, archivos adjuntos y enlaces.'
            : 'Chat grupal en tiempo real organizado en Muro General, Oración y el grupo de tu año, con menciones, archivos y enlaces.',
        howToUse: [
          'Elige la sala y escribe @ para mencionar a un compañero o docente y avisarle por correo; usa el clip para adjuntar archivos o enlaces.',
          'Usa la flecha en cualquier burbuja para responder citando ese mensaje de forma destacada.',
          isStaff
            ? 'Como docente o administrador puedes fijar mensajes importantes arriba del canal con el ícono de alfiler.'
            : 'Al recibir una mención (@) o respuesta a un mensaje tuyo, recibirás aviso en el chat y en tu correo registrado.',
        ],
      };

    case TabType.ANNOUNCEMENTS:
      return isStaff
        ? {
            title: 'Historial y Gestión de Comunicados',
            whatItDoes:
              'Muestra los avisos oficiales publicados para todos los estudiantes, módulos o destinatarios individuales.',
            howToUse: [
              'Filtra por categoría (Urgentes, Recordatorios, Directos o Informativos) o busca por emisor.',
              'Para publicar un comunicado nuevo con copia al correo, usa Gestión Profe → Redactar Comunicado.',
            ],
          }
        : {
            title: 'Comunicados Institucionales',
            whatItDoes:
              'Reúne los avisos oficiales generales y los mensajes directos enviados para ti por dirección y docentes.',
            howToUse: [
              'Revisa primero los avisos destacados como Urgente o Recordatorio.',
              'Usa el buscador o los filtros superiores para encontrar circulares anteriores.',
            ],
          };

    case TabType.CALENDAR:
      return {
        title: 'Calendario Académico',
        whatItDoes:
          'Presenta fechas de inicio de módulos, evaluaciones y actividades registradas para el año lectivo.',
        howToUse: [
          'Revisa las fechas próximas mes a mes para planificar tus entregas y conexiones en vivo.',
          ...(isStaff
            ? ['Como parte del equipo docente puedes agregar o actualizar eventos directamente desde esta vista.']
            : []),
        ],
      };

    case TabType.BIBLE:
      return {
        title: 'Biblia Online · Cuaderno Exegético en la Nube y Plan de Lectura',
        whatItDoes:
          'Lector bíblico multipasaje sincronizado en la nube con notas exegéticas, etiquetas de asignatura, plan de lectura ligado al módulo en curso y envío directo de versículos al chat.',
        howToUse: [
          'En el panel superior sigue el Plan de Lectura de tu módulo, salta directo a cada capítulo y marca tu progreso.',
          'Haz clic en cualquier versículo para resaltarlo, redactar una nota exegética o compartirlo con tu reflexión en el Chat SBL.',
          'Abre «Cuaderno Exegético» para buscar tus apuntes por módulo y ajusta la lectura cómoda desde «Lectura» o «Configuración».',
        ],
      };

    case TabType.PRAYER_WALL:
      return {
        title: 'Muro Vivo de Oración',
        whatItDoes:
          'Espacio sereno de intercesión y gratitud, separado del flujo rápido del chat, con apoyo comunitario, opción anónima y celebración de testimonios respondidos.',
        howToUse: [
          'Presiona «Compartir Petición o Gratitud» para publicar con tu nombre o de forma anónima («Hermano/a en Cristo»).',
          'Haz clic en «Orar por esto» en las tarjetas para unirte en intercesión y sumar apoyo visible.',
          'Cuando Dios responda tu petición, marca «Oración Respondida» para compartir un testimonio edificante.',
        ],
      };

    case TabType.DOCUMENTS:
      return {
        title: 'Documentos Oficiales',
        whatItDoes:
          'Agrupa reglamentos, manual del estudiante, programas de estudio y formularios institucionales en PDF.',
        howToUse: ['Haz clic sobre cualquier documento para abrirlo o descargarlo en PDF.'],
      };

    case TabType.TRANSFER:
      return {
        title: 'Datos de Transferencia y Pagos',
        whatItDoes: `Entrega los datos bancarios oficiales del seminario e indica cómo informar el pago de matrícula (${formatClp(settings.enrollment_fee_clp)}) o mensualidad (${formatClp(settings.monthly_fee_clp)}).`,
        howToUse: [
          'Copia los datos de la cuenta institucional para realizar tu transferencia bancaria.',
          'Envía el comprobante al correo o WhatsApp de tesorería indicando nombre completo y mes pagado.',
        ],
      };

    case TabType.TOOLS:
      return {
        title: 'Herramientas de Estudio',
        whatItDoes:
          'Reúne accesos directos a utilidades externas de apoyo para exégesis, diccionarios bíblicos y preparación de sermones.',
        howToUse: ['Selecciona el recurso que necesites para abrirlo en una pestaña nueva.'],
      };

    case TabType.TEACHER_PANEL:
      return {
        title: 'Gestión Docente',
        whatItDoes:
          'Centro de trabajo del profesor: gestión individual de alumnos, planilla masiva de notas, asistencia QR, Radar de Retención con Bitácora Pastoral, solicitudes y recordatorio masivo.',
        howToUse: [
          'Alterna entre Gestión Individual, Planilla Masiva, Asistencia Maestro, Radar de Retención, Recordatorio Masivo y Solicitudes.',
          'En Radar de Retención abre «Bitácora» junto a cada estudiante para registrar seguimientos privados, fechas de revisión y casos resueltos.',
          'En «Recordatorio Masivo» filtra por año, atrasos o asistencia y envía correos manuales solo cuando lo solicites.',
        ],
      };

    case TabType.ADMINISTRATION:
      return {
        title: 'Administración',
        whatItDoes:
          'Control completo del seminario: usuarios, postulantes, estadísticas, informes PDF/Excel, playlists YouTube, parámetros y funciones del Administrador General.',
        howToUse: [
          'Usa las subpestañas superiores para navegar entre Alumnos, Postulantes, Estadísticas, Informes, Playlists, Parámetros y Sistema.',
          'En Postulantes aprueba solicitudes (revisión académica + matrícula pagada) y crea la cuenta en un clic.',
          'Si tienes perfil de Administrador General dispondrás además de eliminación de alumnos y pantalla de Mantención Web.',
        ],
      };

    default:
      return null;
  }
}

interface ToolGuideBannerProps {
  activeTab: TabType;
  userRole?: RoleKey;
  onOpenUpdates?: () => void;
  onOpenFullHelp: () => void;
}

const ToolGuideBanner: React.FC<ToolGuideBannerProps> = ({
  activeTab,
  userRole = 'student',
  onOpenFullHelp,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const guide = getRoleSpecificGuide(activeTab, userRole);

  if (!guide) return null;

  return (
    <div className="mb-4 animate-fade-in">
      <div className="sbl-glass-subtle rounded-2xl border border-cyan-500/20 dark:border-sky-300/15 px-3.5 py-2.5 transition-all">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <HelpCircle className="w-4 h-4 text-sky-700 dark:text-[#fad02c] shrink-0" />
            <p className="text-xs text-slate-700 dark:text-slate-200 leading-snug truncate sm:whitespace-normal">
              <strong className="text-slate-900 dark:text-white font-black">{guide.title}</strong>
              <span className="hidden md:inline text-slate-600 dark:text-slate-300">: {guide.whatItDoes}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-expanded={isExpanded}
            className="whitespace-nowrap shrink-0 px-2.5 py-1 rounded-lg bg-[#0a3352]/10 dark:bg-white/10 text-[#0a3352] dark:text-white hover:bg-[#0a3352]/15 dark:hover:bg-white/15 text-[11px] font-black flex items-center gap-1 cursor-pointer sbl-focus-ring"
          >
            <span>{isExpanded ? 'Ocultar' : 'Guía rápida'}</span>
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {isExpanded && (
          <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2.5 animate-fade-in">
            <p className="md:hidden text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              {guide.whatItDoes}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {guide.howToUse.map((step, index) => (
                <div
                  key={index}
                  className="p-3 rounded-xl sbl-card-inner flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200"
                >
                  <span className="w-5 h-5 rounded-md bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-[10px] flex items-center justify-center shrink-0">
                    {index + 1}
                  </span>
                  <span className="leading-snug font-medium">{step}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
              {guide.tip ? (
                <span className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  {guide.tip}
                </span>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={onOpenFullHelp}
                className="text-sky-800 dark:text-[#fad02c] font-bold hover:underline cursor-pointer self-start sm:self-auto"
              >
                Abrir manual completo de todas las herramientas →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ToolGuideBanner;
