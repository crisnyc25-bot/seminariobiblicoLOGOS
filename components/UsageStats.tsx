
import React, { useState, useEffect, useMemo } from 'react';
import { fetchUsageStats, UserActivity } from '../services/activityService';
import { motion, AnimatePresence } from 'framer-motion';
import { BarChart3, Users, Download, LogIn, Activity, RefreshCw, Search, AlertTriangle, User, Clock } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

const UsageStats: React.FC = () => {
  const [activities, setActivities] = useState<UserActivity[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<string>('all');

  const loadStats = async () => {
    setIsLoading(true);
    const data = await fetchUsageStats();
    setActivities(data);
    setIsLoading(false);
  };

  useEffect(() => {
    loadStats();
  }, []);

  const uniqueStudents = Array.from(new Set(activities.map(a => a.user_name))).sort();

  const filteredActivities = activities.filter(a => {
    const matchesSearch = a.user_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.activity_type.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.details.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesStudent = selectedStudent === 'all' || a.user_name === selectedStudent;
    
    return matchesSearch && matchesStudent;
  });

  // Cálculo de Alertas de Deserción (Inactividad > 10 días)
  const getDropoutAlerts = () => {
    const lastActivityByUser: Record<string, { name: string, date: Date }> = {};
    
    activities.forEach(a => {
      const date = new Date(a.created_at || '');
      if (!lastActivityByUser[a.user_id] || date > lastActivityByUser[a.user_id].date) {
        lastActivityByUser[a.user_id] = { name: a.user_name, date };
      }
    });

    const tenDaysAgo = new Date();
    tenDaysAgo.setDate(tenDaysAgo.getDate() - 10);

    return Object.values(lastActivityByUser)
      .filter(u => u.date < tenDaysAgo)
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  };

  const dropoutAlerts = getDropoutAlerts();

  const stats = {
    total: activities.length,
    logins: activities.filter(a => a.activity_type === 'login').length,
    downloads: activities.filter(a => a.activity_type === 'download' || a.activity_type === 'open_pdf').length,
    uniqueUsers: new Set(activities.map(a => a.user_id)).size
  };

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'login': return <LogIn className="w-4 h-4 text-blue-500" />;
      case 'download':
      case 'open_pdf': return <Download className="w-4 h-4 text-[#10b981]" />;
      case 'payment_update': return <Activity className="w-4 h-4 text-[#fad02c]" />;
      default: return <Activity className="w-4 h-4 text-slate-400" />;
    }
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleString('es-CL', { 
      day: '2-digit', 
      month: '2-digit', 
      year: '2-digit', 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  // Datos para gráficos
  const activityOverTime = useMemo(() => {
    const counts: Record<string, number> = {};
    const sorted = [...activities].sort((a, b) => new Date(a.created_at || '').getTime() - new Date(b.created_at || '').getTime());
    
    sorted.forEach(a => {
      const date = new Date(a.created_at || '').toLocaleDateString('es-CL', { month: 'short', day: 'numeric' });
      counts[date] = (counts[date] || 0) + 1;
    });

    return Object.entries(counts).map(([date, count]) => ({ date, count })).slice(-14); // Últimos 14 días con actividad
  }, [activities]);

  const activityByType = useMemo(() => {
    const counts: Record<string, number> = {};
    activities.forEach(a => {
      const type = a.activity_type.replace('_', ' ');
      counts[type] = (counts[type] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [activities]);

  const COLORS = ['#06b6d4', '#10b981', '#fad02c', '#f43f5e', '#3b82f6', '#a855f7'];

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Encabezado Editorial */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="space-y-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
            Métricas e Inteligencia Institucional
          </p>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/20 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </span>
            Estadísticas y Uso
          </h2>
          <p className="text-slate-600 dark:text-slate-300 font-medium text-sm">
            Monitoreo de actividad de usuarios, retención académica y descarga de recursos.
          </p>
        </div>
      </div>

      {/* Alertas de Deserción */}
      <AnimatePresence>
        {dropoutAlerts.length > 0 && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="sbl-panel rounded-3xl p-6 md:p-8 border-amber-500/30 bg-amber-500/8 dark:bg-amber-500/10"
          >
            <div className="flex items-center gap-3 mb-6">
              <div className="p-3 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 rounded-2xl">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-amber-900 dark:text-amber-200">Alertas de Retención y Deserción</h3>
                <p className="text-xs font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wider">Alumnos sin actividad en los últimos 10 días</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {dropoutAlerts.map((alert, idx) => (
                <div key={idx} className="sbl-card-inner p-4 rounded-2xl border-amber-500/25 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-800 dark:text-amber-200 flex items-center justify-center font-black text-xs shadow-2xs shrink-0">
                      {alert.name[0]}
                    </div>
                    <div>
                      <p className="font-black text-slate-900 dark:text-white text-sm">{alert.name}</p>
                      <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1 sbl-tabular">
                        <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" /> 
                        Última vez: {alert.date.toLocaleDateString('es-CL')}
                      </p>
                    </div>
                  </div>
                  <span className="bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/30 text-[10px] font-black px-2.5 py-1 rounded-lg uppercase sbl-tabular">
                    {Math.floor((new Date().getTime() - alert.date.getTime()) / (1000 * 60 * 60 * 24))}d
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Resumen de Estadísticas (KPIs) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <div className="sbl-panel rounded-3xl p-6 flex flex-col justify-between h-40">
          <div className="flex justify-between items-start">
            <div className="p-2.5 bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/20 rounded-xl">
              <Users className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest">Usuarios Únicos</span>
          </div>
          <div>
            <p className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight sbl-tabular">{stats.uniqueUsers}</p>
          </div>
        </div>

        <div className="sbl-panel rounded-3xl p-6 flex flex-col justify-between h-40">
          <div className="flex justify-between items-start">
            <div className="p-2.5 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 rounded-xl">
              <LogIn className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest">Inicios de Sesión</span>
          </div>
          <div>
            <p className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight sbl-tabular">{stats.logins}</p>
          </div>
        </div>

        <div className="sbl-panel rounded-3xl p-6 flex flex-col justify-between h-40">
          <div className="flex justify-between items-start">
            <div className="p-2.5 bg-amber-500/12 text-amber-700 dark:text-amber-400 border border-amber-500/20 rounded-xl">
              <Download className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest">Descargas / Lecturas</span>
          </div>
          <div>
            <p className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight sbl-tabular">{stats.downloads}</p>
          </div>
        </div>

        <div className="sbl-hero-card rounded-3xl p-6 flex flex-col justify-between h-40 text-white">
          <div className="flex justify-between items-start">
            <div className="p-2.5 bg-white/10 rounded-xl text-[#fad02c]">
              <BarChart3 className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-black text-cyan-200/80 uppercase tracking-widest">Total Interacciones</span>
          </div>
          <div>
            <p className="text-3xl sm:text-4xl font-black text-[#fad02c] tracking-tight sbl-tabular">{stats.total}</p>
          </div>
        </div>
      </div>

      {/* Gráficos */}
      {activities.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 lg:col-span-2">
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-6 flex items-center gap-2">
              <Activity className="w-4 h-4 text-sky-700 dark:text-cyan-300" />
              Actividad en el Tiempo (Últimas 2 Semanas)
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activityOverTime}>
                  <defs>
                    <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.42}/>
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.22)" />
                  <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} dy={8} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} dx={-8} />
                  <Tooltip 
                    contentStyle={{ 
                      borderRadius: '1rem', 
                      border: '1px solid rgba(186, 230, 253, 0.2)', 
                      boxShadow: '0 14px 32px -6px rgba(0, 0, 0, 0.45)',
                      backgroundColor: 'rgba(6, 20, 38, 0.94)',
                      color: '#f8fafc'
                    }}
                    labelStyle={{ fontWeight: 'bold', color: '#fad02c', marginBottom: '4px' }}
                  />
                  <Area type="monotone" dataKey="count" stroke="#06b6d4" strokeWidth={2.75} fillOpacity={1} fill="url(#colorCount)" name="Acciones" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="sbl-panel rounded-3xl p-6 sm:p-8">
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-6 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
              Distribución de Acciones
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={activityByType}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={75}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {activityByType.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ 
                      borderRadius: '1rem', 
                      border: '1px solid rgba(186, 230, 253, 0.2)', 
                      boxShadow: '0 14px 32px -6px rgba(0, 0, 0, 0.45)',
                      backgroundColor: 'rgba(6, 20, 38, 0.94)',
                      color: '#f8fafc'
                    }}
                    itemStyle={{ fontWeight: 'bold', color: '#f8fafc' }}
                  />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: '10px', fontWeight: 'bold', color: '#94a3b8' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Bitácora de Tráfico */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 md:p-10">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-8 pb-6 border-b border-slate-200/70 dark:border-white/10">
          <div>
            <h3 className="text-2xl font-black sbl-section-heading flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/20 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </span>
              Bitácora de Tráfico y Acciones
            </h3>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest mt-1">Últimos eventos registrados en la plataforma</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="relative flex-grow sm:flex-none">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-slate-400" />
              <select 
                className="pl-10 pr-8 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none transition-all w-full sm:w-56 sbl-focus-ring cursor-pointer"
                value={selectedStudent}
                onChange={(e) => setSelectedStudent(e.target.value)}
              >
                <option value="all">Todos los Alumnos</option>
                {uniqueStudents.map(name => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
            <div className="relative flex-grow sm:flex-none">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-slate-400" />
              <input 
                type="text" 
                placeholder="Buscar evento..." 
                className="pl-10 pr-4 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none transition-all w-full sm:w-56 sbl-focus-ring"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <button 
              type="button"
              onClick={loadStats}
              disabled={isLoading}
              className="p-3 sbl-card-inner text-slate-700 dark:text-slate-200 rounded-xl hover:border-cyan-500/40 transition-all sbl-focus-ring disabled:opacity-50 cursor-pointer"
              title="Refrescar bitácora"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <RefreshCw className="w-10 h-10 text-sky-700 dark:text-cyan-300 animate-spin" />
            <p className="font-black text-sky-700 dark:text-cyan-300 text-sm uppercase tracking-widest">Cargando bitácora...</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl sbl-card-inner">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="sbl-glass-subtle border-b border-slate-200/70 dark:border-white/10 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest whitespace-nowrap">
                  <th className="px-6 py-4">Fecha y Hora</th>
                  <th className="px-6 py-4">Usuario</th>
                  <th className="px-6 py-4">Acción</th>
                  <th className="px-6 py-4">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                {filteredActivities.map((activity, idx) => (
                  <tr key={idx} className="hover:bg-cyan-500/5 dark:hover:bg-white/5 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300 font-mono sbl-tabular">{formatDate(activity.created_at || '')}</span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className="w-7 h-7 rounded-lg bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center font-black text-xs shadow-2xs shrink-0">
                          {activity.user_name[0]}
                        </div>
                        <span className="font-black text-slate-900 dark:text-white text-sm">{activity.user_name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {getActivityIcon(activity.activity_type)}
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">{activity.activity_type.replace('_', ' ')}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300 truncate max-w-sm">{activity.details}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredActivities.length === 0 && (
              <div className="text-center py-16">
                <p className="text-slate-600 dark:text-slate-400 font-bold text-sm">No se encontraron registros de tráfico.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default UsageStats;
