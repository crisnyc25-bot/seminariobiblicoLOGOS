import React, { useMemo, useState, useEffect } from 'react';
import { Grade, CourseValidationRecord, TabType } from '../types';
import { CURRICULUM } from '../constants';
import { Check, X, Lock, Trophy, Award, GraduationCap } from 'lucide-react';
import { getDeduplicatedGrades, doesSubjectMatchModule } from '../services/gradeService';
import { authFetch } from '../services/authFetch';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import { useSiteCmsConfig } from '../services/settingsService';
import AnnualRotationSchedule from './AnnualRotationSchedule';

interface AcademicProgressProps {
  grades: Grade[];
  studentYear?: number | null;
}

const AcademicProgress: React.FC<AcademicProgressProps> = ({ grades, studentYear = null }) => {
  const { isEditorial } = useVisualIdentity();
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.ACADEMIC_PROGRESS];
  const deduplicatedGrades = useMemo(() => getDeduplicatedGrades(grades), [grades]);
  const [validations, setValidations] = useState<CourseValidationRecord[]>([]);

  useEffect(() => {
    let mounted = true;
    const loadMyValidations = async () => {
      try {
        const res = await authFetch('/api/my/validations');
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        if (mounted && Array.isArray(data?.validations)) {
          setValidations(data.validations as CourseValidationRecord[]);
        }
      } catch {
        // Silencioso si no hay convalidaciones o sesión aún no inicializada
      }
    };
    loadMyValidations();
    return () => {
      mounted = false;
    };
  }, []);

  // Procesar estado de cada materia combinando calificaciones y convalidaciones oficiales
  const progressData = useMemo(() => {
    return CURRICULUM.map(subject => {
      const validationRecord = validations.find(v =>
        doesSubjectMatchModule(v.module_name, subject.name)
      );

      const gradeRecord = deduplicatedGrades.find(g =>
        doesSubjectMatchModule(g.subject, subject.name)
      );

      if (validationRecord) {
        return {
          ...subject,
          status: 'validated' as const,
          grade:
            validationRecord.grade !== null && validationRecord.grade !== undefined
              ? Number(validationRecord.grade)
              : gradeRecord
                ? gradeRecord.grade
                : null,
          validation: validationRecord
        };
      }

      const grade = gradeRecord ? gradeRecord.grade : null;
      let status: 'approved' | 'validated' | 'failed' | 'pending' = 'pending';
      if (grade !== null) {
        status = grade >= 4.0 ? 'approved' : 'failed';
      }

      return { ...subject, status, grade, validation: null as CourseValidationRecord | null };
    });
  }, [deduplicatedGrades, validations]);

  // Calcular porcentajes por ciclo (aprobados + convalidados)
  const stats = useMemo(() => {
    const isCompleted = (status: string) => status === 'approved' || status === 'validated';
    const calculateCycleProgress = (category: string) => {
      const subjects = progressData.filter(s => s.category === category);
      const completed = subjects.filter(s => isCompleted(s.status)).length;
      return Math.round((completed / subjects.length) * 100) || 0;
    };

    return {
      biblicos: calculateCycleProgress('biblicos'),
      teologicos: calculateCycleProgress('teologicos'),
      bachiller: calculateCycleProgress('bachiller'),
      total: Math.round((progressData.filter(s => isCompleted(s.status)).length / progressData.length) * 100) || 0
    };
  }, [progressData]);

  const renderSubjectCard = (subject: typeof progressData[0]) => {
    const isApproved = subject.status === 'approved';
    const isValidated = subject.status === 'validated';
    const isFailed = subject.status === 'failed';

    return (
      <div
        key={subject.name}
        className={`p-3.5 border transition-all duration-200 flex flex-col justify-between min-h-[96px] ${
          isEditorial
            ? isValidated
              ? 'rounded-xl bg-[#FAF5E9] border-[#A98B51] text-[#182B3A]'
              : isApproved
                ? 'rounded-xl bg-[#F2F5F1] border-[#697565] text-[#182B3A]'
                : isFailed
                  ? 'rounded-xl bg-[#FAF0F1] border-[#8E3B46] text-[#182B3A]'
                  : 'rounded-xl bg-[#F5F1E8] border-[#DCD7CD] text-[#5A5F64]'
            : `rounded-2xl ${
                isValidated
                  ? 'sbl-card-inner bg-violet-500/12 border-violet-400/45 text-violet-950 dark:text-violet-200'
                  : isApproved
                    ? 'sbl-card-inner bg-emerald-500/12 border-emerald-400/40 text-emerald-950 dark:text-emerald-200'
                    : isFailed
                      ? 'sbl-card-inner bg-rose-500/12 border-rose-400/40 text-rose-950 dark:text-rose-200'
                      : 'sbl-card-inner text-slate-600 dark:text-slate-400'
              }`
        }`}
      >
        <div className="flex justify-between items-center gap-1.5">
          <span
            className={`text-[10px] font-black uppercase tracking-wider sbl-tabular ${
              isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {subject.year}° Año
          </span>
          {isValidated ? (
            <div className="flex items-center gap-1">
              <span
                className={`font-black text-[10px] px-1.5 py-0.5 rounded-md text-white uppercase tracking-wider ${
                  isEditorial ? 'bg-[#A98B51]' : 'bg-violet-600 dark:bg-violet-500'
                }`}
              >
                Convalidado
              </span>
              {subject.grade !== null && (
                <span
                  className={`font-black text-xs px-1.5 py-0.5 rounded-md text-white sbl-tabular ${
                    isEditorial ? 'bg-[#697565]' : 'bg-emerald-600 dark:bg-emerald-500'
                  }`}
                >
                  {subject.grade.toFixed(1)}
                </span>
              )}
            </div>
          ) : (
            isApproved &&
            subject.grade !== null && (
              <span
                className={`font-black text-xs px-1.5 py-0.5 rounded-md text-white sbl-tabular ${
                  isEditorial ? 'bg-[#697565]' : 'bg-emerald-600 dark:bg-emerald-500'
                }`}
              >
                {subject.grade.toFixed(1)}
              </span>
            )
          )}
        </div>

        <div className="flex items-end justify-between gap-2 mt-1.5">
          <div className="min-w-0">
            <p
              className={`text-xs leading-snug line-clamp-2 ${
                isEditorial
                  ? 'sbl-editorial-serif font-semibold text-[#182B3A]'
                  : 'font-bold text-slate-900 dark:text-slate-100'
              }`}
            >
              {subject.name}
            </p>
            {isValidated && subject.validation?.source_institution && (
              <p
                className={`text-[10px] font-semibold truncate mt-0.5 ${
                  isEditorial ? 'text-[#8F7441]' : 'text-violet-800 dark:text-violet-300'
                }`}
              >
                {subject.validation.source_institution}
              </p>
            )}
          </div>
          <span className="shrink-0">
            {isValidated ? (
              <Award className={`w-4 h-4 ${isEditorial ? 'text-[#A98B51]' : 'text-violet-600 dark:text-violet-300'}`} />
            ) : isApproved ? (
              <Check className={`w-4 h-4 ${isEditorial ? 'text-[#697565]' : 'text-emerald-600 dark:text-emerald-400'}`} />
            ) : isFailed ? (
              <X className={`w-4 h-4 ${isEditorial ? 'text-[#8E3B46]' : 'text-rose-600 dark:text-rose-400'}`} />
            ) : (
              <Lock className={`w-3.5 h-3.5 ${isEditorial ? 'text-[#5A5F64]' : 'text-slate-500 dark:text-slate-400'}`} />
            )}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 md:space-y-8 animate-fade-in pb-8">
      {/* Encabezado y Progreso General */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
          <div className="space-y-1">
            <p
              className={
                isEditorial
                  ? 'sbl-editorial-kicker'
                  : 'text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300'
              }
            >
              {sectionHdr?.eyebrow || 'Malla Curricular'}
            </p>
            <h2
              className={`text-2xl sm:text-3xl tracking-tight ${
                isEditorial
                  ? 'sbl-editorial-serif font-bold text-[#182B3A]'
                  : 'font-black sbl-section-heading'
              }`}
            >
              {sectionHdr?.title || 'Avance Curricular'}
            </h2>
            <p
              className={`text-xs sm:text-sm max-w-md ${
                isEditorial ? 'text-[#303438]' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {sectionHdr?.subtitle || 'Progreso integral a través de los 6 años del programa formativo del Seminario Bíblico Logos.'}
            </p>
            {validations.length > 0 && (
              <p
                className={`text-[11px] font-bold flex items-center gap-1.5 pt-1 ${
                  isEditorial ? 'text-[#8F7441]' : 'text-violet-700 dark:text-violet-300'
                }`}
              >
                <Award className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Incluye {validations.length}{' '}
                  {validations.length === 1 ? 'asignatura convalidada' : 'asignaturas convalidadas'} por Administración
                </span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-4 sbl-card-inner p-4 rounded-2xl self-stretch sm:self-auto justify-between sm:justify-start">
            <div className="text-right">
              <p
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Progreso Total
              </p>
              <p
                className={`text-2xl sm:text-3xl sbl-tabular ${
                  isEditorial
                    ? 'sbl-editorial-serif font-bold text-[#182B3A]'
                    : 'font-black text-sky-800 dark:text-[#fad02c]'
                }`}
              >
                {stats.total}%
              </p>
            </div>
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                isEditorial
                  ? 'bg-[#EDE7DA] border border-[#A98B51]/45 text-[#182B3A]'
                  : 'bg-sky-500/15 dark:bg-[#fad02c]/15 text-sky-800 dark:text-[#fad02c]'
              }`}
            >
              <Trophy className="w-6 h-6" />
            </div>
          </div>
        </div>
      </div>

      {/* Ciclo 1: Estudios Bíblicos (Año 1 y 2) */}
      <div className="sbl-panel rounded-3xl p-5 sm:p-7 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black sbl-tabular ${
                isEditorial
                  ? 'bg-[#182B3A] text-[#F5F1E8] border border-[#A98B51]/45'
                  : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
              }`}
            >
              1
            </div>
            <h3
              className={`text-base sm:text-lg ${
                isEditorial ? 'sbl-editorial-serif font-bold text-[#182B3A]' : 'font-bold text-slate-900 dark:text-white'
              }`}
            >
              Ciclo 1: Estudios Bíblicos
            </h3>
          </div>
          <span
            className={`text-xs font-black sbl-card-inner px-3 py-1 rounded-xl sbl-tabular ${
              isEditorial ? 'text-[#182B3A]' : 'text-sky-800 dark:text-cyan-300'
            }`}
          >
            {stats.biblicos}% completado
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {progressData.filter(s => s.category === 'biblicos').map(renderSubjectCard)}
        </div>

        {stats.biblicos === 100 && (
          <div
            className={`rounded-2xl p-3.5 flex items-center gap-3 text-xs font-bold ${
              isEditorial
                ? 'sbl-status-emerald text-[#182B3A]'
                : 'sbl-card-inner bg-emerald-500/12 border-emerald-400/40 text-emerald-900 dark:text-emerald-300'
            }`}
          >
            <Award className={`w-5 h-5 shrink-0 ${isEditorial ? 'text-[#697565]' : 'text-emerald-600 dark:text-emerald-400'}`} />
            <span>¡Completado! Has finalizado exitosamente el ciclo de Estudios Bíblicos.</span>
          </div>
        )}
      </div>

      {/* Ciclo 2: Estudios Teológicos (Año 3 y 4) */}
      <div className="sbl-panel rounded-3xl p-5 sm:p-7 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black sbl-tabular ${
                isEditorial
                  ? 'bg-[#182B3A] text-[#F5F1E8] border border-[#A98B51]/45'
                  : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
              }`}
            >
              2
            </div>
            <h3
              className={`text-base sm:text-lg ${
                isEditorial ? 'sbl-editorial-serif font-bold text-[#182B3A]' : 'font-bold text-slate-900 dark:text-white'
              }`}
            >
              Ciclo 2: Estudios Teológicos
            </h3>
          </div>
          <span
            className={`text-xs font-black sbl-card-inner px-3 py-1 rounded-xl sbl-tabular ${
              isEditorial ? 'text-[#182B3A]' : 'text-sky-800 dark:text-cyan-300'
            }`}
          >
            {stats.teologicos}% completado
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {progressData.filter(s => s.category === 'teologicos').map(renderSubjectCard)}
        </div>

        {stats.teologicos === 100 && (
          <div
            className={`rounded-2xl p-3.5 flex items-center gap-3 text-xs font-bold ${
              isEditorial
                ? 'sbl-status-emerald text-[#182B3A]'
                : 'sbl-card-inner bg-emerald-500/12 border-emerald-400/40 text-emerald-900 dark:text-emerald-300'
            }`}
          >
            <Award className={`w-5 h-5 shrink-0 ${isEditorial ? 'text-[#697565]' : 'text-emerald-600 dark:text-emerald-400'}`} />
            <span>¡Completado! Has finalizado exitosamente el ciclo de Estudios Teológicos.</span>
          </div>
        )}
      </div>

      {/* Ciclo 3: Bachiller (Año 5 y 6) */}
      <div className="sbl-panel rounded-3xl p-5 sm:p-7 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black sbl-tabular ${
                isEditorial
                  ? 'bg-[#182B3A] text-[#F5F1E8] border border-[#A98B51]/45'
                  : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
              }`}
            >
              3
            </div>
            <h3
              className={`text-base sm:text-lg ${
                isEditorial ? 'sbl-editorial-serif font-bold text-[#182B3A]' : 'font-bold text-slate-900 dark:text-white'
              }`}
            >
              Ciclo 3: Bachiller en Biblia y Teología
            </h3>
          </div>
          <span
            className={`text-xs font-black sbl-card-inner px-3 py-1 rounded-xl sbl-tabular ${
              isEditorial ? 'text-[#182B3A]' : 'text-sky-800 dark:text-cyan-300'
            }`}
          >
            {stats.bachiller}% completado
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {progressData.filter(s => s.category === 'bachiller').map(renderSubjectCard)}
        </div>

        {stats.bachiller === 100 && (
          <div
            className={`rounded-2xl p-3.5 flex items-center gap-3 text-xs font-bold ${
              isEditorial
                ? 'sbl-status-emerald text-[#182B3A]'
                : 'sbl-card-inner bg-emerald-500/12 border-emerald-400/40 text-emerald-900 dark:text-emerald-300'
            }`}
          >
            <GraduationCap className={`w-5 h-5 shrink-0 ${isEditorial ? 'text-[#697565]' : 'text-emerald-600 dark:text-emerald-400'}`} />
            <span>¡Completado! Has finalizado la totalidad de los requisitos para el grado de Bachiller.</span>
          </div>
        )}
      </div>

      {/* Cronograma de Rotación Anual (1° a 6° Año) */}
      <AnnualRotationSchedule highlightYearLevel={studentYear} />
    </div>
  );
};

export default AcademicProgress;
