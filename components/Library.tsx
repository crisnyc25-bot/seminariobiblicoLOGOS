import React, { useEffect, useState } from 'react';
import { 
  FileText, 
  File, 
  Download, 
  ExternalLink, 
  Search, 
  Loader2, 
  AlertCircle,
  FileArchive,
  FileImage,
  FileVideo,
  FileAudio,
  Plus,
  FolderPlus,
  Upload,
  X,
  Trash2
} from 'lucide-react';
import { logUserActivity } from '../services/activityService';
import { authFetch } from '../services/authFetch';
import { TabType } from '../types';
import { useSiteCmsConfig } from '../services/settingsService';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  iconLink?: string;
  thumbnailLink?: string;
}

interface FolderBreadcrumb {
  id: string;
  name: string;
}

interface LibraryProps {
  onOpenPdf?: (url: string, title: string) => void;
  user: { id?: string; full_name?: string; role: 'student' | 'teacher' | 'admin' } | null;
}

const Library: React.FC<LibraryProps> = ({ onOpenPdf, user }) => {
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.LIBRARY];
  const userRole = user?.role;
  const isStaff = userRole === 'teacher' || userRole === 'admin';
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<FolderBreadcrumb[]>([]);
  
  // Estados para gestión (Profesores y Administradores)
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [pendingDeleteTarget, setPendingDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowFolderModal(false);
        setShowUploadModal(false);
        setPendingDeleteTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const fetchFiles = async (folderId: string | null) => {
    try {
      setLoading(true);
      const url = folderId ? `/api/library?folderId=${encodeURIComponent(folderId)}` : '/api/library';
      const response = await authFetch(url);
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'No se pudo conectar con la biblioteca.');
      }
      const data = await response.json();
      setFiles(data.files || []);
      if (!folderId && data.currentFolderId) {
        setCurrentFolderId(data.currentFolderId);
      }
      setError(null);
    } catch (err: any) {
      console.error(err);
      setError('Error al cargar los archivos. Verifica la configuración de Google Drive.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles(currentFolderId);
  }, [currentFolderId]);

  const handleFolderClick = (folderId: string, folderName: string) => {
    setCurrentFolderId(folderId);
    setBreadcrumbs(prev => [...prev, { id: folderId, name: folderName }]);
    setSearchTerm('');
    if (user?.id && user?.full_name) {
      logUserActivity(user.id, user.full_name, 'tab_change', `Navegó a carpeta: ${folderName}`);
    }
  };

  const handleBreadcrumbClick = (index: number) => {
    if (index === -1) {
      setCurrentFolderId(null);
      setBreadcrumbs([]);
    } else {
      const newBreadcrumbs = breadcrumbs.slice(0, index + 1);
      const target = newBreadcrumbs[newBreadcrumbs.length - 1];
      setCurrentFolderId(target.id);
      setBreadcrumbs(newBreadcrumbs);
    }
    setSearchTerm('');
  };

  const isFolder = (mimeType: string) => mimeType === 'application/vnd.google-apps.folder';

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    setStatusMessage(null);
    try {
      setIsCreatingFolder(true);
      const response = await authFetch('/api/library/folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newFolderName.trim(), parentId: currentFolderId })
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        let errorMessage = errorData.error || 'Error al crear carpeta';
        if (errorData.details) {
          errorMessage += `: ${errorData.details}`;
        }
        throw new Error(errorMessage);
      }
      
      setNewFolderName('');
      setShowFolderModal(false);
      setStatusMessage({ type: 'success', text: 'Carpeta creada correctamente en la biblioteca.' });
      await fetchFiles(currentFolderId);
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Error al crear la carpeta.' });
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const handleDelete = (fileId: string, fileName: string) => {
    if (deletingFileId) return;
    setPendingDeleteTarget({ id: fileId, name: fileName });
  };

  const confirmDeleteTarget = async () => {
    if (!pendingDeleteTarget || deletingFileId) return;
    const { id: fileId, name: fileName } = pendingDeleteTarget;
    setStatusMessage(null);
    try {
      setDeletingFileId(fileId);
      const response = await authFetch(`/api/library/file/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Error al eliminar');
      }
      setPendingDeleteTarget(null);
      setStatusMessage({ type: 'success', text: `"${fileName}" fue eliminado correctamente.` });
      await fetchFiles(currentFolderId);
    } catch (err: any) {
      setPendingDeleteTarget(null);
      setStatusMessage({ type: 'error', text: `Error al eliminar: ${err?.message || 'Error desconocido'}` });
    } finally {
      setDeletingFileId(null);
    }
  };

  const handleUploadFile = async () => {
    if (!selectedFile) return;
    setStatusMessage(null);
    try {
      setIsUploading(true);
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (currentFolderId) formData.append('parentId', currentFolderId);

      const response = await authFetch('/api/library/upload', {
        method: 'POST',
        body: formData
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        let errorMessage = errorData.error || 'Error al subir archivo';
        if (errorData.details) {
          if (errorData.details.includes('storage quota')) {
            errorMessage = 'Error: La cuenta de servicio no tiene cuota. Usa una Unidad Compartida (Shared Drive).';
          } else {
            errorMessage += `: ${errorData.details}`;
          }
        }
        throw new Error(errorMessage);
      }
      
      const uploadedName = selectedFile.name;
      setSelectedFile(null);
      setShowUploadModal(false);
      setStatusMessage({ type: 'success', text: `Archivo "${uploadedName}" subido correctamente.` });
      await fetchFiles(currentFolderId);
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Error al subir el archivo.' });
    } finally {
      setIsUploading(false);
    }
  };

  const getFileIcon = (mimeType: string) => {
    if (mimeType === 'application/vnd.google-apps.folder') return <FileArchive className="w-6 h-6 text-sky-800 dark:text-cyan-300" />;
    if (mimeType.includes('pdf')) return <FileText className="w-6 h-6 text-rose-500" />;
    if (mimeType.includes('word') || mimeType.includes('document')) return <FileText className="w-6 h-6 text-sky-500" />;
    if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return <FileText className="w-6 h-6 text-emerald-500" />;
    if (mimeType.includes('presentation') || mimeType.includes('powerpoint')) return <FileText className="w-6 h-6 text-orange-500" />;
    if (mimeType.includes('image')) return <FileImage className="w-6 h-6 text-purple-500" />;
    if (mimeType.includes('video')) return <FileVideo className="w-6 h-6 text-indigo-500" />;
    if (mimeType.includes('audio')) return <FileAudio className="w-6 h-6 text-pink-500" />;
    if (mimeType.includes('zip') || mimeType.includes('rar')) return <FileArchive className="w-6 h-6 text-amber-500" />;
    return <File className="w-6 h-6 text-slate-600 dark:text-slate-400" />;
  };

  const formatSize = (bytes?: string) => {
    if (!bytes) return 'Variable';
    const b = parseInt(bytes);
    if (b === 0) return 'Variable';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(b) / Math.log(k));
    return parseFloat((b / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const filteredFiles = files.filter(file => 
    file.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const folders = filteredFiles.filter(f => isFolder(f.mimeType));
  const actualFiles = filteredFiles.filter(f => !isFolder(f.mimeType));

  return (
    <>
      <div className="space-y-6 md:space-y-8 animate-fade-in">
        {/* Encabezado Institucional y Acciones */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
              {sectionHdr?.eyebrow || 'Repositorio Documental'}
            </p>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
              {sectionHdr?.title || 'Biblioteca Digital'}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
              {sectionHdr?.subtitle || 'Material bibliográfico, módulos de estudio y documentos académicos clasificados.'}
            </p>
          </div>
          
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
            {isStaff && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowFolderModal(true)}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 sbl-card-inner text-slate-800 dark:text-slate-100 rounded-xl text-xs font-bold hover:opacity-90 transition-all cursor-pointer sbl-focus-ring"
                >
                  <FolderPlus className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
                  Nueva Carpeta
                </button>
                <button
                  type="button"
                  onClick={() => setShowUploadModal(true)}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] rounded-xl text-xs font-black hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-all shadow-sm cursor-pointer sbl-focus-ring"
                >
                  <Upload className="w-4 h-4" />
                  Subir Archivo
                </button>
              </div>
            )}

            {isStaff && currentFolderId && (
              <a 
                href={`https://drive.google.com/drive/folders/${currentFolderId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors shadow-xs sbl-focus-ring"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Drive
              </a>
            )}
            
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 dark:text-slate-400" />
              <input
                type="text"
                placeholder="Buscar archivos..."
                className="w-full pl-10 pr-4 py-2.5 sbl-input-glass rounded-xl text-xs sm:text-sm font-bold text-slate-900 dark:text-white transition-all sbl-focus-ring"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </div>

        {statusMessage && (
          <div
            role="alert"
            aria-live="polite"
            className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-bold animate-fade-in ${
              statusMessage.type === 'success'
                ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-500/12 border-rose-500/30 text-rose-800 dark:text-rose-300'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{statusMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="Cerrar notificación"
              className="p-1 hover:opacity-75 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navegación de Migas de Pan (Breadcrumbs) */}
        <div className="sbl-panel p-2 sm:p-2.5 rounded-2xl flex items-center gap-2 text-xs sm:text-sm overflow-x-auto">
          <button 
            type="button"
            onClick={() => handleBreadcrumbClick(-1)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer sbl-focus-ring ${
              currentFolderId === null 
                ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs' 
                : 'text-slate-700 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/10'
            }`}
          >
            <FileArchive className="w-3.5 h-3.5" />
            Raíz
          </button>
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={crumb.id}>
              <span className="text-slate-400 dark:text-slate-500 font-bold">/</span>
              <button 
                type="button"
                onClick={() => handleBreadcrumbClick(idx)}
                className={`flex items-center gap-1 px-3 py-1.5 rounded-xl font-bold transition-all truncate max-w-[180px] cursor-pointer sbl-focus-ring ${
                  idx === breadcrumbs.length - 1 
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs' 
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/10'
                }`}
              >
                {crumb.name}
              </button>
            </React.Fragment>
          ))}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 space-y-3">
            <Loader2 className="w-8 h-8 text-sky-700 dark:text-[#fad02c] animate-spin" />
            <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
              Consultando biblioteca...
            </p>
          </div>
        ) : error ? (
          <div className="sbl-panel rounded-3xl p-8 bg-rose-500/10 border-rose-400/35 text-center space-y-3 max-w-md mx-auto">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h3 className="text-base font-bold text-slate-900 dark:text-rose-200">Conexión con Biblioteca</h3>
            <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>
            <button 
              type="button"
              onClick={() => fetchFiles(currentFolderId)}
              className="mt-2 px-5 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition-colors cursor-pointer sbl-focus-ring"
            >
              Reintentar
            </button>
          </div>
        ) : filteredFiles.length === 0 ? (
          <div className="sbl-panel rounded-3xl p-16 border-dashed text-center space-y-3">
            <File className="w-10 h-10 text-slate-400 dark:text-slate-500 mx-auto" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Carpeta sin contenido</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">No se encontraron archivos en este directorio.</p>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Sección de Carpetas */}
            {folders.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest flex items-center gap-2 sbl-tabular">
                  <FileArchive className="w-3.5 h-3.5 text-sky-700 dark:text-[#fad02c]" /> 
                  Carpetas y Materias ({folders.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {folders.map((folder) => (
                    <div
                      key={folder.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleFolderClick(folder.id, folder.name)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleFolderClick(folder.id, folder.name);
                        }
                      }}
                      className="flex items-center gap-3.5 p-3.5 sbl-panel rounded-2xl transition-all group text-left cursor-pointer sbl-focus-ring"
                    >
                      <div className="p-2.5 sbl-card-inner rounded-xl group-hover:bg-[#0a3352] dark:group-hover:bg-[#fad02c] group-hover:text-white dark:group-hover:text-[#041423] transition-colors">
                        <FileArchive className="w-5 h-5 text-sky-800 dark:text-[#fad02c] group-hover:text-current" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">{folder.name}</h4>
                        <p className="text-[10px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider">Directorio</p>
                      </div>
                      {isStaff && (
                        <button 
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleDelete(folder.id, folder.name); }}
                          aria-label={`Eliminar carpeta ${folder.name}`}
                          className="p-1.5 text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sección de Archivos */}
            {actualFiles.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest flex items-center gap-2 sbl-tabular">
                  <FileText className="w-3.5 h-3.5 text-sky-700 dark:text-[#fad02c]" /> 
                  Documentos Disponibles ({actualFiles.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {actualFiles.map((file) => (
                    <div 
                      key={file.id}
                      className="group sbl-panel rounded-2xl p-4 transition-all flex flex-col justify-between"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="p-2.5 sbl-card-inner rounded-xl">
                          {getFileIcon(file.mimeType)}
                        </div>
                        
                        <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate" title={file.name}>
                            {file.name}
                          </h4>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium mt-0.5 sbl-tabular">
                            {formatSize(file.size)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-white/10 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenPdf && file.webViewLink) {
                              onOpenPdf(file.webViewLink, file.name);
                              if (user?.id && user?.full_name) {
                                logUserActivity(user.id, user.full_name, 'open_pdf', `Abrió archivo: ${file.name}`);
                              }
                            }
                          }}
                          className="flex-1 min-h-[38px] flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] rounded-xl text-xs font-black uppercase tracking-wider hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-colors cursor-pointer sbl-focus-ring"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Visualizar
                        </button>
                        <a
                          href={file.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (user?.id && user?.full_name) {
                              logUserActivity(user.id, user.full_name, 'download', `Descargó/Abrió en Drive: ${file.name}`);
                            }
                          }}
                          className="min-h-[38px] flex items-center justify-center gap-1.5 px-3.5 py-2 sbl-card-inner text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold hover:opacity-90 transition-colors sbl-focus-ring"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Drive
                        </a>
                        {isStaff && (
                          <button
                            type="button"
                            onClick={() => handleDelete(file.id, file.name)}
                            aria-label={`Eliminar ${file.name}`}
                            className="min-h-[38px] p-2 text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 rounded-xl transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      
      {/* Modales de Gestión (Solo Docentes) */}
      {showFolderModal && (
        <div 
          className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div 
            className="sbl-glass-strong rounded-3xl w-full max-w-md p-6 sm:p-8 shadow-2xl space-y-5 animate-scale-up"
          >
            <div className="flex justify-between items-center pb-3 border-b border-slate-200/70 dark:border-white/10">
              <h3 className="text-xl font-black text-slate-900 dark:text-white">Nueva Carpeta</h3>
              <button 
                type="button"
                onClick={() => setShowFolderModal(false)} 
                className="w-8 h-8 rounded-full sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer sbl-focus-ring"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Crea una categoría para organizar el material académico (ej: "Teología Sistemática", "Primer Ciclo").
            </p>
            
            <input 
              type="text" 
              placeholder="Nombre de la carpeta" 
              className="w-full p-3.5 sbl-input-glass rounded-xl font-bold text-slate-900 dark:text-white text-sm sbl-focus-ring"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              autoFocus
            />

            <div className="flex gap-3 pt-2">
              <button 
                type="button"
                onClick={() => setShowFolderModal(false)} 
                className="flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90 transition-colors cursor-pointer sbl-focus-ring"
              >
                Cancelar
              </button>
              <button 
                type="button"
                onClick={handleCreateFolder} 
                disabled={isCreatingFolder || !newFolderName.trim()}
                className="flex-1 py-3 bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] rounded-xl font-black text-xs uppercase tracking-wider hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-colors shadow-md disabled:opacity-50 flex items-center justify-center cursor-pointer sbl-focus-ring"
              >
                {isCreatingFolder ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Crear Carpeta'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showUploadModal && (
        <div 
          className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div 
            className="sbl-glass-strong rounded-3xl w-full max-w-md p-6 sm:p-8 shadow-2xl space-y-5 animate-scale-up"
          >
            <div className="flex justify-between items-center pb-3 border-b border-slate-200/70 dark:border-white/10">
              <h3 className="text-xl font-black text-slate-900 dark:text-white">Subir Archivo</h3>
              <button 
                type="button"
                onClick={() => setShowUploadModal(false)} 
                className="w-8 h-8 rounded-full sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer sbl-focus-ring"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              Ubicación destino: <span className="font-bold text-sky-800 dark:text-[#fad02c]">{breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length-1].name : 'Raíz'}</span>
            </p>
            
            <div className="sbl-card-inner border-2 border-dashed border-sky-400/40 rounded-2xl p-6 sm:p-8 text-center hover:border-sky-500 dark:hover:border-[#fad02c] transition-colors cursor-pointer relative">
              <input 
                type="file" 
                className="absolute inset-0 opacity-0 cursor-pointer" 
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
              <Upload className="w-8 h-8 text-sky-700 dark:text-[#fad02c] mx-auto mb-2" />
              <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">{selectedFile ? selectedFile.name : 'Haz clic para seleccionar archivo'}</p>
              <p className="text-[10px] text-slate-600 dark:text-slate-400 uppercase font-black mt-1">PDF, DOCX, XLSX, PPTX, ETC.</p>
            </div>

            <div className="flex gap-3 pt-2">
              <button 
                type="button"
                onClick={() => setShowUploadModal(false)} 
                className="flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90 transition-colors cursor-pointer sbl-focus-ring"
              >
                Cancelar
              </button>
              <button 
                type="button"
                onClick={handleUploadFile} 
                disabled={isUploading || !selectedFile}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-colors shadow-md disabled:opacity-50 flex items-center justify-center cursor-pointer sbl-focus-ring"
              >
                {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Confirmar y Subir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmación Eliminación Aurora Glass */}
      {pendingDeleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-[#020813]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={() => !deletingFileId && setPendingDeleteTarget(null)}
        >
          <div
            className="sbl-glass-strong rounded-3xl w-full max-w-sm p-6 sm:p-8 shadow-2xl space-y-5 text-center animate-scale-up border border-rose-500/30"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 bg-rose-500/15 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center mx-auto border border-rose-500/25">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">¿Eliminar archivo o carpeta?</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Está a punto de eliminar <strong className="text-slate-900 dark:text-white">"{pendingDeleteTarget.name}"</strong> de forma permanente. Esta acción no se puede deshacer.
              </p>
            </div>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                disabled={Boolean(deletingFileId)}
                onClick={() => setPendingDeleteTarget(null)}
                className="flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90 transition-colors cursor-pointer sbl-focus-ring disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(deletingFileId)}
                onClick={confirmDeleteTarget}
                className="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-colors shadow-md disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
              >
                {deletingFileId ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Library;
