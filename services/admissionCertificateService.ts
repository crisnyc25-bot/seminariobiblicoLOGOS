import QRCode from 'qrcode';
import { AdmissionApplication } from '../types';
import { getInstitutionalSettingsSync, formatClp } from './settingsService';

const CERTIFICATE_TEMPLATE_URL =
  'https://srdfctzgawswykdvlvob.supabase.co/storage/v1/object/public/assets/plantilla.png';

async function fetchImageAsDataUrl(imageUrl: string): Promise<string> {
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function getSafePublicOrigin(): string {
  const envUrl = import.meta.env.VITE_PUBLIC_APP_URL;
  let raw =
    envUrl && typeof envUrl === 'string' && envUrl.trim().length > 0
      ? envUrl.trim()
      : window.location.origin;
  if (!/^https?:\/\//i.test(raw)) {
    raw = `https://${raw}`;
  }
  return raw.replace(/\/+$/, '');
}

export async function downloadAdmissionEnrollmentCertificate(app: AdmissionApplication): Promise<void> {
  if (!app.academic_approved || !app.enrollment_paid) {
    throw new Error('El certificado de matrícula requiere ambas etapas aprobadas (revisión y pago confirmado).');
  }

  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.width;
  const height = doc.internal.pageSize.height;

  // Fondo institucional (plantilla o marco vectorial SBL)
  let usedTemplate = false;
  try {
    const imgData = await fetchImageAsDataUrl(CERTIFICATE_TEMPLATE_URL);
    if (imgData) {
      doc.addImage(imgData, 'PNG', 0, 0, width, height);
      usedTemplate = true;
    }
  } catch {
    usedTemplate = false;
  }

  if (!usedTemplate) {
    doc.setFillColor(250, 252, 255);
    doc.rect(0, 0, width, height, 'F');
    doc.setDrawColor(10, 51, 82);
    doc.setLineWidth(1.2);
    doc.rect(12, 12, width - 24, height - 24);
    doc.setDrawColor(250, 208, 44);
    doc.setLineWidth(0.5);
    doc.rect(15, 15, width - 30, height - 30);

    doc.setTextColor(10, 51, 82);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('SEMINARIO BÍBLICO LOGOS', width / 2, 32, { align: 'center' });
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Formación Bíblica y Teológica Ministerial · República de Chile', width / 2, 38, { align: 'center' });
  }

  const margin = 24;
  const contentWidth = width - margin * 2;
  const titleY = usedTemplate ? 68 : 54;

  // Título
  doc.setTextColor(10, 51, 82);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('CERTIFICADO DE MATRÍCULA', width / 2, titleY, { align: 'center' });

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(14, 116, 144);
  doc.text(
    `FOLIO DE POSTULACIÓN: ${app.tracking_code || app.id.slice(0, 8).toUpperCase()}`,
    width / 2,
    titleY + 7,
    { align: 'center' }
  );

  let y = titleY + 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.text(
    'La Dirección Académica y Secretaría de Finanzas del Seminario Bíblico Logos certifican que el/la postulante ha cumplido satisfactoriamente las etapas de admisión y matrícula para el presente período académico:',
    margin,
    y,
    { maxWidth: contentWidth, align: 'justify', lineHeightFactor: 1.45 }
  );

  y += 22;
  // Tarjeta de datos del postulante
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 56, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(10, 51, 82);
  doc.text((app.full_name || '').toUpperCase(), margin + 6, y + 10);

  const instSettings = getInstitutionalSettingsSync();
  const enrollmentFee = app.enrollment_fee_clp || instSettings.enrollment_fee_clp;
  const monthlyFee = app.monthly_fee_clp || instSettings.monthly_fee_clp;

  const modalityLabel =
    app.student_type === 'auditor'
      ? 'Alumno Oyente (Asistencia Libre · Sin Certificación Oficial)'
      : 'Alumno Regular (Con Evaluaciones, Asistencia y Certificados)';
  const feeLabel =
    app.student_type === 'auditor'
      ? 'Exento de arancel mensual (Modalidad Oyente)'
      : `Matrícula: ${formatClp(enrollmentFee)} CLP · Mensualidad: ${formatClp(monthlyFee)} CLP`;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);

  doc.text(`RUT / Documento: ${app.rut || 'No registrado'}`, margin + 6, y + 19);
  doc.text(`Correo Electrónico: ${app.email}`, margin + 6, y + 26);
  doc.text(`Nivel Asignado: ${app.desired_year_level}° Año`, margin + 6, y + 33);
  doc.text(`Modalidad: ${modalityLabel}`, margin + 6, y + 40);
  doc.text(`Régimen Arancelario Aceptado: ${feeLabel}`, margin + 6, y + 47);
  if (app.church_name) {
    doc.text(`Iglesia / Congregación: ${app.church_name}`, margin + 6, y + 53);
  }

  y += 66;
  // Confirmación de las 2 etapas
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(margin, y, contentWidth, 26, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(6, 95, 70);
  doc.text('ESTADO DE APROBACIÓN EN DOS ETAPAS: MATRÍCULA VIGENTE', margin + 6, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const acadDate = app.academic_approved_at
    ? new Date(app.academic_approved_at).toLocaleDateString('es-CL')
    : 'Confirmada';
  const payDate = app.enrollment_paid_at
    ? new Date(app.enrollment_paid_at).toLocaleDateString('es-CL')
    : 'Confirmada';
  const payRefText = app.enrollment_payment_ref ? ` (Ref: ${app.enrollment_payment_ref})` : '';
  const matriculaLabel = app.student_type === 'auditor' ? 'Registro Oyente' : `${formatClp(enrollmentFee)} CLP`;
  doc.text(`1. Revisión Académica y Administrativa: APROBADA (${acadDate})`, margin + 6, y + 15);
  doc.text(`2. Pago de Matrícula (${matriculaLabel}): CONFIRMADO (${payDate})${payRefText}`, margin + 6, y + 21);

  y += 35;
  // Bloque de Cláusulas aceptadas + Firma Electrónica del Postulante
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(10, 51, 82);
  doc.text('ACEPTACIÓN DE CLÁUSULAS Y FIRMA ELECTRÓNICA DEL POSTULANTE', margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const termsDate = app.terms_accepted_at
    ? new Date(app.terms_accepted_at).toLocaleString('es-CL')
    : new Date(app.created_at).toLocaleString('es-CL');
  doc.text(
    `El postulante declaró aceptar las normas académicas y valores vigentes (${formatClp(enrollmentFee)} matrícula / ${formatClp(monthlyFee)} mensualidad · ${instSettings.billing_months_label}) el ${termsDate}.`,
    margin,
    y + 6,
    { maxWidth: contentWidth }
  );

  // Recuadro firma electrónica postulante (izquierda) y timbre institución (derecha)
  const sigBoxY = y + 16;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, sigBoxY, 72, 28, 2, 2);

  if (app.signature_data && app.signature_data.startsWith('data:image/png;base64,')) {
    try {
      doc.addImage(app.signature_data, 'PNG', margin + 6, sigBoxY + 2, 60, 18);
    } catch {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(10);
      doc.text(app.full_name, margin + 36, sigBoxY + 13, { align: 'center' });
    }
  } else if (app.signature_data && app.signature_data.startsWith('TYPED:')) {
    doc.setFont('times', 'italic');
    doc.setFontSize(13);
    doc.setTextColor(10, 51, 82);
    doc.text(app.signature_data.slice(6), margin + 36, sigBoxY + 14, { align: 'center' });
  } else {
    doc.setFont('times', 'italic');
    doc.setFontSize(11);
    doc.text(app.full_name, margin + 36, sigBoxY + 14, { align: 'center' });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text('FIRMA ELECTRÓNICA POSTULANTE', margin + 36, sigBoxY + 25, { align: 'center' });

  // Sello Institucional derecha
  const rightX = width - margin - 72;
  doc.roundedRect(rightX, sigBoxY, 72, 28, 2, 2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(10, 51, 82);
  doc.text('SEMINARIO BÍBLICO LOGOS', rightX + 36, sigBoxY + 11, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Dirección Académica y Secretaría', rightX + 36, sigBoxY + 17, { align: 'center' });
  doc.text('Matrícula Oficial Validada', rightX + 36, sigBoxY + 24, { align: 'center' });

  // QR y pie de página
  const origin = getSafePublicOrigin();
  const qrPayload = `${origin}/?admision=${encodeURIComponent(app.tracking_code || app.id)}`;
  try {
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0a3352', light: '#ffffff' }
    });
    doc.addImage(qrDataUrl, 'PNG', margin, height - 40, 24, 24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(10, 51, 82);
    doc.text('VALIDACIÓN DIGITAL DE MATRÍCULA', margin + 28, height - 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`Código: ${app.tracking_code || app.id.slice(0, 8).toUpperCase()}`, margin + 28, height - 25);
    doc.text(`Emitido: ${new Date().toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })}`, margin + 28, height - 20);
  } catch {
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Código: ${app.tracking_code || app.id} · Emitido: ${new Date().toLocaleDateString('es-CL')}`,
      margin,
      height - 18
    );
  }

  const safeName = (app.full_name || 'Postulante').replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Certificado_Matricula_${safeName}.pdf`);
}
