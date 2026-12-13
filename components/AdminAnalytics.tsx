import React, { useState, useEffect, useMemo } from 'react';
import { UserProfile, Grade, AttendanceRecord, PaymentRecord, ExpenseRecord } from '../types';
import { CURRICULUM } from '../constants';
import { supabase } from '../supabase';
import { exportJsonToExcel } from '../services/excelExportService';
import { useInstitutionalSettings } from '../services/settingsService';
import { getStudentTypeLabel } from '../services/billingService';
import {
  BarChart3,
  BookOpen,
  Users,
  Wallet,
  CalendarCheck,
  RefreshCw,
  FileDown,
  Search,
  Award,
  AlertCircle
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';

interface AdminAnalyticsProps {
  allUsers: UserProfile[];
}

function getPaymentItemAmount(p: PaymentRecord, enrollmentFee = 10000, monthlyFee = 8000): number {
  if (typeof p.amount === 'number' && !isNaN(p.amount) && p.amount > 0) {
    return p.amount;
  }
  return (p.item_name || '').toLowerCase().includes('matrícula') ? enrollmentFee : monthlyFee;
}

const AdminAnalytics: React.FC<AdminAnalyticsProps> = ({ allUsers }) => {
  const instSettings = useInstitutionalSettings();
  const hoursPerModule = instSettings.module_hours_default || 12;
  const [subView, setSubView] = useState<'overview' | 'modules' | 'students' | 'finances'>('overview');
  const [grades, setGrades] = useState<Grade[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [cohortFilter, setCohortFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const loadAnalyticsData = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [gradesRes, attRes, payRes, expRes] = await Promise.all([
        supabase.from('grades').select('*'),
        supabase.from('attendance').select('*'),
        supabase.from('payments').select('*'),
        supabase.from('expenses').select('*')
      ]);

      if (gradesRes.error) throw gradesRes.error;
      if (attRes.error) throw attRes.error;
      if (payRes.error) throw payRes.error;

      setGrades((gradesRes.data as Grade[]) || []);
      setAttendance((attRes.data as AttendanceRecord[]) || []);
      setPayments((payRes.data as PaymentRecord[]) || []);
      setExpenses((expRes.data as ExpenseRecord[]) || []);
    } catch (err: any) {
      setLoadError(err?.message || 'No se pudieron cargar los datos analíticos.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAnalyticsData();
  }, []);

  const students = useMemo(
    () => allUsers.filter((u) => u.role === 'student'),
    [allUsers]
  );

  // Estadísticas por Módulo (24 módulos de 12 hrs c/u)
  const moduleStats = useMemo(() => {
    return CURRICULUM.filter((m) => cohortFilter === 'all' || String(m.year) === cohortFilter).map((mod) => {
      const modKey = mod.name.trim().toLowerCase();
      const modGrades = grades.filter((g) => (g.subject || '').trim().toLowerCase() === modKey);
      const modAttendance = attendance.filter((a) => (a.module || '').trim().toLowerCase() === modKey);

      const evaluatedCount = modGrades.length;
      const avgGrade =
        evaluatedCount > 0
          ? modGrades.reduce((sum, g) => sum + Number(g.grade || 0), 0) / evaluatedCount
          : null;
      const passedCount = modGrades.filter((g) => Number(g.grade || 0) >= 4.0).length;
      const passRate = evaluatedCount > 0 ? Math.round((passedCount / evaluatedCount) * 100) : null;
      const uniqueAttStudents = new Set(modAttendance.map((a) => a.user_id)).size;

      return {
        year: mod.year,
        name: mod.name,
        hours: hoursPerModule,
        evaluatedCount,
        avgGrade,
        passedCount,
        passRate,
        attendanceTotal: modAttendance.length,
        uniqueAttStudents
      };
    });
  }, [grades, attendance, cohortFilter, hoursPerModule]);

  // Estadísticas por Alumno
  const studentStats = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students
      .filter((st) => {
        const level = st.current_group_level || st.year_level || 1;
        if (cohortFilter !== 'all' && String(level) !== cohortFilter) return false;
        if (!q) return true;
        return (
          (st.full_name || '').toLowerCase().includes(q) ||
          (st.email || '').toLowerCase().includes(q) ||
          (st.rut || '').toLowerCase().includes(q)
        );
      })
      .map((st) => {
        const stGrades = grades.filter((g) => g.user_id === st.id);
        const stAtt = attendance.filter((a) => a.user_id === st.id);
        const stPay = payments.filter((p) => p.user_id === st.id);

        const avgGrade =
          stGrades.length > 0
            ? stGrades.reduce((sum, g) => sum + Number(g.grade || 0), 0) / stGrades.length
            : null;
        const passedModules = stGrades.filter((g) => Number(g.grade || 0) >= 4.0).length;
        const paidItems = stPay.filter((p) => p.status === 'paid');
        const pendingItems = stPay.filter((p) => p.status === 'pending');
        const lateItems = stPay.filter((p) => p.status === 'late');

        const paidAmount = paidItems.reduce((acc, p) => acc + getPaymentItemAmount(p, instSettings.enrollment_fee_clp, instSettings.monthly_fee_clp), 0);
        const pendingAmount = [...pendingItems, ...lateItems].reduce(
          (acc, p) => acc + getPaymentItemAmount(p, instSettings.enrollment_fee_clp, instSettings.monthly_fee_clp),
          0
        );

        return {
          id: st.id,
          fullName: st.full_name,
          rut: st.rut || '-',
          level: st.current_group_level || st.year_level || 1,
          studentType: getStudentTypeLabel(st.student_type),
          academicStatus: st.academic_status || 'active',
          gradesCount: stGrades.length,
          passedModules,
          accreditedHours: passedModules * hoursPerModule,
          avgGrade,
          attendanceCount: stAtt.length,
          paidCount: paidItems.length,
          pendingCount: pendingItems.length,
          lateCount: lateItems.length,
          paidAmount,
          pendingAmount
        };
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [students, grades, attendance, payments, cohortFilter, searchTerm, hoursPerModule, instSettings.enrollment_fee_clp, instSettings.monthly_fee_clp]);

  // Comparativa por Año / Grupo (1° a 6° Año)
  const cohortChartData = useMemo(() => {
    return [1, 2, 3, 4, 5, 6].map((yr) => {
      const yrStudents = students.filter((s) => (s.current_group_level || s.year_level || 1) === yr);
      const yrIds = new Set(yrStudents.map((s) => s.id));
      const yrGrades = grades.filter((g) => yrIds.has(g.user_id));
      const yrAtt = attendance.filter((a) => yrIds.has(a.user_id));
      const avg =
        yrGrades.length > 0
          ? Number((yrGrades.reduce((sum, g) => sum + Number(g.grade || 0), 0) / yrGrades.length).toFixed(2))
          : 0;

      return {
        grupo: `${yr}° Año`,
        alumnos: yrStudents.length,
        promedio: avg,
        asistencias: yrAtt.length
      };
    });
  }, [students, grades, attendance]);

  // Totales globales
  const globalKPIs = useMemo(() => {
    const activeStudents = students.filter((s) => (s.academic_status || 'active') === 'active').length;
    const avgAll =
      grades.length > 0
        ? (grades.reduce((acc, g) => acc + Number(g.grade || 0), 0) / grades.length).toFixed(2)
        : '—';
    const paidTotal = payments
      .filter((p) => p.status === 'paid')
      .reduce((acc, p) => acc + getPaymentItemAmount(p, instSettings.enrollment_fee_clp, instSettings.monthly_fee_clp), 0);
    const lateTotal = payments
      .filter((p) => p.status === 'late')
      .reduce((acc, p) => acc + getPaymentItemAmount(p, instSettings.enrollment_fee_clp, instSettings.monthly_fee_clp), 0);
    const pendingTotal = payments
      .filter((p) => p.status === 'pending')
      .reduce((acc, p) => acc + getPaymentItemAmount(p, instSettings.enrollment_fee_clp, instSettings.monthly_fee_clp), 0);
    const expenseTotal = expenses.reduce((acc, e) => acc + Number(e.amount || 0), 0);

    return {
      totalStudents: students.length,
      activeStudents,
      avgAll,
      totalGrades: grades.length,
      totalAttendance: attendance.length,
      paidTotal,
      lateTotal,
      pendingTotal,
      expenseTotal
    };
  }, [students, grades, attendance, payments, expenses, instSettings.enrollment_fee_clp, instSettings.monthly_fee_clp]);

  // Pagos agrupados por ítem (para pestaña Pagos)
  const paymentBreakdownByItem = useMemo(() => {
    const grouped: Record<string, { item: string; paid: number; pending: number; late: number; collected: number }> = {};
    payments.forEach((p) => {
      const key = p.item_name || 'Otro';
      if (!grouped[key]) {
        grouped[key] = { item: key, paid: 0, pending: 0, late: 0, collected: 0 };
      }
      if (p.status === 'paid') {
        grouped[key].paid += 1;
        grouped[key].collected += getPaymentItemAmount(p, instSettings.enrollment_fee_clp, instSettings.monthly_fee_clp);
      } else if (p.status === 'late') {
        grouped[key].late += 1;
      } else {
        grouped[key].pending += 1;
      }
    });
    return Object.values(grouped).sort((a, b) => b.collected - a.collected);
  }, [payments, instSettings.enrollment_fee_clp, instSettings.monthly_fee_clp]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Encabezado y controles */}
      <div className="sbl-panel rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-sky-700 dark:text-cyan-300">
            Inteligencia Académica y Financiera
          </p>
          <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-sky-700 dark:text-[#fad02c]" />
            <span>Estadísticas Integrales SBL</span>
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="sbl-glass-subtle p-1 rounded-xl flex flex-wrap gap-1">
            {[
              { id: 'overview', label: 'Resumen', icon: BarChart3 },
              { id: 'modules', label: 'Por Módulo', icon: BookOpen },
              { id: 'students', label: 'Por Alumno', icon: Users },
              { id: 'finances', label: 'Pagos y Asistencia', icon: Wallet }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubView(item.id as any)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-black whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                    subView === item.id
                      ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-sm'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/50 dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={loadAnalyticsData}
            disabled={isLoading}
            className="p-2.5 sbl-card-inner rounded-xl text-slate-700 dark:text-slate-200 cursor-pointer"
            title="Actualizar estadísticas"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* KPIs Principales */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="sbl-panel rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Alumnos Registrados</span>
            <Users className="w-4 h-4 text-sky-700 dark:text-cyan-300" />
          </div>
          <p className="text-3xl font-black text-slate-900 dark:text-white sbl-tabular">{globalKPIs.totalStudents}</p>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 sbl-tabular">
            {globalKPIs.activeStudents} activos actualmente
          </p>
        </div>

        <div className="sbl-panel rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Promedio Institucional</span>
            <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-3xl font-black text-emerald-700 dark:text-emerald-400 sbl-tabular">{globalKPIs.avgAll}</p>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 sbl-tabular">
            {globalKPIs.totalGrades} notas evaluadas (escala 1.0–7.0)
          </p>
        </div>

        <div className="sbl-panel rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Asistencias Totales</span>
            <CalendarCheck className="w-4 h-4 text-cyan-700 dark:text-cyan-300" />
          </div>
          <p className="text-3xl font-black text-slate-900 dark:text-white sbl-tabular">{globalKPIs.totalAttendance}</p>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Registros en 24 módulos (12 hrs c/u)
          </p>
        </div>

        <div className="sbl-hero-card rounded-2xl p-5 space-y-2 text-white">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-cyan-200/80">Recaudación Pagada</span>
            <Wallet className="w-4 h-4 text-[#fad02c]" />
          </div>
          <p className="text-3xl font-black text-[#fad02c] sbl-tabular">
            ${globalKPIs.paidTotal.toLocaleString('es-CL')}
          </p>
          <p className="text-xs font-medium text-slate-200 sbl-tabular">
            Mora: ${globalKPIs.lateTotal.toLocaleString('es-CL')} · Pend: ${globalKPIs.pendingTotal.toLocaleString('es-CL')}
          </p>
        </div>
      </div>

      {/* Vista Resumen */}
      {subView === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="sbl-panel rounded-3xl p-6 space-y-4">
            <h4 className="text-base font-black text-slate-900 dark:text-white">
              Alumnos y Asistencia por Año (1° a 6° Año)
            </h4>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cohortChartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.22)" />
                  <XAxis dataKey="grupo" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '1rem',
                      backgroundColor: 'rgba(6, 20, 38, 0.94)',
                      border: '1px solid rgba(186,230,253,0.2)',
                      color: '#f8fafc'
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="alumnos" name="Alumnos" fill="#0a3352" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="asistencias" name="Asistencias" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="sbl-panel rounded-3xl p-6 space-y-4">
            <h4 className="text-base font-black text-slate-900 dark:text-white">
              Rendimiento Promedio por Año
            </h4>
            <div className="space-y-3">
              {cohortChartData.map((row) => (
                <div key={row.grupo} className="sbl-card-inner rounded-2xl p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-900 dark:text-white">{row.grupo} · {row.alumnos} alumnos</span>
                    <span className="sbl-tabular text-sky-800 dark:text-[#fad02c]">
                      Promedio: {row.promedio > 0 ? row.promedio.toFixed(1) : 'Sin notas'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${Math.min((row.promedio / 7) * 100, 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Vista Por Módulo */}
      {subView === 'modules' && (
        <div className="sbl-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-lg font-black text-slate-900 dark:text-white">
                Estadísticas por Módulo Curricular (12 hrs por módulo)
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Consolidado de notas, aprobación y registros de asistencia de los 24 módulos.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={cohortFilter}
                onChange={(e) => setCohortFilter(e.target.value)}
                className="px-3.5 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
              >
                <option value="all">Todos los Años</option>
                {[1, 2, 3, 4, 5, 6].map((y) => (
                  <option key={y} value={String(y)}>{y}° Año</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  exportJsonToExcel(
                    moduleStats.map((m) => ({
                      Año: `${m.year}° Año`,
                      Módulo: m.name,
                      Horas: m.hours,
                      Evaluaciones: m.evaluatedCount,
                      Promedio: m.avgGrade ? Number(m.avgGrade.toFixed(2)) : 'Sin notas',
                      Aprobación_Pct: m.passRate !== null ? `${m.passRate}%` : '-',
                      Asistencias: m.attendanceTotal
                    })),
                    'Estadisticas_Modulos_SBL',
                    'Módulos'
                  )
                }
                className="px-4 py-2 rounded-xl sbl-card-inner text-xs font-black text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl sbl-card-inner">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  <th className="px-5 py-3.5">Año</th>
                  <th className="px-5 py-3.5">Módulo</th>
                  <th className="px-5 py-3.5 text-center">Horas</th>
                  <th className="px-5 py-3.5 text-center">Evaluados</th>
                  <th className="px-5 py-3.5 text-center">Promedio</th>
                  <th className="px-5 py-3.5 text-center">% Aprobación</th>
                  <th className="px-5 py-3.5 text-center">Asistencias</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/10 text-xs">
                {moduleStats.map((m) => (
                  <tr key={`${m.year}-${m.name}`} className="hover:bg-cyan-500/5 dark:hover:bg-white/5">
                    <td className="px-5 py-3 font-black text-slate-700 dark:text-slate-300 sbl-tabular whitespace-nowrap">
                      {m.year}° Año
                    </td>
                    <td className="px-5 py-3 font-black text-slate-900 dark:text-white">
                      {m.name}
                    </td>
                    <td className="px-5 py-3 text-center font-bold text-slate-600 dark:text-slate-300 sbl-tabular">
                      {m.hours} hrs
                    </td>
                    <td className="px-5 py-3 text-center font-bold sbl-tabular">
                      {m.evaluatedCount}
                    </td>
                    <td className="px-5 py-3 text-center font-black sbl-tabular">
                      {m.avgGrade !== null ? (
                        <span className={m.avgGrade >= 4 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                          {m.avgGrade.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-center font-bold sbl-tabular">
                      {m.passRate !== null ? `${m.passRate}%` : '—'}
                    </td>
                    <td className="px-5 py-3 text-center font-bold text-sky-800 dark:text-cyan-300 sbl-tabular">
                      {m.attendanceTotal} ({m.uniqueAttStudents} alum.)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vista Por Alumno */}
      {subView === 'students' && (
        <div className="sbl-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h4 className="text-lg font-black text-slate-900 dark:text-white">
                Rendimiento, Asistencia y Pagos por Alumno
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Detalle individual consolidado (cada módulo aprobado acredita 12 horas).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar alumno o RUT..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 pr-3 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none w-52"
                />
              </div>
              <select
                value={cohortFilter}
                onChange={(e) => setCohortFilter(e.target.value)}
                className="px-3 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
              >
                <option value="all">Todos los Años</option>
                {[1, 2, 3, 4, 5, 6].map((y) => (
                  <option key={y} value={String(y)}>{y}° Año</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  exportJsonToExcel(
                    studentStats.map((s) => ({
                      Alumno: s.fullName,
                      RUT: s.rut,
                      Grupo: `${s.level}° Año`,
                      Modalidad: s.studentType,
                      Evaluados: s.gradesCount,
                      Horas_Aprobadas: s.accreditedHours,
                      Promedio: s.avgGrade ? Number(s.avgGrade.toFixed(1)) : 'Sin notas',
                      Asistencias: s.attendanceCount,
                      Pagos_Realizados: s.paidCount,
                      Pendientes: s.pendingCount,
                      En_Mora: s.lateCount,
                      Total_Pagado_CLP: s.paidAmount
                    })),
                    'Estadisticas_Alumnos_SBL',
                    'Alumnos'
                  )
                }
                className="px-4 py-2 rounded-xl sbl-card-inner text-xs font-black text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl sbl-card-inner">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  <th className="px-5 py-3.5">Alumno</th>
                  <th className="px-4 py-3.5">Año · Tipo</th>
                  <th className="px-4 py-3.5 text-center">Notas</th>
                  <th className="px-4 py-3.5 text-center">Hrs Aprob.</th>
                  <th className="px-4 py-3.5 text-center">Promedio</th>
                  <th className="px-4 py-3.5 text-center">Asistencias</th>
                  <th className="px-4 py-3.5 text-center">Cuotas (P/Pend/Mora)</th>
                  <th className="px-5 py-3.5 text-right">Total Pagado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/10 text-xs">
                {studentStats.map((s) => (
                  <tr key={s.id} className="hover:bg-cyan-500/5 dark:hover:bg-white/5">
                    <td className="px-5 py-3">
                      <p className="font-black text-slate-900 dark:text-white">{s.fullName}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 sbl-tabular">{s.rut}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-bold text-slate-700 dark:text-slate-300">
                      {s.level}° Año · {s.studentType}
                    </td>
                    <td className="px-4 py-3 text-center font-bold sbl-tabular">{s.gradesCount}</td>
                    <td className="px-4 py-3 text-center font-bold sbl-tabular text-sky-800 dark:text-cyan-300">
                      {s.accreditedHours} hrs
                    </td>
                    <td className="px-4 py-3 text-center font-black sbl-tabular">
                      {s.avgGrade !== null ? (
                        <span className={s.avgGrade >= 4 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                          {s.avgGrade.toFixed(1)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-center font-bold sbl-tabular">{s.attendanceCount}</td>
                    <td className="px-4 py-3 text-center font-bold sbl-tabular whitespace-nowrap">
                      <span className="text-emerald-700 dark:text-emerald-400">{s.paidCount}</span>
                      {' / '}
                      <span className="text-amber-700 dark:text-amber-300">{s.pendingCount}</span>
                      {' / '}
                      <span className="text-rose-700 dark:text-rose-400">{s.lateCount}</span>
                    </td>
                    <td className="px-5 py-3 text-right font-black text-emerald-700 dark:text-emerald-400 sbl-tabular whitespace-nowrap">
                      ${s.paidAmount.toLocaleString('es-CL')}
                    </td>
                  </tr>
                ))}
                {studentStats.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-5 py-12 text-center text-slate-500 dark:text-slate-400 font-bold">
                      No hay alumnos que coincidan con el filtro seleccionado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vista Pagos y Asistencia */}
      {subView === 'finances' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sbl-panel rounded-2xl p-5">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Ingresos Pagados</p>
              <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1 sbl-tabular">
                ${globalKPIs.paidTotal.toLocaleString('es-CL')}
              </p>
            </div>
            <div className="sbl-panel rounded-2xl p-5">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Cuotas Pendientes</p>
              <p className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1 sbl-tabular">
                ${globalKPIs.pendingTotal.toLocaleString('es-CL')}
              </p>
            </div>
            <div className="sbl-panel rounded-2xl p-5">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">En Mora</p>
              <p className="text-2xl font-black text-rose-700 dark:text-rose-400 mt-1 sbl-tabular">
                ${globalKPIs.lateTotal.toLocaleString('es-CL')}
              </p>
            </div>
            <div className="sbl-panel rounded-2xl p-5">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Egresos Registrados</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 sbl-tabular">
                ${globalKPIs.expenseTotal.toLocaleString('es-CL')}
              </p>
            </div>
          </div>

          <div className="sbl-panel rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h4 className="text-lg font-black text-slate-900 dark:text-white">
                Desglose de Recaudación por Concepto / Mes
              </h4>
              <button
                type="button"
                onClick={() =>
                  exportJsonToExcel(
                    paymentBreakdownByItem.map((p) => ({
                      Concepto: p.item,
                      Pagados: p.paid,
                      Pendientes: p.pending,
                      En_Mora: p.late,
                      Recaudado_CLP: p.collected
                    })),
                    'Desglose_Pagos_SBL',
                    'Pagos'
                  )
                }
                className="px-4 py-2 rounded-xl sbl-card-inner text-xs font-black text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Exportar Excel</span>
              </button>
            </div>

            <div className="overflow-x-auto rounded-2xl sbl-card-inner">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <th className="px-5 py-3.5">Concepto / Cuota</th>
                    <th className="px-4 py-3.5 text-center">Pagados</th>
                    <th className="px-4 py-3.5 text-center">Pendientes</th>
                    <th className="px-4 py-3.5 text-center">En Mora</th>
                    <th className="px-5 py-3.5 text-right">Recaudado CLP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/10 text-xs">
                  {paymentBreakdownByItem.map((row) => (
                    <tr key={row.item} className="hover:bg-cyan-500/5 dark:hover:bg-white/5">
                      <td className="px-5 py-3 font-black text-slate-900 dark:text-white">{row.item}</td>
                      <td className="px-4 py-3 text-center font-black text-emerald-700 dark:text-emerald-400 sbl-tabular">{row.paid}</td>
                      <td className="px-4 py-3 text-center font-bold text-amber-700 dark:text-amber-300 sbl-tabular">{row.pending}</td>
                      <td className="px-4 py-3 text-center font-bold text-rose-700 dark:text-rose-400 sbl-tabular">{row.late}</td>
                      <td className="px-5 py-3 text-right font-black text-slate-900 dark:text-white sbl-tabular">
                        ${row.collected.toLocaleString('es-CL')}
                      </td>
                    </tr>
                  ))}
                  {paymentBreakdownByItem.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-slate-500 dark:text-slate-400 font-bold">
                        Sin movimientos de pago registrados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminAnalytics;
