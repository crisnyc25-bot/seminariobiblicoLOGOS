import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { doesSubjectMatchModule } from '../services/gradeService';
import { UserProfile, Grade } from '../types';
import { dispatchStaffEventEmail } from '../services/emailService';
import { Table, Save, RefreshCw, ArrowUp, GraduationCap, BookOpen, CheckCircle2, AlertCircle, Search, Mail } from 'lucide-react';

interface TeacherMassGradesProps {
  allUsers: UserProfile[];
  modulesByYear: Record<string, string[]>;
}

const TeacherMassGrades: React.FC<TeacherMassGradesProps> = ({ allUsers, modulesByYear }) => {
  const [selectedYear, setSelectedYear] = useState('1° Año');
  const [selectedModule, setSelectedModule] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [gradesMap, setGradesMap] = useState<Record<string, string>>({}); // { userId: gradeValue }
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notifyByEmail, setNotifyByEmail] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const students = useMemo(
    () => allUsers.filter(u => u.role === 'student').sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [allUsers]
  );

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(s =>
      s.full_name.toLowerCase().includes(q) ||
      (s.email && s.email.toLowerCase().includes(q))
    );
  }, [students, studentSearch]);

  useEffect(() => {
    if (selectedModule) {
      fetchModuleGrades();
    } else {
      setGradesMap({});
    }
  }, [selectedModule, selectedYear]);

  const fetchModuleGrades = async () => {
    setLoading(true);
    setFeedback(null);
    const subjectName = `${selectedModule} (${selectedYear})`;
    
    try {
      const { data, error } = await supabase.from('grades').select('*');
      if (error) throw error;
      if (data) {
        const newMap: Record<string, string> = {};
        data.forEach((g: Grade) => {
          const matchesExact = g.subject === subjectName;
          const matchesBase =
            doesSubjectMatchModule(g.subject, selectedModule) &&
            (g.subject.includes(selectedYear) || !/\(\d°\s*A[nñ]o\)/i.test(g.subject));
          if (matchesExact || matchesBase) {
            newMap[g.user_id] = g.grade.toString();
          }
        });
        setGradesMap(newMap);
      }
    } catch (e: any) {
      console.error(e);
      setFeedback({ type: 'error', message: `No se pudieron cargar las notas previas: ${e?.message || 'Error de conexión'}` });
    } finally {
      setLoading(false);
    }
  };

  const handleGradeChange = (userId: string, value: string) => {
    setGradesMap(prev => ({ ...prev, [userId]: value }));
  };

  const handleSaveAll = async () => {
    if (!selectedModule) return;
    setSaving(true);
    setFeedback(null);
    const subjectName = `${selectedModule} (${selectedYear})`;
    const today = new Date().toISOString().split('T')[0];
    const parsedYear = new Date().getFullYear();
    const parsedLevel = parseInt(selectedYear, 10) || 1;

    const invalidEntries: string[] = [];
    const updates: Array<{
      user_id: string;
      subject: string;
      grade: number;
      date: string;
      academic_year: number;
      level: number;
      subject_name: string;
    }> = [];

    for (const [userId, gradeStr] of Object.entries(gradesMap)) {
      const raw = String(gradeStr ?? '').trim().replace(',', '.');
      if (!raw) continue;
      const parsed = parseFloat(raw);
      if (isNaN(parsed) || parsed < 1.0 || parsed > 7.0) {
        const studentName = students.find(s => s.id === userId)?.full_name || 'Estudiante';
        invalidEntries.push(`${studentName} (${raw})`);
        continue;
      }
      updates.push({
        user_id: userId,
        subject: subjectName,
        grade: parseFloat(parsed.toFixed(1)),
        date: today,
        academic_year: parsedYear,
        level: parsedLevel,
        subject_name: selectedModule
      });
    }

    if (invalidEntries.length > 0) {
      setSaving(false);
      setFeedback({
        type: 'error',
        message: `Hay notas fuera de rango (1.0 a 7.0): ${invalidEntries.slice(0, 3).join(', ')}${invalidEntries.length > 3 ? '...' : ''}. Corrige antes de guardar.`
      });
      return;
    }

    if (updates.length === 0) {
      setSaving(false);
      setFeedback({ type: 'error', message: 'No hay notas válidas ingresadas para guardar.' });
      return;
    }

    try {
      const { data: allExistingGrades, error: fetchErr } = await supabase.from('grades').select('*');
      if (fetchErr) throw fetchErr;
      const existingMap = new Map<string, Grade>();
      (allExistingGrades || []).forEach((g: Grade) => {
        const matchesExact = g.subject === subjectName;
        const matchesBase =
          doesSubjectMatchModule(g.subject, selectedModule) &&
          (g.subject.includes(selectedYear) || !/\(\d°\s*A[nñ]o\)/i.test(g.subject));
        if (matchesExact || matchesBase) {
          existingMap.set(g.user_id, g);
        }
      });

      const batchItems = updates.map(item => ({
        ...item,
        existing_id: existingMap.get(item.user_id)?.id || undefined,
      }));

      for (let i = 0; i < batchItems.length; i += 100) {
        const chunk = batchItems.slice(i, i + 100);
        const res = await authFetch('/api/staff/grades', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: chunk })
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.success) {
          throw new Error(body?.error || 'No se pudieron guardar las notas desde el servidor.');
        }
      }

      await fetchModuleGrades();

      let emailedCount = 0;
      if (notifyByEmail && updates.length > 0) {
        const recipients = updates.slice(0, 30);
        for (const item of recipients) {
          const st = students.find((s) => s.id === item.user_id);
          const res = await dispatchStaffEventEmail({
            targetUserId: item.user_id,
            eventType: 'grade_published',
            subject: `[SBL Notas] Nueva calificación registrada en ${selectedModule}`,
            message: `Hola ${st?.full_name || 'Estudiante'},\n\nSe ha registrado tu calificación en la asignatura "${selectedModule}" (${selectedYear}): ${item.grade.toFixed(1)} (escala 1.0 a 7.0).\n\nIngresa al Portal de Alumnos para revisar tu Hoja de Vida y promedio actualizado.`,
          });
          if (res.sent) emailedCount++;
        }
      }

      setFeedback({
        type: 'success',
        message:
          notifyByEmail && emailedCount > 0
            ? `${updates.length} ${updates.length === 1 ? 'nota guardada' : 'notas guardadas'} correctamente · ${emailedCount} ${emailedCount === 1 ? 'aviso enviado' : 'avisos enviados'} por correo.`
            : `${updates.length} ${updates.length === 1 ? 'nota guardada' : 'notas guardadas'} correctamente.`
      });
    } catch (e: any) {
      setFeedback({ type: 'error', message: "Error al guardar: " + (e?.message || 'Error inesperado') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Panel Principal */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 md:p-10">
        {/* Encabezado Editorial */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8 pb-6 border-b border-slate-200/70 dark:border-white/10">
          <div className="space-y-1">
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
              Calificaciones y Evaluaciones
            </p>
            <h3 className="text-2xl sm:text-3xl font-black sbl-section-heading tracking-tight flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/20 flex items-center justify-center shrink-0">
                <Table className="w-5 h-5" />
              </span>
              Planilla de Notas Masiva
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">
              Ingreso y actualización rápida de evaluaciones por módulo y año académico.
            </p>
          </div>
        </div>

        {/* Notificación de retroalimentación */}
        {feedback && (
          <div className={`mb-6 p-4 rounded-2xl border flex items-center gap-3 text-sm font-bold animate-fade-in ${
            feedback.type === 'success' 
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-300' 
              : 'bg-rose-500/12 border-rose-500/30 text-rose-800 dark:text-rose-300'
          }`}>
            {feedback.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertCircle className="w-5 h-5 shrink-0" />}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Selector de Año y Materia */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-8 sbl-glass-subtle p-5 rounded-2xl">
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-300" />
              Año Académico
            </label>
            <select 
              value={selectedYear} 
              onChange={e => { setSelectedYear(e.target.value); setSelectedModule(''); }} 
              className="w-full px-4 py-3 rounded-xl sbl-input-glass font-bold outline-none sbl-focus-ring cursor-pointer text-sm"
            >
              {Object.keys(modulesByYear).map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-300" />
              Módulo / Materia
            </label>
            <select 
              value={selectedModule} 
              onChange={e => setSelectedModule(e.target.value)} 
              className="w-full px-4 py-3 rounded-xl sbl-input-glass font-bold outline-none sbl-focus-ring cursor-pointer text-sm"
            >
              <option value="">-- Seleccionar Materia --</option>
              {modulesByYear[selectedYear]?.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>

        {/* Contenido / Estado Vacío */}
        {!selectedModule ? (
          <div className="text-center py-16 px-4 border border-dashed border-slate-300/80 dark:border-white/15 rounded-3xl sbl-glass-subtle">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/20 flex items-center justify-center mx-auto mb-3">
              <ArrowUp className="w-6 h-6" />
            </div>
            <p className="font-bold text-slate-700 dark:text-slate-200 text-sm">Selecciona una materia para cargar la nómina de estudiantes y habilitar el ingreso de notas.</p>
          </div>
        ) : loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <RefreshCw className="w-10 h-10 text-sky-700 dark:text-cyan-300 animate-spin" />
            <p className="font-black text-sky-700 dark:text-cyan-300 text-sm uppercase tracking-widest">Cargando nómina...</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Filtrar estudiante..."
                    aria-label="Filtrar estudiante en planilla"
                    className="w-full pl-9 pr-3 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none sbl-focus-ring"
                  />
                </div>
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Mostrando <span className="text-slate-900 dark:text-white font-black sbl-tabular">{filteredStudents.length}</span> de <span className="sbl-tabular">{students.length}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none px-3 py-2 rounded-xl sbl-card-inner">
                  <input
                    type="checkbox"
                    checked={notifyByEmail}
                    onChange={(e) => setNotifyByEmail(e.target.checked)}
                    className="rounded border-slate-400 text-[#0a3352] focus:ring-sky-500"
                  />
                  <Mail className="w-3.5 h-3.5 text-sky-700 dark:text-[#fad02c]" />
                  <span>Notificar por correo</span>
                </label>

                <button 
                  type="button"
                  onClick={handleSaveAll}
                  disabled={saving}
                  className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] px-6 py-3 rounded-xl font-black text-xs shadow-md hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer sbl-focus-ring w-full sm:w-auto whitespace-nowrap shrink-0"
                >
                  {saving ? <RefreshCw className="w-4 h-4 animate-spin shrink-0" /> : <Save className="w-4 h-4 shrink-0" />}
                  <span>GUARDAR CALIFICACIONES</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl sbl-card-inner overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">
                    <th className="px-6 py-4">Estudiante</th>
                    <th className="px-6 py-4 text-center w-36 sm:w-44">Nota (1.0 - 7.0)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                  {filteredStudents.map(student => (
                    <tr key={student.id} className="hover:bg-cyan-500/5 dark:hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4 font-bold text-slate-900 dark:text-slate-100 text-sm">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center font-black text-xs shadow-2xs shrink-0">
                            {student.full_name.charAt(0)}
                          </div>
                          <div>
                            <span className="block">{student.full_name}</span>
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                              {student.current_group_level || student.year_level || 1}° Año
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <input 
                          type="number" 
                          min="1" 
                          max="7" 
                          step="0.1"
                          value={gradesMap[student.id] || ''}
                          onChange={e => handleGradeChange(student.id, e.target.value)}
                          className="w-24 px-3 py-2 text-center font-black sbl-input-glass rounded-xl outline-none text-base sbl-focus-ring sbl-tabular"
                          placeholder="-"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredStudents.length === 0 && (
                <div className="text-center py-16">
                  <p className="text-slate-600 dark:text-slate-400 font-bold text-sm">
                    {studentSearch ? 'No se encontraron estudiantes con ese criterio.' : 'No hay estudiantes registrados en este nivel.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TeacherMassGrades;