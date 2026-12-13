import React, { useState, useEffect, useMemo } from 'react';
import { UserProfile, Grade, AttendanceRecord, ModuleProfessorConfig } from '../types';
import { CURRICULUM } from '../constants';
import { supabase } from '../supabase';
import { exportJsonToExcel } from '../services/excelExportService';
import { useInstitutionalSettings } from '../services/settingsService';
import { getStudentTypeLabel } from '../services/billingService';
import {
  FileText,
  Download,
  FileDown,
  Save,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  GraduationCap,
  UserCheck,
  RefreshCw,
  Edit3
} from 'lucide-react';

interface AdminStudentReportsProps {
  allUsers: UserProfile[];
}

const LOCAL_STORAGE_PROFS_KEY = 'sbl_module_professors_v1';

const CERTIFICATE_TEMPLATE_URL =
  'https://srdfctzgawswykdvlvob.supabase.co/storage/v1/object/public/assets/plantilla.png';

async function loadTemplateDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

const AdminStudentReports: React.FC<AdminStudentReportsProps> = ({ allUsers }) => {
  const instSettings = useInstitutionalSettings();
  const hoursPerModule = instSettings.module_hours_default || 12;
  const [grades, setGrades] = useState<Grade[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [professorsMap, setProfessorsMap] = useState<Record<string, string>>({});
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isSavingProfs, setIsSavingProfs] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [studentSearch, setStudentSearch] = useState('');
  const [cohortFilter, setCohortFilter] = useState<string>('all');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [reportScope, setReportScope] = useState<'all' | 'evaluated' | '1' | '2' | '3' | '4' | '5' | '6'>('all');
  const [showProfEditor, setShowProfEditor] = useState(false);

  const students = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return allUsers
      .filter((u) => u.role === 'student')
      .filter((u) => {
        const level = u.current_group_level || u.year_level || 1;
        if (cohortFilter !== 'all' && String(level) !== cohortFilter) return false;
        if (!q) return true;
        return (
          (u.full_name || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.rut || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers, studentSearch, cohortFilter]);

  useEffect(() => {
    if (!selectedStudentId && students.length > 0) {
      setSelectedStudentId(students[0].id);
    } else if (selectedStudentId && students.length > 0 && !students.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(students[0].id);
    }
  }, [students, selectedStudentId]);

  const selectedStudent = useMemo(
    () => allUsers.find((u) => u.id === selectedStudentId) || null,
    [allUsers, selectedStudentId]
  );

  const loadReportData = async () => {
    setIsLoadingData(true);
    try {
      const [gradesRes, attRes, profRes] = await Promise.all([
        supabase.from('grades').select('*'),
        supabase.from('attendance').select('*'),
        supabase.from('module_professors').select('*')
      ]);

      if (!gradesRes.error && gradesRes.data) setGrades(gradesRes.data as Grade[]);
      if (!attRes.error && attRes.data) setAttendance(attRes.data as AttendanceRecord[]);

      const mergedProfs: Record<string, string> = {};
      try {
        const savedLocal = localStorage.getItem(LOCAL_STORAGE_PROFS_KEY);
        if (savedLocal) {
          Object.assign(mergedProfs, JSON.parse(savedLocal));
        }
      } catch {
        // ignore storage errors
      }

      if (!profRes.error && Array.isArray(profRes.data)) {
        (profRes.data as ModuleProfessorConfig[]).forEach((row) => {
          if (row.module_name) {
            mergedProfs[row.module_name] = row.professor_name || '';
          }
        });
      }
      setProfessorsMap(mergedProfs);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Error cargando datos del informe.' });
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    loadReportData();
  }, []);

  const handleProfessorChange = (moduleName: string, professorName: string) => {
    setProfessorsMap((prev) => ({
      ...prev,
      [moduleName]: professorName
    }));
  };

  const handleSaveProfessors = async () => {
    setIsSavingProfs(true);
    setFeedback(null);
    try {
      try {
        localStorage.setItem(LOCAL_STORAGE_PROFS_KEY, JSON.stringify(professorsMap));
      } catch {
        // ignore
      }

      const payload = CURRICULUM.map((m) => ({
        module_name: m.name,
        professor_name: (professorsMap[m.name] || '').trim(),
        hours_count: hoursPerModule,
        updated_at: new Date().toISOString()
      }));

      const { error } = await supabase
        .from('module_professors')
        .upsert(payload, { onConflict: 'module_name' });

      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (msg.includes('module_professors') || msg.includes('does not exist')) {
          setFeedback({
            type: 'info',
            text: 'Profesores guardados localmente. Ejecuta el SQL de actualización en Supabase para sincronizarlos en la nube.'
          });
          return;
        }
        throw error;
      }

      setFeedback({
        type: 'success',
        text: `Nómina de profesores por módulo (${hoursPerModule} hrs c/u) guardada correctamente.`
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo guardar la nómina de profesores.' });
    } finally {
      setIsSavingProfs(false);
    }
  };

  // Filas del informe para el alumno seleccionado
  const reportRows = useMemo(() => {
    if (!selectedStudent) return [];

    const studentGrades = grades.filter((g) => g.user_id === selectedStudent.id);
    const studentAtt = attendance.filter((a) => a.user_id === selectedStudent.id);

    const rows = CURRICULUM.map((mod) => {
      const modKey = mod.name.trim().toLowerCase();
      const matchedGrades = studentGrades.filter(
        (g) => (g.subject || '').trim().toLowerCase() === modKey
      );
      // Tomar la última nota si hubiese más de un registro o promediar
      const latestGrade =
        matchedGrades.length > 0
          ? matchedGrades[matchedGrades.length - 1]
          : null;
      const numericGrade = latestGrade ? Number(latestGrade.grade) : null;

      const attCount = studentAtt.filter(
        (a) => (a.module || '').trim().toLowerCase() === modKey
      ).length;

      let statusLabel: 'Aprobado' | 'Reprobado' | 'Pendiente' = 'Pendiente';
      if (numericGrade !== null) {
        statusLabel = numericGrade >= 4.0 ? 'Aprobado' : 'Reprobado';
      }

      return {
        year: mod.year,
        moduleName: mod.name,
        professorName: (professorsMap[mod.name] || '').trim() || 'Por asignar',
        hours: hoursPerModule,
        attendanceCount: attCount,
        grade: numericGrade,
        date: latestGrade?.date || null,
        status: statusLabel
      };
    });

    if (reportScope === 'evaluated') {
      return rows.filter((r) => r.grade !== null || r.attendanceCount > 0);
    }
    if (reportScope !== 'all') {
      return rows.filter((r) => String(r.year) === reportScope);
    }
    return rows;
  }, [selectedStudent, grades, attendance, professorsMap, reportScope, hoursPerModule]);

  const reportSummary = useMemo(() => {
    const evaluated = reportRows.filter((r) => r.grade !== null);
    const approved = evaluated.filter((r) => (r.grade || 0) >= 4.0);
    const avg =
      evaluated.length > 0
        ? evaluated.reduce((sum, r) => sum + (r.grade || 0), 0) / evaluated.length
        : null;
    const totalScopeHours = reportRows.reduce((sum, r) => sum + r.hours, 0);
    const completedHours = approved.length * hoursPerModule;
    const totalAttendance = reportRows.reduce((sum, r) => sum + r.attendanceCount, 0);

    return {
      evaluatedCount: evaluated.length,
      approvedCount: approved.length,
      average: avg,
      totalScopeHours,
      completedHours,
      totalAttendance
    };
  }, [reportRows, hoursPerModule]);

  const handleDownloadPdf = async () => {
    if (!selectedStudent || isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    setFeedback(null);

    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable')
      ]);

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const width = doc.internal.pageSize.width;
      const height = doc.internal.pageSize.height;
      const margin = 16;

      // Intentar cargar membrete sutil o dibujar encabezado SBL
      const tpl = await loadTemplateDataUrl(CERTIFICATE_TEMPLATE_URL);
      if (tpl) {
        doc.addImage(tpl, 'PNG', 0, 0, width, height);
      } else {
        doc.setFillColor(255, 255, 255);
        doc.rect(0, 0, width, height, 'F');
        doc.setFillColor(10, 51, 82);
        doc.rect(0, 0, width, 24, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.text('SEMINARIO BÍBLICO LOGOS', margin, 12);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(250, 208, 44);
        doc.text('INFORME ACADÉMICO DE NOTAS, MÓDULOS Y HORAS CURSADAS', margin, 18);
      }

      const topStart = tpl ? 62 : 34;

      doc.setTextColor(10, 51, 82);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.text('INFORME ACADÉMICO DE CALIFICACIONES', width / 2, topStart, { align: 'center' });

      // Ficha del Estudiante
      const cardY = topStart + 6;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(margin, cardY, width - margin * 2, 28, 2.5, 2.5, 'FD');

      const grpLevel = selectedStudent.current_group_level || selectedStudent.year_level || 1;
      const modality = `Alumno ${getStudentTypeLabel(selectedStudent.student_type)}`;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(10, 51, 82);
      doc.text((selectedStudent.full_name || '').toUpperCase(), margin + 5, cardY + 8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(`RUT: ${selectedStudent.rut || 'No registrado'}   ·   Email: ${selectedStudent.email}`, margin + 5, cardY + 14);
      doc.text(`Año / Grupo Actual: ${grpLevel}° Año   ·   Modalidad: ${modality}`, margin + 5, cardY + 20);
      doc.text(
        `Promedio General: ${reportSummary.average !== null ? reportSummary.average.toFixed(1) : 'S/N'}   ·   Horas Aprobadas: ${reportSummary.completedHours} hrs (${reportSummary.approvedCount} módulos x 12 hrs)`,
        margin + 5,
        cardY + 25
      );

      // Tabla de módulos
      const tableBody = reportRows.map((r) => [
        `${r.year}°`,
        r.moduleName,
        r.professorName,
        `${r.hours} hrs`,
        String(r.attendanceCount),
        r.grade !== null ? r.grade.toFixed(1) : '—',
        r.status.toUpperCase()
      ]);

      autoTable(doc, {
        startY: cardY + 34,
        head: [['Año', 'Módulo / Asignatura', 'Profesor', 'Horas', 'Asist.', 'Nota', 'Estado']],
        body: tableBody,
        theme: 'grid',
        styles: {
          fontSize: 8,
          cellPadding: 2.2,
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240]
        },
        headStyles: {
          fillColor: [10, 51, 82],
          textColor: 255,
          fontStyle: 'bold',
          halign: 'center'
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 12 },
          1: { cellWidth: 48, fontStyle: 'bold' },
          2: { cellWidth: 42 },
          3: { halign: 'center', cellWidth: 16 },
          4: { halign: 'center', cellWidth: 14 },
          5: { halign: 'center', cellWidth: 16, fontStyle: 'bold' },
          6: { halign: 'center', cellWidth: 26, fontStyle: 'bold' }
        },
        margin: { left: margin, right: margin },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 5) {
            const val = parseFloat(String(data.cell.raw));
            if (!isNaN(val)) {
              data.cell.styles.textColor = val >= 4.0 ? [6, 95, 70] : [185, 28, 28];
            }
          }
          if (data.section === 'body' && data.column.index === 6) {
            const txt = String(data.cell.raw);
            if (txt === 'APROBADO') data.cell.styles.textColor = [6, 95, 70];
            else if (txt === 'REPROBADO') data.cell.styles.textColor = [185, 28, 28];
            else data.cell.styles.textColor = [100, 116, 139];
          }
        }
      });

      const finalY = Math.min((doc as any).lastAutoTable?.finalY + 12 || height - 30, height - 26);

      doc.setDrawColor(148, 163, 184);
      doc.line(width / 2 - 35, finalY + 8, width / 2 + 35, finalY + 8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(10, 51, 82);
      doc.text('DIRECCIÓN ACADÉMICA · SEMINARIO BÍBLICO LOGOS', width / 2, finalY + 13, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Emitido el ${new Date().toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })} · Escala de evaluación 1.0 a 7.0 (aprobación 4.0) · Cada módulo equivale a 12 horas académicas.`,
        width / 2,
        height - 10,
        { align: 'center' }
      );

      const safeName = (selectedStudent.full_name || 'Alumno').replace(/[^a-zA-Z0-9_-]+/g, '_');
      doc.save(`Informe_Academico_${safeName}.pdf`);
      setFeedback({ type: 'success', text: `Informe PDF generado para ${selectedStudent.full_name}.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo generar el informe PDF.' });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (!selectedStudent) return;
    await exportJsonToExcel(
      reportRows.map((r) => ({
        Alumno: selectedStudent.full_name,
        RUT: selectedStudent.rut || '-',
        Año: `${r.year}° Año`,
        Módulo: r.moduleName,
        Profesor: r.professorName,
        Horas_Módulo: r.hours,
        Asistencias: r.attendanceCount,
        Nota: r.grade !== null ? Number(r.grade.toFixed(1)) : 'Pendiente',
        Estado: r.status
      })),
      `Informe_Notas_${selectedStudent.full_name.replace(/\s+/g, '_')}`,
      'Informe Académico'
    );
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Encabezado y Acciones */}
      <div className="sbl-panel rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-sky-700 dark:text-cyan-300">
            Emisión Oficial de Informes
          </p>
          <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-sky-700 dark:text-[#fad02c]" />
            <span>Informes Académicos por Alumno</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            Incluye notas por módulo, profesor asignado y carga horaria oficial (<strong>12 horas por módulo</strong>).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowProfEditor(!showProfEditor)}
            className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-all ${
              showProfEditor
                ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423]'
                : 'sbl-card-inner text-slate-800 dark:text-slate-100'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{showProfEditor ? 'Ocultar Profesores' : 'Asignar Profesores'}</span>
          </button>

          <button
            type="button"
            onClick={loadReportData}
            disabled={isLoadingData}
            className="p-2.5 sbl-card-inner rounded-xl text-slate-700 dark:text-slate-200 cursor-pointer"
            title="Refrescar notas y asistencia"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingData ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-2.5 border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
              : feedback.type === 'info'
                ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30'
                : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Panel de Asignación de Profesores por Módulo (12 horas cada uno) */}
      {showProfEditor && (
        <div className="sbl-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
            <div>
              <h4 className="text-base font-black text-slate-900 dark:text-white">
                Profesores Asignados por Módulo (12 hrs cada módulo)
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Estos nombres aparecerán automáticamente en todos los informes PDF y Excel generados.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveProfessors}
              disabled={isSavingProfs}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSavingProfs ? 'Guardando...' : 'Guardar Profesores'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {CURRICULUM.map((mod) => (
              <div key={mod.name} className="sbl-card-inner rounded-2xl p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-black text-slate-900 dark:text-white truncate">
                    {mod.year}° · {mod.name}
                  </span>
                  <span className="font-bold text-sky-700 dark:text-cyan-300 shrink-0 sbl-tabular">
                    12 hrs
                  </span>
                </div>
                <input
                  type="text"
                  placeholder="Nombre del profesor..."
                  value={professorsMap[mod.name] || ''}
                  onChange={(e) => handleProfessorChange(mod.name, e.target.value)}
                  className="w-full px-3 py-1.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selector de Alumno y Alcance */}
      <div className="sbl-panel rounded-3xl p-5 sm:p-6 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Buscar Alumno
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Nombre o RUT..."
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Filtrar Año / Grupo
          </label>
          <select
            value={cohortFilter}
            onChange={(e) => setCohortFilter(e.target.value)}
            className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
          >
            <option value="all">Todos los Años</option>
            {[1, 2, 3, 4, 5, 6].map((y) => (
              <option key={y} value={String(y)}>{y}° Año</option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Alumno Seleccionado *
          </label>
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
          >
            {students.length === 0 ? (
              <option value="">Sin alumnos encontrados</option>
            ) : (
              students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.current_group_level || st.year_level || 1}° Año)
                </option>
              ))
            )}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Alcance del Informe
          </label>
          <select
            value={reportScope}
            onChange={(e) => setReportScope(e.target.value as any)}
            className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
          >
            <option value="all">Malla Completa (24 módulos)</option>
            <option value="evaluated">Solo Módulos Evaluados / Cursados</option>
            {[1, 2, 3, 4, 5, 6].map((y) => (
              <option key={y} value={String(y)}>Solo {y}° Año (4 módulos)</option>
            ))}
          </select>
        </div>
      </div>

      {/* Vista Previa y Botones de Descarga */}
      {selectedStudent ? (
        <div className="sbl-panel rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-white/10">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-semibold">
                <span className="inline-flex items-center gap-1 text-sky-700 dark:text-cyan-300 font-black">
                  <GraduationCap className="w-4 h-4" />
                  <span>{selectedStudent.current_group_level || selectedStudent.year_level || 1}° Año</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>Alumno {getStudentTypeLabel(selectedStudent.student_type)}</span>
                {selectedStudent.rut && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="sbl-tabular">RUT {selectedStudent.rut}</span>
                  </>
                )}
              </div>
              <h4 className="text-xl font-black text-slate-900 dark:text-white">
                {selectedStudent.full_name}
              </h4>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportExcel}
                className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-black text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileDown className="w-4 h-4" />
                <span>Exportar Excel</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={isGeneratingPdf || reportRows.length === 0}
                className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-md disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>{isGeneratingPdf ? 'Generando PDF...' : 'Descargar Informe PDF'}</span>
              </button>
            </div>
          </div>

          {/* Resumen KPI del Alumno */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sbl-card-inner rounded-2xl p-4">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Módulos Aprobados
              </p>
              <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1 sbl-tabular">
                {reportSummary.approvedCount} / {reportSummary.evaluatedCount}
              </p>
            </div>

            <div className="sbl-card-inner rounded-2xl p-4">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>Horas Aprobadas (12h/mód)</span>
              </p>
              <p className="text-2xl font-black text-sky-800 dark:text-cyan-300 mt-1 sbl-tabular">
                {reportSummary.completedHours} hrs
              </p>
            </div>

            <div className="sbl-card-inner rounded-2xl p-4">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Promedio Notas
              </p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 sbl-tabular">
                {reportSummary.average !== null ? reportSummary.average.toFixed(1) : '—'}
              </p>
            </div>

            <div className="sbl-card-inner rounded-2xl p-4">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                <UserCheck className="w-3 h-3" />
                <span>Asistencias en Vista</span>
              </p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 sbl-tabular">
                {reportSummary.totalAttendance}
              </p>
            </div>
          </div>

          {/* Tabla del Informe */}
          <div className="overflow-x-auto rounded-2xl sbl-card-inner">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  <th className="px-4 py-3.5 text-center">Año</th>
                  <th className="px-5 py-3.5">Módulo / Asignatura</th>
                  <th className="px-5 py-3.5">Profesor</th>
                  <th className="px-4 py-3.5 text-center">Horas</th>
                  <th className="px-4 py-3.5 text-center">Asistencias</th>
                  <th className="px-4 py-3.5 text-center">Nota</th>
                  <th className="px-5 py-3.5 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/10 text-xs">
                {reportRows.map((row) => (
                  <tr key={`${row.year}-${row.moduleName}`} className="hover:bg-cyan-500/5 dark:hover:bg-white/5">
                    <td className="px-4 py-3 text-center font-black text-slate-700 dark:text-slate-300 sbl-tabular whitespace-nowrap">
                      {row.year}°
                    </td>
                    <td className="px-5 py-3 font-black text-slate-900 dark:text-white">
                      {row.moduleName}
                    </td>
                    <td className="px-5 py-3 font-semibold text-slate-700 dark:text-slate-300">
                      {row.professorName}
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-slate-600 dark:text-slate-300 sbl-tabular whitespace-nowrap">
                      {row.hours} hrs
                    </td>
                    <td className="px-4 py-3 text-center font-bold sbl-tabular">
                      {row.attendanceCount}
                    </td>
                    <td className="px-4 py-3 text-center font-black sbl-tabular">
                      {row.grade !== null ? (
                        <span className={row.grade >= 4.0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                          {row.grade.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-center font-black uppercase text-[11px] whitespace-nowrap">
                      <span
                        className={
                          row.status === 'Aprobado'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : row.status === 'Reprobado'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {reportRows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-slate-500 dark:text-slate-400 font-bold">
                      El alumno aún no tiene módulos en el filtro seleccionado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="sbl-panel rounded-3xl p-12 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
          Selecciona un alumno para previsualizar y generar su informe académico.
        </div>
      )}
    </div>
  );
};

export default AdminStudentReports;
