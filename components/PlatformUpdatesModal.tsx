import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { TabType } from '../types';
import { PORTAL_VERSION } from '../config/academic';
import { SblCrestBadge } from './InstitutionalBanner';
import {
  X,
  ArrowRight,
  ArrowLeft,
  Sun,
  Sunset,
  Moon,
  MessagesSquare,
  HeartHandshake,
  CalendarPlus,
  Video,
  BookOpen,
  IdCard,
  Award,
  UserCheck,
  ShieldCheck,
  Repeat,
  Sliders,
  BarChart3,
  Check,
  Play,
  Smartphone,
  Sparkles,
  Calendar,
  QrCode,
  Layers,
  Compass,
} from 'lucide-react';

interface PlatformUpdatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole?: 'student' | 'teacher' | 'admin';
  userName?: string;
  onNavigateTab?: (tab: TabType) => void;
}

interface TourStepBullet {
  icon: React.ReactNode;
  text: string;
}

interface TourSlide {
  id: string;
  kicker: string;
  title: string;
  lead: string;
  steps: TourStepBullet[];
  targetTab?: TabType;
  targetLabel?: string;
  roles: Array<'student' | 'teacher' | 'admin'>;
}

/* -------------------------------------------------------------------------- */
/* Escenas Interactivas / Visuales por Diapositiva                             */
/* -------------------------------------------------------------------------- */

const WelcomeStageVisual: React.FC<{
  userName?: string;
  onJumpToSlideId: (id: string) => void;
}> = ({ userName, onJumpToSlideId }) => {
  const firstName = (userName || '').trim().split(' ')[0];
  const shortcuts = [
    {
      slideId: 'theme-accessibility',
      icon: <Sunset className="w-5 h-5 text-amber-300" />,
      title: 'Modo Atardecer',
      caption: '3 temas + 5 letras',
    },
    {
      slideId: 'community-prayer',
      icon: <MessagesSquare className="w-5 h-5 text-emerald-300" />,
      title: 'Chat y Encuestas',
      caption: 'Salas + Oración',
    },
    {
      slideId: 'calendar-rotation',
      icon: <CalendarPlus className="w-5 h-5 text-cyan-300" />,
      title: 'Agenda en Celular',
      caption: 'Calendario + Rotación',
    },
    {
      slideId: 'profile-id-finance',
      icon: <IdCard className="w-5 h-5 text-[#fad02c]" />,
      title: 'Carnet y Perfil',
      caption: 'QR PNG/PDF + Datos',
    },
  ];

  return (
    <div className="w-full h-full flex flex-col justify-between gap-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-16 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center p-2 shadow-lg">
            <SblCrestBadge sizeClass="w-10 h-12" alt="Escudo Seminario Bíblico Logos" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#fad02c]">
              Seminario Bíblico Logos
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
              {firstName ? `¡Hola, ${firstName}!` : 'Tu campus renovado'}
            </p>
          </div>
        </div>
        <div className="text-right font-mono tabular-nums">
          <span className="text-[10px] uppercase tracking-widest text-sky-200/75 block">Versión</span>
          <span className="text-2xl sm:text-3xl font-extrabold text-[#fad02c]">{PORTAL_VERSION}</span>
        </div>
      </div>

      {/* Grilla táctil de exploración directa */}
      <div className="grid grid-cols-2 gap-3">
        {shortcuts.map((item) => (
          <button
            key={item.slideId}
            type="button"
            onClick={() => onJumpToSlideId(item.slideId)}
            className="group text-left p-4 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 hover:border-[#fad02c]/45 transition-all cursor-pointer sbl-focus-ring"
          >
            <div className="flex items-center justify-between mb-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
                {item.icon}
              </div>
              <ArrowRight className="w-4 h-4 text-white/40 group-hover:text-[#fad02c] group-hover:translate-x-0.5 transition-all" />
            </div>
            <p className="text-sm font-extrabold text-white leading-tight">{item.title}</p>
            <p className="text-[11px] text-sky-100/70 font-medium mt-0.5">{item.caption}</p>
          </button>
        ))}
      </div>

      <p className="text-[11px] text-sky-100/70 font-medium text-center">
        Toca cualquier tarjeta para saltar directo o avanza con «Siguiente»
      </p>
    </div>
  );
};

const ThemeAccessibilityVisual: React.FC = () => {
  const [previewMode, setPreviewMode] = useState<'light' | 'sunset' | 'dark'>('sunset');
  const [fontScaleIdx, setFontScaleIdx] = useState<number>(1);
  const scales = [
    { label: 'Chica', textClass: 'text-xs' },
    { label: 'Normal', textClass: 'text-sm' },
    { label: 'Grande', textClass: 'text-base' },
  ];

  const cardThemeClass =
    previewMode === 'light'
      ? 'bg-[#f8fafc] text-slate-900 border-slate-200'
      : previewMode === 'sunset'
        ? 'bg-gradient-to-br from-[#2b1428] via-[#4a1c2e] to-[#7c2d23] text-amber-50 border-amber-300/35'
        : 'bg-[#07182b] text-slate-100 border-cyan-400/25';

  return (
    <div className="w-full h-full flex flex-col justify-between gap-4">
      {/* Selector interactivo dentro de la vista */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-sky-100/80">
          Prueba el ambiente aquí:
        </span>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-black/30 border border-white/10">
          <button
            type="button"
            onClick={() => setPreviewMode('light')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
              previewMode === 'light' ? 'bg-white text-slate-900 shadow-xs' : 'text-white/75 hover:text-white'
            }`}
          >
            <Sun className="w-3.5 h-3.5" /> Claro
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode('sunset')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
              previewMode === 'sunset'
                ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-xs'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Sunset className="w-3.5 h-3.5" /> Atardecer
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode('dark')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
              previewMode === 'dark' ? 'bg-[#fad02c] text-[#041423] shadow-xs' : 'text-white/75 hover:text-white'
            }`}
          >
            <Moon className="w-3.5 h-3.5" /> Oscuro
          </button>
        </div>
      </div>

      {/* Mini tarjeta viva que reacciona al selector */}
      <div className={`rounded-2xl p-5 border transition-all duration-300 shadow-xl space-y-3 ${cardThemeClass}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#fad02c] text-[#041423] flex items-center justify-center font-black text-xs">
              SBL
            </div>
            <div>
              <p className="text-xs font-extrabold leading-none">Vista de Lectura</p>
              <p className="text-[10px] opacity-75 mt-1">
                {previewMode === 'sunset'
                  ? 'Luz cálida para estudiar de tarde'
                  : previewMode === 'light'
                    ? 'Claridad alta para lectura diurna'
                    : 'Contraste descansado nocturno'}
              </p>
            </div>
          </div>
          <Smartphone className="w-4 h-4 opacity-70" />
        </div>

        <p className={`font-serif leading-relaxed transition-all ${scales[fontScaleIdx].textClass}`}>
          “Lámpara es a mis pies tu palabra, y lumbrera a mi camino.”
        </p>
      </div>

      {/* Control de tamaño interactivo */}
      <div className="flex items-center justify-between gap-3 bg-white/[0.07] border border-white/12 rounded-xl px-3.5 py-2.5">
        <span className="text-[11px] font-bold text-sky-100/85">Tamaño de texto (5 niveles)</span>
        <div className="flex items-center gap-1">
          {scales.map((s, idx) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setFontScaleIdx(idx)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                fontScaleIdx === idx
                  ? 'bg-[#fad02c] text-[#041423]'
                  : 'text-white/75 hover:bg-white/10'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

const CommunityPrayerVisual: React.FC = () => {
  const [votedIdx, setVotedIdx] = useState<number>(0);
  const [prayed, setPrayed] = useState<boolean>(false);

  const options = [
    { label: 'Lunes 20:00 hrs', base: 14 },
    { label: 'Sábado 10:30 hrs', base: 6 },
  ];
  const total = options[0].base + options[1].base + 1;

  return (
    <div className="w-full h-full flex flex-col justify-center gap-3.5">
      {/* Mini encuesta interactiva de chat */}
      <div className="rounded-2xl bg-white/[0.09] border border-white/15 p-4 space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
          <span className="flex items-center gap-1.5">
            <MessagesSquare className="w-3.5 h-3.5" /> Mini Encuesta · Chat de Curso
          </span>
          <span className="font-mono tabular-nums text-white/70">{total} votos</span>
        </div>
        <p className="text-sm font-extrabold text-white">¿Horario de repaso antes del módulo?</p>
        <div className="space-y-2">
          {options.map((opt, idx) => {
            const count = opt.base + (votedIdx === idx ? 1 : 0);
            const pct = Math.round((count / total) * 100);
            const active = votedIdx === idx;
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => setVotedIdx(idx)}
                className={`w-full relative overflow-hidden rounded-xl border px-3 py-2 text-left cursor-pointer transition-all ${
                  active ? 'border-[#fad02c]/70 bg-[#fad02c]/10' : 'border-white/12 bg-white/[0.04] hover:bg-white/[0.08]'
                }`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-emerald-400/20 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
                <div className="relative flex items-center justify-between text-xs font-bold text-white">
                  <span className="flex items-center gap-1.5">
                    {active && <Check className="w-3.5 h-3.5 text-[#fad02c]" />}
                    {opt.label}
                  </span>
                  <span className="font-mono tabular-nums text-[#fad02c]">{pct}%</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mini tarjeta de Muro de Oración */}
      <div className="rounded-2xl bg-white/[0.09] border border-rose-300/25 p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
            Muro Vivo de Oración
          </p>
          <p className="text-xs sm:text-sm font-bold text-white truncate mt-0.5">
            Fortaleza para exámenes y familias del curso
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPrayed((p) => !p)}
          className={`shrink-0 px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all ${
            prayed
              ? 'bg-rose-500 text-white shadow-sm'
              : 'bg-white/10 hover:bg-rose-500/25 text-rose-100 border border-rose-300/30'
          }`}
        >
          <HeartHandshake className="w-3.5 h-3.5" />
          <span className="font-mono tabular-nums">{prayed ? 'Orando · 13' : 'Orar · 12'}</span>
        </button>
      </div>
    </div>
  );
};

const CalendarRotationVisual: React.FC = () => {
  const [added, setAdded] = useState(false);

  return (
    <div className="w-full h-full flex flex-col justify-center gap-3.5">
      {/* Evento próximo exportable */}
      <div className="rounded-2xl bg-white/[0.09] border border-cyan-300/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-[#fad02c] text-[#041423] flex flex-col items-center justify-center font-black leading-none shrink-0 font-mono tabular-nums">
            <span className="text-[9px] uppercase">LUN</span>
            <span className="text-base mt-0.5">20h</span>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              Próxima Clase
            </p>
            <p className="text-sm font-extrabold text-white truncate">Clase en Vivo · Módulo Actual</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAdded(true)}
          className={`shrink-0 px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all ${
            added
              ? 'bg-emerald-500 text-white'
              : 'bg-cyan-400/20 hover:bg-cyan-400/30 text-cyan-100 border border-cyan-300/35'
          }`}
        >
          {added ? <Check className="w-3.5 h-3.5" /> : <CalendarPlus className="w-3.5 h-3.5" />}
          <span>{added ? '¡Listo (.ics)!' : 'Al celular'}</span>
        </button>
      </div>

      {/* Cronograma visual de rotación 1° a 6° */}
      <div className="rounded-2xl bg-white/[0.07] border border-white/12 p-4 space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-bold text-[#fad02c]">
          <span className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" /> Rotación Anual de Módulos
          </span>
          <span className="text-white/70 font-mono tabular-nums">1° a 6° Año</span>
        </div>
        <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
          {['1° Año', '2° Año', '3° Año', '4° Año', '5° Año', '6° Año'].map((yr, i) => (
            <div
              key={yr}
              className={`rounded-xl px-2.5 py-2 border text-center ${
                i === 0 ? 'bg-[#fad02c]/18 border-[#fad02c]/50 text-[#fad02c]' : 'bg-white/[0.04] border-white/10 text-white/85'
              }`}
            >
              <p className="text-[11px] font-extrabold">{yr}</p>
              <p className="text-[10px] opacity-75">4 módulos</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const ClassesBibleVisual: React.FC = () => {
  const [highlightTone, setHighlightTone] = useState<'gold' | 'sky' | 'emerald'>('gold');
  const toneClasses = {
    gold: 'bg-amber-400/25 border-amber-300/50 text-amber-50',
    sky: 'bg-cyan-400/20 border-cyan-300/50 text-cyan-50',
    emerald: 'bg-emerald-400/20 border-emerald-300/50 text-emerald-50',
  };

  return (
    <div className="w-full h-full flex flex-col justify-center gap-3.5">
      {/* Mini card Continuar donde quedaste */}
      <div className="rounded-2xl bg-white/[0.09] border border-white/15 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#fad02c] text-[#041423] flex items-center justify-center shrink-0">
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#fad02c]">
                Continuar donde quedaste
              </p>
              <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                Sesión 03 · Clases Grabadas
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-extrabold text-emerald-300 tabular-nums">75%</span>
        </div>
        <div className="h-2 rounded-full bg-white/12 overflow-hidden">
          <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-[#fad02c] to-emerald-400" />
        </div>
      </div>

      {/* Mini Biblia resaltable */}
      <div className="rounded-2xl bg-white/[0.08] border border-white/15 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-sky-200 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#fad02c]" /> Biblia Online · Cuaderno Exegético
          </span>
          <div className="flex items-center gap-1.5">
            {(['gold', 'sky', 'emerald'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-label={`Resaltar en tono ${t}`}
                onClick={() => setHighlightTone(t)}
                className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                  t === 'gold' ? 'bg-amber-400' : t === 'sky' ? 'bg-cyan-400' : 'bg-emerald-400'
                } ${highlightTone === t ? 'ring-2 ring-white scale-110' : 'opacity-65 hover:opacity-100'}`}
              />
            ))}
          </div>
        </div>
        <p className={`font-serif text-xs sm:text-sm px-3 py-2 rounded-xl border transition-all ${toneClasses[highlightTone]}`}>
          “Procura con diligencia presentarte a Dios aprobado...” — 2 Timoteo 2:15
        </p>
      </div>
    </div>
  );
};

const ProfileIdFinanceVisual: React.FC = () => (
  <div className="w-full h-full flex flex-col justify-center gap-3.5">
    {/* Mini Carnet Estudiantil Digital */}
    <div className="rounded-2xl bg-gradient-to-br from-[#0a3352] to-[#041427] border border-[#fad02c]/45 p-4 shadow-xl flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-11 h-12 rounded-xl bg-white/10 p-1.5 flex items-center justify-center shrink-0">
          <SblCrestBadge sizeClass="w-8 h-9" alt="Escudo SBL" />
        </div>
        <div className="min-w-0">
          <p className="text-[9px] font-black uppercase tracking-widest text-[#fad02c]">
            Carnet Estudiantil SBL
          </p>
          <p className="text-sm font-extrabold text-white truncate">Credencial Digital Oficial</p>
          <p className="text-[11px] text-emerald-300 font-bold mt-0.5 flex items-center gap-1">
            <Check className="w-3 h-3" /> Descarga en PNG y PDF
          </p>
        </div>
      </div>
      <div className="w-12 h-12 rounded-xl bg-white text-[#041423] flex items-center justify-center shrink-0 shadow-sm">
        <QrCode className="w-8 h-8" />
      </div>
    </div>

    {/* Mini Perfil + Convenios */}
    <div className="grid grid-cols-2 gap-3">
      <div className="rounded-xl bg-white/[0.08] border border-white/12 p-3.5 space-y-1">
        <UserCheck className="w-4 h-4 text-cyan-300" />
        <p className="text-xs font-extrabold text-white">Mi Perfil Editable</p>
        <p className="text-[10px] text-sky-100/75">Teléfono, iglesia y contacto</p>
      </div>
      <div className="rounded-xl bg-white/[0.08] border border-white/12 p-3.5 space-y-1">
        <Award className="w-4 h-4 text-[#fad02c]" />
        <p className="text-xs font-extrabold text-white">Certificados & Becas</p>
        <p className="text-[10px] text-sky-100/75">Validación QR y convenios</p>
      </div>
    </div>
  </div>
);

const TeacherAdminVisual: React.FC = () => (
  <div className="w-full h-full flex flex-col justify-center gap-3">
    <div className="grid grid-cols-2 gap-3">
      <div className="rounded-2xl bg-white/[0.09] border border-white/15 p-4 space-y-1.5">
        <BarChart3 className="w-5 h-5 text-[#fad02c]" />
        <p className="text-xs sm:text-sm font-extrabold text-white">Radar Pastoral</p>
        <p className="text-[11px] text-sky-100/75">Alertas tempranas y bitácora</p>
      </div>
      <div className="rounded-2xl bg-white/[0.09] border border-white/15 p-4 space-y-1.5">
        <ShieldCheck className="w-5 h-5 text-emerald-300" />
        <p className="text-xs sm:text-sm font-extrabold text-white">Admisión Online</p>
        <p className="text-[11px] text-sky-100/75">Pendiente de corrección y QR</p>
      </div>
      <div className="rounded-2xl bg-white/[0.09] border border-white/15 p-4 space-y-1.5">
        <Award className="w-5 h-5 text-cyan-300" />
        <p className="text-xs sm:text-sm font-extrabold text-white">Becas y Convenios</p>
        <p className="text-[11px] text-sky-100/75">Descuentos familiares activos</p>
      </div>
      <div className="rounded-2xl bg-white/[0.09] border border-white/15 p-4 space-y-1.5">
        <BookOpen className="w-5 h-5 text-amber-300" />
        <p className="text-xs sm:text-sm font-extrabold text-white">Convalidaciones</p>
        <p className="text-[11px] text-sky-100/75">Homologación de ramos</p>
      </div>
    </div>
  </div>
);

const AdminSandboxVisual: React.FC = () => {
  const [previewYear, setPreviewYear] = useState<number>(3);

  return (
    <div className="w-full h-full flex flex-col justify-center gap-3.5">
      <div className="rounded-2xl bg-white/[0.09] border border-[#fad02c]/35 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[#fad02c] flex items-center gap-1.5">
            <Repeat className="w-4 h-4" /> Cambio Rápido a Alumno Ficticio
          </span>
          <span className="text-[10px] font-bold text-emerald-300">Sin cerrar sesión</span>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-black/30">
          {[1, 2, 3, 4, 5, 6].map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => setPreviewYear(yr)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-mono font-bold tabular-nums cursor-pointer transition-all ${
                previewYear === yr ? 'bg-[#fad02c] text-[#041423]' : 'text-white/75 hover:bg-white/10'
              }`}
            >
              {yr}°
            </button>
          ))}
        </div>

        <p className="text-xs text-sky-100/85">
          Probando portal exactamente como estudiante de <strong className="text-white">{previewYear}° Año</strong>.
        </p>
      </div>

      <div className="rounded-2xl bg-white/[0.08] border border-white/12 p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Sliders className="w-5 h-5 text-cyan-300 shrink-0" />
          <div>
            <p className="text-xs font-extrabold text-white">Parámetros y Playlists en Vivo</p>
            <p className="text-[11px] text-sky-100/75">Aranceles, horarios y videos al instante</p>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Catálogo Conciso de Diapositivas                                           */
/* -------------------------------------------------------------------------- */

const ALL_TOUR_SLIDES: TourSlide[] = [
  {
    id: 'welcome-v2',
    kicker: `Bienvenido al Portal ${PORTAL_VERSION}`,
    title: `Bienvenido a la versión ${PORTAL_VERSION}`,
    lead: 'Conoce las nuevas herramientas, mejoras y añadidos que tiene la web para ti.',
    steps: [
      { icon: <Sparkles className="w-4 h-4" />, text: 'Diseño más claro, rápido e instalable en tu celular' },
      { icon: <Compass className="w-4 h-4" />, text: 'Recorre las funciones clave en menos de un minuto' },
      { icon: <ArrowRight className="w-4 h-4" />, text: 'Puedes volver a abrir este tour desde el pie de página' },
    ],
    roles: ['student', 'teacher', 'admin'],
  },
  {
    id: 'theme-accessibility',
    kicker: 'Diseño y Comodidad',
    title: 'Nuevo Modo Atardecer y Lectura a tu Medida',
    lead: 'Estudia de día, al caer la tarde o de noche con el tamaño de letra que prefieras.',
    steps: [
      { icon: <Sunset className="w-4 h-4" />, text: 'Elige entre Claro, Atardecer u Oscuro en Configuración' },
      { icon: <Sliders className="w-4 h-4" />, text: 'Ajusta el texto en 5 tamaños, desde Mínima hasta Máxima' },
      { icon: <Smartphone className="w-4 h-4" />, text: 'Instala el portal como app directa en tu teléfono o PC' },
    ],
    roles: ['student', 'teacher', 'admin'],
  },
  {
    id: 'community-prayer',
    kicker: 'Vida Comunitaria',
    title: 'Chat con Encuestas Rápidas y Muro de Oración',
    lead: 'Coordina con tu curso en el Chat grupal e intercede en un espacio aparte.',
    steps: [
      { icon: <MessagesSquare className="w-4 h-4" />, text: 'Toca «Chat» abajo para ver salas por año y mini encuestas' },
      { icon: <HeartHandshake className="w-4 h-4" />, text: 'Usa el Muro de Oración para compartir peticiones o testimonios' },
    ],
    targetTab: TabType.COMMUNITY,
    targetLabel: 'Abrir Chat de Comunidad',
    roles: ['student', 'teacher', 'admin'],
  },
  {
    id: 'calendar-rotation',
    kicker: 'Planificación Académica',
    title: 'Lleva las Clases al Calendario de tu Celular',
    lead: 'Guarda fechas clave en tu teléfono y revisa la rotación anual de ramos.',
    steps: [
      { icon: <CalendarPlus className="w-4 h-4" />, text: 'En Calendario, presiona «Agregar al celular (.ics)» o Google' },
      { icon: <Calendar className="w-4 h-4" />, text: 'Consulta el Cronograma de Rotación Anual (1° a 6° Año)' },
    ],
    targetTab: TabType.CALENDAR,
    targetLabel: 'Ir al Calendario',
    roles: ['student', 'teacher', 'admin'],
  },
  {
    id: 'classes-bible',
    kicker: 'Estudio y Repaso',
    title: 'Clases Grabadas con Avance y Biblia Online',
    lead: 'Marca tus sesiones vistas y subraya versículos ligados a tu módulo.',
    steps: [
      { icon: <Video className="w-4 h-4" />, text: 'En Clases, marca videos vistos y retoma desde tu Inicio' },
      { icon: <BookOpen className="w-4 h-4" />, text: 'Toca cualquier versículo en Biblia para resaltar o anotar' },
    ],
    targetTab: TabType.RECORDED_CLASSES,
    targetLabel: 'Ver Clases Grabadas',
    roles: ['student', 'teacher', 'admin'],
  },
  {
    id: 'profile-id-finance',
    kicker: 'Credencial y Datos',
    title: 'Carnet Digital QR, Perfil Editable y Certificados',
    lead: 'Descarga tu credencial oficial y mantén tus datos de contacto al día.',
    steps: [
      { icon: <IdCard className="w-4 h-4" />, text: 'Descarga tu Carnet con QR desde tu Hoja de Vida (PNG o PDF)' },
      { icon: <UserCheck className="w-4 h-4" />, text: 'Actualiza tu teléfono, ciudad e iglesia en «Mi Perfil»' },
    ],
    targetTab: TabType.MY_GRADES,
    targetLabel: 'Ver Perfil y Carnet',
    roles: ['student'],
  },
  {
    id: 'staff-management',
    kicker: 'Herramientas Docentes',
    title: 'Radar Pastoral, Admisión y Convenios',
    lead: 'Acompaña a tus alumnos y gestiona postulantes, becas y convalidaciones.',
    steps: [
      { icon: <BarChart3 className="w-4 h-4" />, text: 'Registra notas masivas y seguimiento pastoral en Gestión' },
      { icon: <ShieldCheck className="w-4 h-4" />, text: 'Pide correcciones a postulantes, gestiona becas y convalida ramos' },
    ],
    targetTab: TabType.TEACHER_PANEL,
    targetLabel: 'Ir a Gestión Docente',
    roles: ['teacher', 'admin'],
  },
  {
    id: 'admin-sandbox',
    kicker: 'Control Administrador',
    title: 'Modo Alumno Ficticio y Parámetros en Vivo',
    lead: 'Prueba todo el portal como cualquier estudiante sin cerrar tu sesión.',
    steps: [
      { icon: <Repeat className="w-4 h-4" />, text: 'Usa «Vista Alumno» arriba para cambiar de 1° a 6° Año en un clic' },
      { icon: <Sliders className="w-4 h-4" />, text: 'Actualiza aranceles, playlists YouTube y rotación al instante' },
    ],
    targetTab: TabType.ADMINISTRATION,
    targetLabel: 'Ir a Administración',
    roles: ['admin'],
  },
];

const PlatformUpdatesModal: React.FC<PlatformUpdatesModalProps> = ({
  isOpen,
  onClose,
  userRole = 'student',
  userName,
  onNavigateTab,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const slides = useMemo(
    () => ALL_TOUR_SLIDES.filter((s) => s.roles.includes(userRole)),
    [userRole]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(0);
      setDirection(1);
    }
  }, [isOpen, userRole]);

  const safeIndex = Math.min(currentIndex, Math.max(0, slides.length - 1));
  const activeSlide = slides[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === slides.length - 1;

  const goNext = useCallback(() => {
    if (isLast) {
      onClose();
      return;
    }
    setDirection(1);
    setCurrentIndex((prev) => Math.min(slides.length - 1, prev + 1));
  }, [isLast, onClose, slides.length]);

  const goPrev = useCallback(() => {
    if (isFirst) return;
    setDirection(-1);
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  }, [isFirst]);

  const goToIndex = useCallback(
    (idx: number) => {
      if (idx === safeIndex || idx < 0 || idx >= slides.length) return;
      setDirection(idx > safeIndex ? 1 : -1);
      setCurrentIndex(idx);
    },
    [safeIndex, slides.length]
  );

  const handleJumpToSlideId = useCallback(
    (slideId: string) => {
      const targetIdx = slides.findIndex((s) => s.id === slideId);
      if (targetIdx >= 0) {
        goToIndex(targetIdx);
      }
    },
    [slides, goToIndex]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, goNext, goPrev]);

  if (!isOpen || !activeSlide || typeof document === 'undefined') return null;

  const renderVisualStage = (slideId: string) => {
    switch (slideId) {
      case 'welcome-v2':
        return <WelcomeStageVisual userName={userName} onJumpToSlideId={handleJumpToSlideId} />;
      case 'theme-accessibility':
        return <ThemeAccessibilityVisual />;
      case 'community-prayer':
        return <CommunityPrayerVisual />;
      case 'calendar-rotation':
        return <CalendarRotationVisual />;
      case 'classes-bible':
        return <ClassesBibleVisual />;
      case 'profile-id-finance':
        return <ProfileIdFinanceVisual />;
      case 'staff-management':
        return <TeacherAdminVisual />;
      case 'admin-sandbox':
        return <AdminSandboxVisual />;
      default:
        return <WelcomeStageVisual userName={userName} onJumpToSlideId={handleJumpToSlideId} />;
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/85 dark:bg-[#020813]/92 backdrop-blur-xl flex items-center justify-center p-2 sm:p-5 lg:p-8 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-v2-tour-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sbl-glass-strong rounded-3xl w-full max-w-5xl max-h-[94dvh] flex flex-col overflow-hidden shadow-2xl border border-slate-300/60 dark:border-sky-200/20">
        {/* Cabecera fija del recorrido */}
        <header className="px-4 sm:px-7 py-3.5 sm:py-4 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-4 shrink-0 sbl-glass-subtle">
          <div className="flex items-center gap-2.5 min-w-0">
            <SblCrestBadge sizeClass="w-7 h-8 shrink-0" alt="Escudo SBL" />
            <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
              Portal SBL · Versión {PORTAL_VERSION}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
              {safeIndex + 1} / {slides.length}
            </span>

            {!isLast && (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap sbl-focus-ring"
              >
                Saltar
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar recorrido"
              className="w-9 h-9 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 transition-colors cursor-pointer sbl-focus-ring"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Cuerpo principal dividido: Escenario Visual + Guía Concisa */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-7 lg:p-8 flex items-center">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={activeSlide.id}
              custom={direction}
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, x: direction > 0 ? 32 : -32 }
              }
              animate={{ opacity: 1, x: 0 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, x: direction > 0 ? -32 : 32 }
              }
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch"
            >
              {/* Izquierda: Escenario Visual Interactivo */}
              <div className="lg:col-span-7 sbl-band-dark rounded-2xl p-5 sm:p-7 text-white border border-white/12 shadow-xl flex flex-col justify-between min-h-[270px] sm:min-h-[340px]">
                {renderVisualStage(activeSlide.id)}
              </div>

              {/* Derecha: Explicación Pedagógica Breve */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-5 py-1">
                <div className="space-y-4">
                  <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-sky-700 dark:text-[#fad02c]">
                    {activeSlide.kicker}
                  </p>

                  <h2
                    id="portal-v2-tour-title"
                    className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight"
                    style={{ textWrap: 'balance' }}
                  >
                    {activeSlide.title}
                  </h2>

                  <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                    {activeSlide.lead}
                  </p>

                  <ul className="space-y-3 pt-2">
                    {activeSlide.steps.map((step, i) => (
                      <li key={i} className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-xl bg-sky-500/12 dark:bg-[#fad02c]/15 text-[#0a3352] dark:text-[#fad02c] flex items-center justify-center shrink-0 mt-0.5">
                          {step.icon}
                        </div>
                        <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug pt-1">
                          {step.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {activeSlide.targetTab && onNavigateTab && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigateTab(activeSlide.targetTab!);
                        onClose();
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl sbl-card-inner hover:border-cyan-500/45 text-xs font-extrabold text-[#0a3352] dark:text-[#fad02c] transition-all cursor-pointer sbl-focus-ring whitespace-nowrap"
                    >
                      <span>{activeSlide.targetLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Pie de navegación: Atrás / Indicadores / Siguiente o Finalizar */}
        <footer className="px-4 sm:px-7 py-3.5 sm:py-4 border-t border-slate-200/70 dark:border-white/10 sbl-glass-subtle flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={goPrev}
            disabled={isFirst}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 sbl-focus-ring ${
              isFirst
                ? 'opacity-35 cursor-not-allowed text-slate-500 dark:text-slate-500'
                : 'sbl-card-inner text-slate-800 dark:text-slate-100 hover:border-cyan-500/40 cursor-pointer'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Atrás</span>
          </button>

          {/* Puntos indicadores interactivos */}
          <div className="flex items-center gap-1.5 sm:gap-2" role="tablist" aria-label="Pasos del recorrido">
            {slides.map((s, idx) => {
              const isCurrent = idx === safeIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={`Paso ${idx + 1}: ${s.title}`}
                  onClick={() => goToIndex(idx)}
                  className={`h-2.5 rounded-full transition-all cursor-pointer sbl-focus-ring ${
                    isCurrent
                      ? 'w-7 bg-[#0a3352] dark:bg-[#fad02c]'
                      : 'w-2.5 bg-slate-300 dark:bg-white/25 hover:bg-slate-400 dark:hover:bg-white/45'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={goNext}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-md transition-all cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
          >
            <span>{isLast ? 'Comenzar' : 'Siguiente'}</span>
            {isLast ? <Check className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
};

export default PlatformUpdatesModal;
