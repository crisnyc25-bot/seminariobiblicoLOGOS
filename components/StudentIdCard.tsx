import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import QRCode from 'qrcode';
import { UserProfile } from '../types';
import { useInstitutionalSettings } from '../services/settingsService';
import { getStudentTypeLabel } from '../services/billingService';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import { SBL_CREST_LOGO_PATH } from './InstitutionalBanner';
import { Download, FileImage, FileText, IdCard, ShieldCheck } from 'lucide-react';

interface StudentIdCardProps {
  student: Partial<UserProfile>;
}

function getAcademicStatusLabel(status?: UserProfile['academic_status']) {
  switch (status) {
    case 'graduated':
      return 'Graduado';
    case 'suspended':
      return 'Suspendido';
    case 'withdrawn':
      return 'Retirado';
    default:
      return 'Estudiante Activo';
  }
}

function getInitials(fullName?: string | null): string {
  const cleaned = (fullName || 'Estudiante SBL').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getStudyProgramInfo(yearLevel: number) {
  if (yearLevel >= 5) {
    return {
      programName: 'Bachiller en Biblia y Teología',
      cycleLabel: 'Ciclo 3',
    };
  }
  if (yearLevel >= 3) {
    return {
      programName: 'Estudios Teológicos',
      cycleLabel: 'Ciclo 2',
    };
  }
  return {
    programName: 'Estudios Bíblicos',
    cycleLabel: 'Ciclo 1',
  };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const StudentIdCard: React.FC<StudentIdCardProps> = ({ student }) => {
  const { isEditorial } = useVisualIdentity();
  const settings = useInstitutionalSettings();
  const activeCycle = settings.academic_year || new Date().getFullYear();
  const [exportingType, setExportingType] = useState<'png' | 'pdf' | null>(null);

  const currentYearLevel = student.current_group_level || student.year_level || 1;
  const programInfo = getStudyProgramInfo(currentYearLevel);
  const roundLabel = student.curriculum_round === 2 ? '2ª Vuelta' : '1ª Vuelta';
  const modalityLabel = getStudentTypeLabel(student.student_type);
  const statusLabel = getAcademicStatusLabel(student.academic_status);
  const folioCode = useMemo(() => {
    const rawId = (student.id || 'SBL00000').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
    return `SBL-${activeCycle}-${rawId || 'ALUMNO'}`;
  }, [student.id, activeCycle]);

  const qrValue = useMemo(() => {
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://seminariobiblicologos.cl';
    return `${baseUrl}/?verify=${encodeURIComponent(folioCode)}&student=${encodeURIComponent(student.full_name || 'Estudiante')}`;
  }, [folioCode, student.full_name]);

  const renderCardCanvas = async (): Promise<HTMLCanvasElement> => {
    const W = 1200;
    const H = 740;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas no disponible');

    // Fondo degradado institucional aurora nocturno
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#041427');
    bgGrad.addColorStop(0.55, '#0a3352');
    bgGrad.addColorStop(1, '#061c33');
    drawRoundedRect(ctx, 0, 0, W, H, 42);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // Brillo sutil superior izquierdo (cian) y derecho (dorado)
    const cyanGlow = ctx.createRadialGradient(180, 120, 20, 180, 120, 460);
    cyanGlow.addColorStop(0, 'rgba(8, 145, 178, 0.28)');
    cyanGlow.addColorStop(1, 'rgba(8, 145, 178, 0)');
    ctx.fillStyle = cyanGlow;
    ctx.fillRect(0, 0, W, H);

    const goldGlow = ctx.createRadialGradient(W - 140, H - 100, 10, W - 140, H - 100, 420);
    goldGlow.addColorStop(0, 'rgba(250, 208, 44, 0.20)');
    goldGlow.addColorStop(1, 'rgba(250, 208, 44, 0)');
    ctx.fillStyle = goldGlow;
    ctx.fillRect(0, 0, W, H);

    // Marco interior dorado fino
    ctx.strokeStyle = 'rgba(250, 208, 44, 0.45)';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, 22, 22, W - 44, H - 44, 30);
    ctx.stroke();

    // Escudo del seminario en cabecera
    const crestImg = await loadImage(SBL_CREST_LOGO_PATH);
    if (crestImg) {
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.drawImage(crestImg, W - 470, 90, 390, 470);
      ctx.restore();

      ctx.drawImage(crestImg, 64, 58, 96, 114);
    }

    // Título institucional
    ctx.fillStyle = '#fad02c';
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('CREDENCIAL ESTUDIANTIL OFICIAL', 184, 86);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 38px system-ui, -apple-system, sans-serif';
    ctx.fillText('Seminario Bíblico Logos', 184, 132);

    ctx.fillStyle = '#bae6fd';
    ctx.font = 'italic 20px Georgia, serif';
    ctx.fillText('“La Palabra a las personas, las personas al mundo”', 184, 166);

    // Chip Ciclo Académico
    ctx.fillStyle = 'rgba(250, 208, 44, 0.16)';
    ctx.strokeStyle = 'rgba(250, 208, 44, 0.55)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, W - 270, 62, 204, 48, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fad02c';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`CICLO ${activeCycle}`, W - 168, 93);
    ctx.textAlign = 'left';

    // Línea divisoria dorada
    const lineGrad = ctx.createLinearGradient(64, 198, W - 64, 198);
    lineGrad.addColorStop(0, 'rgba(250, 208, 44, 0.85)');
    lineGrad.addColorStop(0.6, 'rgba(56, 189, 248, 0.5)');
    lineGrad.addColorStop(1, 'rgba(250, 208, 44, 0.15)');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(64, 198);
    ctx.lineTo(W - 64, 198);
    ctx.stroke();

    // Medallón circular refinado con monograma dorado (en lugar de cuadro amarillo plano)
    const cx = 136;
    const cy = 324;
    const medGrad = ctx.createRadialGradient(cx, cy - 12, 8, cx, cy, 74);
    medGrad.addColorStop(0, '#104a78');
    medGrad.addColorStop(1, '#041427');
    ctx.beginPath();
    ctx.arc(cx, cy, 72, 0, Math.PI * 2);
    ctx.fillStyle = medGrad;
    ctx.fill();

    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(250, 208, 44, 0.85)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = 'rgba(250, 208, 44, 0.35)';
    ctx.stroke();

    ctx.fillStyle = '#fad02c';
    ctx.font = '700 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(getInitials(student.full_name), cx, cy + 12);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillText('ALUMNO SBL', cx, cy + 40);
    ctx.textAlign = 'left';

    // Nombre y programa en curso
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('NOMBRE DEL ESTUDIANTE', 246, 252);

    const fullName = (student.full_name || 'Estudiante SBL').trim();
    ctx.fillStyle = '#ffffff';
    ctx.font = fullName.length > 26 ? '800 30px system-ui, sans-serif' : '800 36px system-ui, sans-serif';
    ctx.fillText(fullName.slice(0, 36), 246, 294);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText('ESTUDIO / PROGRAMA EN CURSO', 246, 336);

    ctx.fillStyle = '#fad02c';
    ctx.font = '800 23px system-ui, sans-serif';
    ctx.fillText(`${programInfo.programName} (${programInfo.cycleLabel})`, 246, 366);

    // Ficha de campos en 2 filas
    const drawField = (label: string, val: string, x: number, y: number) => {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText(label.toUpperCase(), x, y);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 21px system-ui, sans-serif';
      ctx.fillText(val, x, y + 28);
    };

    drawField('RUT / Documento', student.rut || 'En actualización', 246, 412);
    drawField('Nivel Actual', `${currentYearLevel}° Año · ${roundLabel}`, 550, 412);

    drawField('Modalidad', modalityLabel, 64, 508);
    drawField('Estado Académico', statusLabel, 340, 508);
    drawField('Año de Ingreso', String(student.admission_year || activeCycle), 615, 508);

    // QR Card a la derecha
    const qrBoxX = W - 294;
    const qrBoxY = 236;
    const qrBoxSize = 228;
    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 24);
    ctx.fill();

    const qrDataUrl = await QRCode.toDataURL(qrValue, {
      width: 400,
      margin: 1,
      color: { dark: '#041427', light: '#ffffff' },
    });
    const qrImg = await loadImage(qrDataUrl);
    if (qrImg) {
      ctx.drawImage(qrImg, qrBoxX + 16, qrBoxY + 16, qrBoxSize - 32, qrBoxSize - 32);
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 14px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(folioCode, qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 28);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('VALIDACIÓN QR OFICIAL', qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 50);
    ctx.textAlign = 'left';

    // Pie de credencial
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    drawRoundedRect(ctx, 64, H - 118, W - 128, 58, 16);
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText('Válido como identificación estudiantil interna · Modalidad 100% Online · Fundado en 2020', 88, H - 83);

    ctx.fillStyle = '#fad02c';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('seminariobiblicop@gmail.com', W - 88, H - 83);
    ctx.textAlign = 'left';

    return canvas;
  };

  const handleDownloadPng = async () => {
    if (exportingType) return;
    setExportingType('png');
    try {
      const canvas = await renderCardCanvas();
      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const a = document.createElement('a');
      const safeName = (student.full_name || 'estudiante').replace(/[^a-zA-Z0-9_-]+/g, '_');
      a.href = dataUrl;
      a.download = `Carnet_SBL_${safeName}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (exportingType) return;
    setExportingType('pdf');
    try {
      const canvas = await renderCardCanvas();
      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [152, 98] });
      doc.addImage(dataUrl, 'PNG', 6, 6, 140, 86, undefined, 'FAST');
      const safeName = (student.full_name || 'estudiante').replace(/[^a-zA-Z0-9_-]+/g, '_');
      doc.save(`Carnet_SBL_${safeName}.pdf`);
    } finally {
      setExportingType(null);
    }
  };

  return (
    <section id="carnet-estudiantil" className="sbl-panel p-5 sm:p-7 rounded-3xl space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isEditorial
                ? 'bg-[#182B3A] text-[#A98B51] border border-[#A98B51]/45'
                : 'bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423]'
            }`}
          >
            <IdCard className="w-5 h-5" />
          </div>
          <div>
            <h3
              className={`text-base sm:text-lg ${
                isEditorial ? 'sbl-editorial-serif font-bold text-[#182B3A]' : 'font-black text-slate-900 dark:text-white'
              }`}
            >
              Carnet Estudiantil Digital
            </h3>
            <p
              className={`text-xs font-medium ${
                isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Credencial oficial SBL con código QR verificable para descargar en imagen o PDF
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={exportingType !== null}
            className={`whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl sbl-card-inner font-black text-xs inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 sbl-focus-ring ${
              isEditorial
                ? 'hover:border-[#A98B51] text-[#182B3A]'
                : 'hover:border-cyan-500/45 text-slate-900 dark:text-white'
            }`}
          >
            <FileImage className={`w-4 h-4 ${isEditorial ? 'text-[#A98B51]' : 'text-sky-700 dark:text-cyan-300'}`} />
            <span>{exportingType === 'png' ? 'Generando PNG...' : 'Descargar Imagen (PNG)'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={exportingType !== null}
            className={`whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl font-black text-xs inline-flex items-center gap-2 shadow-sm hover:opacity-95 transition-all cursor-pointer disabled:opacity-50 sbl-focus-ring ${
              isEditorial
                ? 'bg-[#182B3A] text-[#F5F1E8] hover:bg-[#213A4E]'
                : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>{exportingType === 'pdf' ? 'Generando PDF...' : 'Descargar PDF'}</span>
          </button>
        </div>
      </div>

      {/* Tarjeta Visual del Carnet */}
      <div className="max-w-3xl mx-auto">
        <div
          className={
            isEditorial
              ? 'bg-[#FAF7F0] rounded-2xl p-5 sm:p-7 text-[#182B3A] relative overflow-hidden border-2 border-[#A98B51]/70 shadow-[0_14px_34px_-12px_rgba(24,43,58,0.16)]'
              : 'sbl-hero-card rounded-3xl p-5 sm:p-7 text-white relative overflow-hidden border border-[#fad02c]/35 shadow-2xl'
          }
        >
          {/* Filigrana sutil del escudo */}
          <img
            src={SBL_CREST_LOGO_PATH}
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none absolute -right-10 -bottom-10 w-56 h-auto opacity-[0.06]"
          />

          {/* Cabecera */}
          <div
            className={`relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b ${
              isEditorial ? 'border-[#DCD7CD]' : 'border-white/15'
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={
                  isEditorial
                    ? 'p-1.5 rounded-xl bg-[#182B3A] border border-[#A98B51]/45 shrink-0'
                    : 'shrink-0'
                }
              >
                <img
                  src={SBL_CREST_LOGO_PATH}
                  alt="Escudo Seminario Bíblico Logos"
                  className={isEditorial ? 'w-10 h-11 object-contain' : 'w-12 h-14 object-contain drop-shadow'}
                />
              </div>
              <div className="min-w-0">
                <p
                  className={`text-[10px] font-black uppercase tracking-[0.2em] ${
                    isEditorial ? 'text-[#A98B51]' : 'text-[#fad02c]'
                  }`}
                >
                  Credencial Estudiantil Oficial
                </p>
                <h4
                  className={`text-lg sm:text-xl tracking-tight truncate ${
                    isEditorial ? 'sbl-editorial-serif font-bold text-[#182B3A]' : 'font-black text-white'
                  }`}
                >
                  Seminario Bíblico Logos
                </h4>
                <p
                  className={`font-serif italic text-xs truncate ${
                    isEditorial ? 'text-[#5A5F64]' : 'text-sky-200/90'
                  }`}
                >
                  “La Palabra a las personas, las personas al mundo”
                </p>
              </div>
            </div>

            <div
              className={`self-start sm:self-center px-3.5 py-1.5 rounded-xl text-xs font-black tracking-wider sbl-tabular shrink-0 ${
                isEditorial
                  ? 'bg-[#182B3A] border border-[#A98B51]/45 text-[#F5F1E8]'
                  : 'bg-[#fad02c]/15 border border-[#fad02c]/45 text-[#fad02c]'
              }`}
            >
              CICLO {activeCycle}
            </div>
          </div>

          {/* Cuerpo central */}
          <div className="relative z-10 py-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
            <div className="md:col-span-8 flex flex-col sm:flex-row items-start sm:items-center gap-4 min-w-0">
              <div
                className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-full flex flex-col items-center justify-center shrink-0 ${
                  isEditorial
                    ? 'bg-[#182B3A] border-2 border-[#A98B51] shadow-sm'
                    : 'bg-gradient-to-br from-[#0e426c] via-[#072642] to-[#041427] border-2 border-[#fad02c]/80 shadow-[0_6px_20px_-4px_rgba(250,208,44,0.28)]'
                }`}
              >
                <div className={`absolute inset-1 rounded-full border pointer-events-none ${isEditorial ? 'border-[#A98B51]/40' : 'border-[#fad02c]/30'}`} />
                <span className={`font-serif font-bold text-xl sm:text-2xl tracking-wider leading-none ${isEditorial ? 'text-[#F5F1E8]' : 'text-[#fad02c]'}`}>
                  {getInitials(student.full_name)}
                </span>
                <span className={`text-[8px] font-black uppercase tracking-[0.16em] mt-0.5 ${isEditorial ? 'text-[#A98B51]' : 'text-sky-200/80'}`}>
                  SBL
                </span>
              </div>

              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <p className={`text-[10px] font-bold uppercase tracking-widest ${isEditorial ? 'text-[#5A5F64]' : 'text-sky-200/80'}`}>
                    Nombre Completo
                  </p>
                  <p className={`text-lg sm:text-xl leading-tight break-words ${isEditorial ? 'sbl-editorial-serif font-bold text-[#182B3A]' : 'font-black text-white'}`}>
                    {student.full_name || 'Estudiante SBL'}
                  </p>
                </div>

                <div
                  className={`inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl border ${
                    isEditorial
                      ? 'bg-[#EDE7DA] border-[#DCD7CD]'
                      : 'bg-[#fad02c]/15 border-[#fad02c]/40'
                  }`}
                >
                  <span className={`text-[10px] font-black uppercase tracking-wider ${isEditorial ? 'text-[#5A5F64]' : 'text-sky-200'}`}>
                    Estudio:
                  </span>
                  <span className={`text-xs sm:text-sm font-black ${isEditorial ? 'text-[#182B3A]' : 'text-[#fad02c]'}`}>
                    {programInfo.programName}
                  </span>
                  <span className={`text-[10px] font-bold ${isEditorial ? 'text-[#A98B51]' : 'text-sky-100/90'}`}>
                    ({programInfo.cycleLabel})
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <span className={`text-[10px] uppercase tracking-wider block font-bold ${isEditorial ? 'text-[#5A5F64]' : 'text-sky-200/75'}`}>
                      RUT / Documento
                    </span>
                    <span className={`font-bold sbl-tabular ${isEditorial ? 'text-[#182B3A]' : 'text-white'}`}>
                      {student.rut || 'En actualización'}
                    </span>
                  </div>
                  <div>
                    <span className={`text-[10px] uppercase tracking-wider block font-bold ${isEditorial ? 'text-[#5A5F64]' : 'text-sky-200/75'}`}>
                      Nivel Académico
                    </span>
                    <span className={`font-bold sbl-tabular ${isEditorial ? 'text-[#8F7441]' : 'text-[#fad02c]'}`}>
                      {currentYearLevel}° Año · {roundLabel}
                    </span>
                  </div>
                  <div>
                    <span className={`text-[10px] uppercase tracking-wider block font-bold ${isEditorial ? 'text-[#5A5F64]' : 'text-sky-200/75'}`}>
                      Modalidad
                    </span>
                    <span className={`font-bold ${isEditorial ? 'text-[#182B3A]' : 'text-white'}`}>{modalityLabel}</span>
                  </div>
                  <div>
                    <span className={`text-[10px] uppercase tracking-wider block font-bold ${isEditorial ? 'text-[#5A5F64]' : 'text-sky-200/75'}`}>
                      Estado
                    </span>
                    <span className={`font-bold ${isEditorial ? 'text-[#697565]' : 'text-emerald-300'}`}>{statusLabel}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Código QR */}
            <div className="md:col-span-4 flex flex-col items-center justify-center">
              <div className={`bg-white p-2.5 rounded-2xl ${isEditorial ? 'border border-[#DCD7CD] shadow-sm' : 'shadow-lg'}`}>
                <QRCodeSVG
                  value={qrValue}
                  size={112}
                  level="M"
                  fgColor={isEditorial ? '#182B3A' : '#041427'}
                  bgColor="#ffffff"
                />
              </div>
              <p className={`font-mono text-[10px] font-bold mt-2 tracking-wider sbl-tabular ${isEditorial ? 'text-[#5A5F64]' : 'text-sky-100'}`}>
                {folioCode}
              </p>
            </div>
          </div>

          {/* Footer de credencial */}
          <div
            className={`relative z-10 pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${
              isEditorial ? 'border-[#DCD7CD] text-[#5A5F64]' : 'border-white/15 text-sky-100/85'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <ShieldCheck className={`w-3.5 h-3.5 ${isEditorial ? 'text-[#A98B51]' : 'text-[#fad02c]'}`} />
              <span>Ingreso {student.admission_year || activeCycle} · Portal SBL</span>
            </span>
            <span className={`font-semibold inline-flex items-center gap-1 ${isEditorial ? 'text-[#182B3A]' : 'text-[#fad02c]'}`}>
              <FileText className="w-3.5 h-3.5" />
              <span>Credencial digital institucional</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};

export default StudentIdCard;
