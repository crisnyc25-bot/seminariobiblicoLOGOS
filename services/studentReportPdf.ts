import type { AttendanceRecord, Grade, PaymentRecord, UserProfile } from '../types';

export async function generateStudentReportPdf(
  student: UserProfile,
  studentGrades: Grade[],
  studentAttendance: AttendanceRecord[],
  studentPayments: PaymentRecord[]
) {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF();
  const primaryColor: [number, number, number] = [10, 51, 82]; // #0a3352

  // Encabezado institucional
  doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.rect(0, 0, 210, 40, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text('REPORTE DE PROGRESO ACADÉMICO', 105, 20, { align: 'center' });
  doc.setFontSize(12);
  doc.text('Seminario Bíblico Logos Cloud', 105, 30, { align: 'center' });

  // Información del estudiante
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(14);
  doc.text('Información del Alumno', 14, 55);
  doc.setFontSize(10);
  doc.text(`Nombre: ${student.full_name}`, 14, 65);
  doc.text(`Email: ${student.email || 'Sin correo registrado'}`, 14, 72);
  doc.text(`Fecha de Reporte: ${new Date().toLocaleDateString('es-CL')}`, 14, 79);

  // Tabla de calificaciones
  doc.setFontSize(14);
  doc.text('Calificaciones', 14, 95);
  autoTable(doc, {
    startY: 100,
    head: [['Materia', 'Nota', 'Fecha']],
    body: studentGrades.map((g) => [
      g.subject,
      g.grade.toFixed(1),
      new Date(g.date).toLocaleDateString('es-CL'),
    ]),
    headStyles: { fillColor: primaryColor },
    alternateRowStyles: { fillColor: [245, 245, 245] },
  });

  // Resumen de asistencia
  const finalY = (doc as any).lastAutoTable?.finalY || 150;
  doc.setFontSize(14);
  doc.text('Resumen de Asistencia', 14, finalY + 15);
  doc.setFontSize(10);
  doc.text(`Total de Clases Registradas: ${studentAttendance.length}`, 14, finalY + 25);

  // Estado financiero
  doc.setFontSize(14);
  doc.text('Estado de Pagos (Ciclo Actual)', 14, finalY + 45);
  const pendingPayments = studentPayments.filter((p) => p.status !== 'paid');
  doc.setFontSize(10);
  if (pendingPayments.length === 0) {
    doc.setTextColor(16, 185, 129);
    doc.text('Estado: AL DÍA', 14, finalY + 55);
  } else {
    doc.setTextColor(220, 38, 38);
    doc.text(`Estado: PENDIENTE (${pendingPayments.length} items)`, 14, finalY + 55);
  }

  // Pie de página
  doc.setTextColor(150, 150, 150);
  doc.setFontSize(8);
  doc.text(
    'Este documento es un reporte informativo generado automáticamente por el Portal Logos Cloud.',
    105,
    285,
    { align: 'center' }
  );

  return doc;
}
