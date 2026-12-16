import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  BookOpen,
  Search,
  Columns,
  RefreshCw,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  BookMarked,
  Bookmark,
  Highlighter,
  Copy,
  Check,
  Trash2,
  X,
  ArrowUpRight,
  NotebookPen,
  Cloud,
  Share2,
  CheckCircle2,
  ListChecks,
  ChevronDown,
  ChevronUp,
  Users,
} from 'lucide-react';
import AccessibilityControls from './AccessibilityControls';
import { authFetch } from '../services/authFetch';
import {
  parseApiJsonResponse,
  shouldUseDirectSupabaseFallback,
  formatApiFailureMessage,
  insertMessageDirectSupabase,
} from '../services/communityClientFallback';
import { ALL_MODULES_FLAT } from '../constants';
import {
  BibleReadingProgressItem,
  BibleStudyNoteRecord,
  HighlightToneType,
  UserProfile,
  TabType,
} from '../types';
import { useSiteCmsConfig } from '../services/settingsService';
import {
  getReadingPlanForModule,
  MODULE_READING_PLANS,
  ModuleReadingPlan,
  ReadingPlanChapter,
} from '../services/readingPlanService';

interface BibleSectionProps {
  user?: UserProfile | null;
  currentModuleName?: string | null;
  initialChapterId?: string | null;
  onClearInitialChapter?: () => void;
}

// --- INTERFACES ---
interface BibleVersion {
  id: string;
  abbreviation: string;
  abbreviationLocal?: string;
  name: string;
  nameLocal?: string;
  language: string;
  description?: string;
  copyright?: string;
}

interface BibleChapterItem {
  id: string;
  number: string;
}

interface BibleBook {
  id: string;
  name: string;
  abbreviation: string;
  chapters: BibleChapterItem[];
}

interface BibleChapterData {
  id: string;
  reference: string;
  content: string;
  verseCount: number;
  copyright: string;
  next: { id: string; number: string } | null;
  previous: { id: string; number: string } | null;
}

interface SearchVerse {
  id: string;
  bookId: string;
  chapterId: string;
  reference: string;
  text: string;
}

interface SearchPassage {
  id: string;
  bookId: string;
  chapterId: string;
  reference: string;
  content: string;
  verseCount: number;
}

interface SearchResponse {
  query: string;
  total: number;
  verseCount: number;
  limit: number;
  offset: number;
  verses: SearchVerse[];
  passages: SearchPassage[];
}

interface ApiErrorState {
  code?: string;
  message: string;
  isKeyMissing?: boolean;
  isQuotaExceeded?: boolean;
}

type HighlightTone = HighlightToneType;

interface SavedStudyVerse {
  key: string;
  chapterId: string;
  bookId: string;
  versionId: string;
  versionLabel: string;
  reference: string;
  verseNum: string;
  text: string;
  highlight?: HighlightTone;
  bookmarked?: boolean;
  note?: string;
  moduleTag?: string;
  updatedAt: string;
}

interface ParsedVerseSegment {
  verseNum: string | null;
  text: string;
}

const BIBLE_STUDY_STORAGE_KEY = 'sbl_bible_study_v1';

const HIGHLIGHT_CLASSES: Record<HighlightTone, string> = {
  gold: 'bg-amber-300/40 dark:bg-amber-400/25 text-slate-900 dark:text-amber-50 rounded-md px-1 box-decoration-clone',
  cyan: 'bg-sky-300/40 dark:bg-cyan-400/25 text-slate-900 dark:text-cyan-50 rounded-md px-1 box-decoration-clone',
  emerald: 'bg-emerald-300/40 dark:bg-emerald-400/25 text-slate-900 dark:text-emerald-50 rounded-md px-1 box-decoration-clone',
  rose: 'bg-rose-300/40 dark:bg-rose-400/25 text-slate-900 dark:text-rose-50 rounded-md px-1 box-decoration-clone',
};

const HIGHLIGHT_DOTS: { tone: HighlightTone; label: string; swatch: string }[] = [
  { tone: 'gold', label: 'Dorado', swatch: 'bg-amber-400 border-amber-500' },
  { tone: 'cyan', label: 'Celeste', swatch: 'bg-sky-400 border-sky-500' },
  { tone: 'emerald', label: 'Verde', swatch: 'bg-emerald-400 border-emerald-500' },
  { tone: 'rose', label: 'Rosa', swatch: 'bg-rose-400 border-rose-500' },
];

function loadBibleStudyRecords(): Record<string, SavedStudyVerse> {
  try {
    const raw = localStorage.getItem(BIBLE_STUDY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function fromCloudRow(row: BibleStudyNoteRecord): SavedStudyVerse {
  return {
    key: row.verse_key,
    chapterId: row.chapter_id,
    bookId: row.book_id,
    versionId: row.version_id,
    versionLabel: row.version_label,
    reference: row.reference,
    verseNum: row.verse_num,
    text: row.verse_text,
    highlight: row.highlight || undefined,
    bookmarked: Boolean(row.bookmarked),
    note: row.note || '',
    moduleTag: row.module_tag || undefined,
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function toCloudPayload(rec: SavedStudyVerse) {
  return {
    verse_key: rec.key,
    book_id: rec.bookId || rec.chapterId.split('.')[0] || '',
    chapter_id: rec.chapterId,
    version_id: rec.versionId,
    version_label: rec.versionLabel,
    reference: rec.reference,
    verse_num: rec.verseNum,
    verse_text: rec.text,
    highlight: rec.highlight || null,
    bookmarked: Boolean(rec.bookmarked),
    note: rec.note || '',
    module_tag: rec.moduleTag || null,
  };
}

function parseBibleVerses(rawContent: string): ParsedVerseSegment[] {
  const regex = /\[(\d+(?:-\d+)?)\]/g;
  const segments: ParsedVerseSegment[] = [];
  let lastIndex = 0;
  let currentVerseNum: string | null = null;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(rawContent)) !== null) {
    const chunk = rawContent.slice(lastIndex, match.index);
    if (chunk.length > 0) {
      segments.push({ verseNum: currentVerseNum, text: chunk });
    }
    currentVerseNum = match[1];
    lastIndex = match.index + match[0].length;
  }

  const tail = rawContent.slice(lastIndex);
  if (tail.length > 0 || segments.length === 0) {
    segments.push({ verseNum: currentVerseNum, text: tail });
  }

  return segments;
}

function fixPresentationText(str: string | undefined | null): string {
  if (!str) return '';
  return str
    .replace(/\bPalabla\b/gi, 'Palabra')
    .replace(/\bNuevo Contracto\b/gi, 'Nuevo Testamento');
}

function buildVersionLabelsMap(list: BibleVersion[]): Record<string, string> {
  const map: Record<string, string> = {};
  if (!list || list.length === 0) return map;

  const items = list.map((v) => {
    const abbr = v.abbreviationLocal || v.abbreviation || '';
    const name = v.nameLocal || v.name || '';
    const raw = abbr ? `${abbr} — ${name}` : name;
    const clean = fixPresentationText(raw).trim() || v.id;
    return { id: v.id, clean };
  });

  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const existing = groups.get(item.clean) || [];
    existing.push(item);
    groups.set(item.clean, existing);
  }

  groups.forEach((groupItems, cleanLabel) => {
    if (groupItems.length === 1) {
      map[groupItems[0].id] = cleanLabel;
    } else {
      const sorted = [...groupItems].sort((a, b) => a.id.localeCompare(b.id));
      sorted.forEach((item, index) => {
        map[item.id] = `${cleanLabel} (Edición ${index + 1})`;
      });
    }
  });

  return map;
}

interface ClientCacheItem<T> {
  data: T;
  timestamp: number;
}

const clientSessionCache = new Map<string, ClientCacheItem<any>>();
const CLIENT_CACHE_TTL_MS = 10 * 60 * 1000;

function getFromClientCache<T>(key: string): T | null {
  const item = clientSessionCache.get(key);
  if (!item) return null;
  if (Date.now() - item.timestamp > CLIENT_CACHE_TTL_MS) {
    clientSessionCache.delete(key);
    return null;
  }
  return item.data;
}

function setToClientCache<T>(key: string, data: T): void {
  clientSessionCache.set(key, { data, timestamp: Date.now() });
}

const findPreferredVersion = (list: BibleVersion[]): string => {
  if (list.length === 0) return '';
  const normalize = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const targetAbbreviations = ['LBLA', 'NVI', 'RVR1960', 'RVR60', 'RVR1909'];

  for (const target of targetAbbreviations) {
    const match = list.find(
      (v) =>
        normalize(v.abbreviation).includes(target) ||
        normalize(v.id).includes(target) ||
        normalize(v.name).includes(target)
    );
    if (match) return match.id;
  }

  return list[0].id;
};

const BibleSection: React.FC<BibleSectionProps> = ({
  user,
  currentModuleName,
  initialChapterId,
  onClearInitialChapter,
}) => {
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.BIBLE];
  const isStaff = user?.role === 'teacher' || user?.role === 'admin';
  const studentYear = Math.min(6, Math.max(1, Number(user?.current_group_level || user?.year_level || 1)));

  // --- ESTADOS DE DATOS ---
  const [versions, setVersions] = useState<BibleVersion[]>([]);
  const [books, setBooks] = useState<BibleBook[]>([]);
  const [secondaryBooks, setSecondaryBooks] = useState<BibleBook[]>([]);

  // --- ESTADOS DE SELECCIÓN ---
  const [viewMode, setViewMode] = useState<'reading' | 'parallel' | 'search'>('reading');
  const [selectedVersion, setSelectedVersion] = useState<string>('');
  const [secondaryVersion, setSecondaryVersion] = useState<string>('');
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [selectedChapterId, setSelectedChapterId] = useState<string>('');

  // --- CONTENIDO BÍBLICO ---
  const [chapterData, setChapterData] = useState<BibleChapterData | null>(null);
  const [secondaryChapterData, setSecondaryChapterData] = useState<BibleChapterData | null>(null);

  // --- ESTADOS BUSCADOR ---
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResponse | null>(null);
  const [searchOffset, setSearchOffset] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // --- ESTADOS DE ERRORES Y CARGA ---
  const [isLoadingVersions, setIsLoadingVersions] = useState<boolean>(true);
  const [isLoadingBooks, setIsLoadingBooks] = useState<boolean>(false);
  const [isLoadingText, setIsLoadingText] = useState<boolean>(false);
  const [isLoadingSecondary, setIsLoadingSecondary] = useState<boolean>(false);
  const [versionError, setVersionError] = useState<ApiErrorState | null>(null);
  const [chapterError, setChapterError] = useState<string | null>(null);
  const [secondaryError, setSecondaryError] = useState<string | null>(null);

  // Controller refs
  const versionsAbortRef = useRef<AbortController | null>(null);
  const booksAbortRef = useRef<AbortController | null>(null);
  const chapterAbortRef = useRef<AbortController | null>(null);
  const secondaryAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  // --- CUADERNO EXEGÉTICO EN LA NUBE ---
  const [studyRecords, setStudyRecords] = useState<Record<string, SavedStudyVerse>>(() => loadBibleStudyRecords());
  const [cloudStatus, setCloudStatus] = useState<'idle' | 'syncing' | 'synced' | 'offline'>('idle');
  const [selectedVerse, setSelectedVerse] = useState<{ key: string; verseNum: string; text: string } | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [noteModuleDraft, setNoteModuleDraft] = useState<string>(currentModuleName || '');
  const [showNoteEditor, setShowNoteEditor] = useState<boolean>(false);
  const [showShareModal, setShowShareModal] = useState<boolean>(false);
  const [shareChannel, setShareChannel] = useState<string>(isStaff ? 'general' : `year_${studentYear}`);
  const [shareComment, setShareComment] = useState<string>('');
  const [isSharingToChat, setIsSharingToChat] = useState<boolean>(false);
  const [shareToast, setShareToast] = useState<string | null>(null);

  const [showStudyDrawer, setShowStudyDrawer] = useState<boolean>(false);
  const [studyFilter, setStudyFilter] = useState<'all' | 'notes' | 'bookmarks' | 'highlights'>('all');
  const [studyModuleFilter, setStudyModuleFilter] = useState<string>('all');
  const [studySearch, setStudySearch] = useState<string>('');
  const [copiedCitationKey, setCopiedCitationKey] = useState<string | null>(null);
  const [focusedVerseKey, setFocusedVerseKey] = useState<string | null>(null);

  // --- PLAN DE LECTURA BÍBLICA LIGADO AL MÓDULO EN CURSO ---
  const defaultReadingPlan = useMemo(
    () => getReadingPlanForModule(currentModuleName, user?.current_group_level || user?.year_level || 1),
    [currentModuleName, user?.current_group_level, user?.year_level]
  );
  const [selectedPlanId, setSelectedPlanId] = useState<string>(defaultReadingPlan.id);
  const [showReadingPlanPanel, setShowReadingPlanPanel] = useState<boolean>(true);
  const [readingCompletedMap, setReadingCompletedMap] = useState<Record<string, BibleReadingProgressItem>>({});
  const [cohortLearnersByPlan, setCohortLearnersByPlan] = useState<Record<string, number>>({});
  const [togglingReadingChapterId, setTogglingReadingChapterId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPlanId(defaultReadingPlan.id);
  }, [defaultReadingPlan.id]);

  const activeReadingPlan: ModuleReadingPlan = useMemo(
    () => MODULE_READING_PLANS.find((p) => p.id === selectedPlanId) || defaultReadingPlan,
    [selectedPlanId, defaultReadingPlan]
  );

  // Persistir respaldo local rápido
  useEffect(() => {
    try {
      localStorage.setItem(BIBLE_STUDY_STORAGE_KEY, JSON.stringify(studyRecords));
    } catch {
      // Ignorar errores de cuota
    }
  }, [studyRecords]);

  // Cargar Cuaderno Exegético desde la nube + sincronizar notas locales heredadas
  useEffect(() => {
    let active = true;
    const syncCloudNotebook = async () => {
      setCloudStatus('syncing');
      try {
        const res = await authFetch('/api/bible-notes');
        if (!res.ok) {
          if (active) setCloudStatus('offline');
          return;
        }
        const data = await res.json();
        const cloudRows: BibleStudyNoteRecord[] = Array.isArray(data.notes) ? data.notes : [];
        const cloudMap: Record<string, SavedStudyVerse> = {};
        for (const r of cloudRows) {
          if (r.verse_key) cloudMap[r.verse_key] = fromCloudRow(r);
        }

        // Migrar registros locales que aún no existían en la nube
        const localMap = loadBibleStudyRecords();
        const toUpload: SavedStudyVerse[] = [];
        for (const [k, localRec] of Object.entries(localMap)) {
          if (!cloudMap[k] && (localRec.highlight || localRec.bookmarked || localRec.note)) {
            cloudMap[k] = localRec;
            toUpload.push(localRec);
          }
        }

        if (toUpload.length > 0) {
          await authFetch('/api/bible-notes/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: toUpload.map(toCloudPayload) }),
          });
        }

        if (active) {
          setStudyRecords(cloudMap);
          setCloudStatus('synced');
        }
      } catch {
        if (active) setCloudStatus('offline');
      }
    };

    const loadReadingProgress = async () => {
      try {
        const res = await authFetch('/api/reading-plan/progress');
        if (!res.ok) return;
        const data = await res.json();
        const completed: BibleReadingProgressItem[] = Array.isArray(data.completed) ? data.completed : [];
        const map: Record<string, BibleReadingProgressItem> = {};
        for (const item of completed) {
          map[`${item.plan_id}:${item.chapter_id}`] = item;
        }
        const learners: Record<string, number> = {};
        if (data.cohortStatsByPlan && typeof data.cohortStatsByPlan === 'object') {
          for (const [pId, stat] of Object.entries<any>(data.cohortStatsByPlan)) {
            learners[pId] = Number(stat?.learnersCount || 0);
          }
        }
        if (active) {
          setReadingCompletedMap(map);
          setCohortLearnersByPlan(learners);
        }
      } catch {
        // Silencioso
      }
    };

    if (user?.id) {
      syncCloudNotebook();
      loadReadingProgress();
    }
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Sincronizar borrador al seleccionar un versículo
  useEffect(() => {
    if (!selectedVerse) {
      setShowNoteEditor(false);
      setShowShareModal(false);
      return;
    }
    const existing = studyRecords[selectedVerse.key];
    setNoteDraft(existing?.note || '');
    setNoteModuleDraft(existing?.moduleTag || currentModuleName || '');
    setShowShareModal(false);
  }, [selectedVerse?.key]);

  useEffect(() => {
    setSelectedVerse(null);
  }, [selectedChapterId, selectedVersion]);

  useEffect(() => {
    if (!focusedVerseKey || !chapterData || viewMode !== 'reading') return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`bible-verse-${focusedVerseKey}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      window.setTimeout(() => {
        setFocusedVerseKey((curr) => (curr === focusedVerseKey ? null : curr));
      }, 2200);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusedVerseKey, chapterData, viewMode]);

  const versionLabelsMap = useMemo(() => buildVersionLabelsMap(versions), [versions]);
  const getVersionLabel = useCallback((id: string): string => versionLabelsMap[id] || id, [versionLabelsMap]);

  // 1. CARGA DE VERSIONES
  const fetchVersions = useCallback(async () => {
    if (versionsAbortRef.current) versionsAbortRef.current.abort();
    const controller = new AbortController();
    versionsAbortRef.current = controller;

    setIsLoadingVersions(true);
    setVersionError(null);

    const cacheKey = 'versions:spa';
    const cached = getFromClientCache<BibleVersion[]>(cacheKey);
    if (cached) {
      setVersions(cached);
      const pref = findPreferredVersion(cached);
      setSelectedVersion(pref);
      const sec = cached.find((v) => v.id !== pref)?.id || pref;
      setSecondaryVersion(sec);
      setIsLoadingVersions(false);
      return;
    }

    try {
      const res = await fetch('/api/bible/versions', { signal: controller.signal });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw {
          code: data.error || 'ERROR',
          message: data.message || 'Error al conectar con el servidor de la Biblia.',
          isKeyMissing: data.error === 'KEY_MISSING' || res.status === 503,
          isQuotaExceeded: data.error === 'QUOTA_EXCEEDED' || res.status === 429,
        } as ApiErrorState;
      }

      const list: BibleVersion[] = data.versions || [];
      if (list.length === 0) {
        throw {
          code: 'NO_VERSIONS',
          message: 'No hay versiones bíblicas en español disponibles con la clave actual.',
        } as ApiErrorState;
      }

      setToClientCache(cacheKey, list);
      setVersions(list);

      const initialMain = findPreferredVersion(list);
      setSelectedVersion(initialMain);

      const initialSec = list.find((v) => v.id !== initialMain)?.id || initialMain;
      setSecondaryVersion(initialSec);
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      console.error('Error cargando versiones:', err);
      setVersionError({
        code: err.code || 'ERROR',
        message: err.message || 'Ocurrió un error inesperado al consultar las versiones bíblicas.',
        isKeyMissing: Boolean(err.isKeyMissing),
        isQuotaExceeded: Boolean(err.isQuotaExceeded),
      });
    } finally {
      setIsLoadingVersions(false);
    }
  }, []);

  useEffect(() => {
    fetchVersions();
  }, [fetchVersions]);

  // Navegar a un capítulo específico (soporta códigos USFM como ROM.8)
  const navigateToChapter = useCallback(
    (targetChapterId: string, preferredBookId?: string, loadedBooksOverride?: BibleBook[]) => {
      const list = loadedBooksOverride || books;
      if (!targetChapterId || list.length === 0) return false;
      const [bookFromChap, numFromChap] = targetChapterId.split('.');
      const targetBookCode = (preferredBookId || bookFromChap || '').toUpperCase();

      let book = list.find((b) => b.id.toUpperCase() === targetBookCode || b.abbreviation.toUpperCase() === targetBookCode);
      if (!book) {
        book = list.find((b) => b.chapters.some((c) => c.id.toUpperCase() === targetChapterId.toUpperCase()));
      }
      if (!book) return false;

      const chap =
        book.chapters.find((c) => c.id.toUpperCase() === targetChapterId.toUpperCase()) ||
        book.chapters.find((c) => c.number === numFromChap) ||
        book.chapters[0];

      if (!chap) return false;
      setSelectedBookId(book.id);
      setSelectedChapterId(chap.id);
      setViewMode('reading');
      return true;
    },
    [books]
  );

  // 2. CARGA DE LIBROS DE LA VERSIÓN PRINCIPAL
  useEffect(() => {
    if (!selectedVersion) return;

    if (booksAbortRef.current) booksAbortRef.current.abort();
    const controller = new AbortController();
    booksAbortRef.current = controller;

    setIsLoadingBooks(true);
    setChapterError(null);

    const cacheKey = `books:${selectedVersion}`;
    const cached = getFromClientCache<BibleBook[]>(cacheKey);

    const applyBooks = (loadedBooks: BibleBook[]) => {
      setBooks(loadedBooks);
      setIsLoadingBooks(false);

      if (loadedBooks.length > 0) {
        if (initialChapterId && navigateToChapter(initialChapterId, undefined, loadedBooks)) {
          onClearInitialChapter?.();
          return;
        }

        let targetBook = loadedBooks.find((b) => b.id === selectedBookId);
        if (!targetBook) {
          targetBook = loadedBooks[0];
          setSelectedBookId(targetBook.id);
        }

        if (targetBook.chapters.length > 0) {
          const targetChapter = targetBook.chapters.find((c) => c.id === selectedChapterId);
          if (!targetChapter) {
            setSelectedChapterId(targetBook.chapters[0].id);
          }
        } else {
          setSelectedChapterId('');
        }
      }
    };

    if (cached) {
      applyBooks(cached);
      return;
    }

    const fetchBooks = async () => {
      try {
        const res = await fetch(`/api/bible/books?bibleId=${encodeURIComponent(selectedVersion)}`, {
          signal: controller.signal,
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(data.message || 'Error al cargar libros de la Biblia.');
        }

        const list: BibleBook[] = data.books || [];
        setToClientCache(cacheKey, list);
        applyBooks(list);
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.error('Error cargando libros:', err);
        setChapterError(err.message || 'Error al obtener el índice de libros.');
        setIsLoadingBooks(false);
      }
    };

    fetchBooks();
  }, [selectedVersion]);

  useEffect(() => {
    if (initialChapterId && books.length > 0) {
      if (navigateToChapter(initialChapterId)) {
        onClearInitialChapter?.();
      }
    }
  }, [initialChapterId, books, navigateToChapter, onClearInitialChapter]);

  // 3. LIBROS VERSIÓN SECUNDARIA
  useEffect(() => {
    if (viewMode !== 'parallel' || !secondaryVersion) return;

    const cacheKey = `books:${secondaryVersion}`;
    const cached = getFromClientCache<BibleBook[]>(cacheKey);
    if (cached) {
      setSecondaryBooks(cached);
      return;
    }

    const controller = new AbortController();
    const fetchSecondaryBooks = async () => {
      try {
        const res = await fetch(`/api/bible/books?bibleId=${encodeURIComponent(secondaryVersion)}`, {
          signal: controller.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return;
        const list: BibleBook[] = data.books || [];
        setToClientCache(cacheKey, list);
        setSecondaryBooks(list);
      } catch (err: any) {
        if (err.name === 'AbortError') return;
      }
    };
    fetchSecondaryBooks();
    return () => controller.abort();
  }, [viewMode, secondaryVersion]);

  // 4. CAPÍTULO PRINCIPAL
  useEffect(() => {
    if (!selectedVersion || !selectedChapterId || viewMode === 'search') return;

    if (chapterAbortRef.current) chapterAbortRef.current.abort();
    const controller = new AbortController();
    chapterAbortRef.current = controller;

    setIsLoadingText(true);
    setChapterError(null);

    const cacheKey = `chapter:${selectedVersion}:${selectedChapterId}`;
    const cached = getFromClientCache<BibleChapterData>(cacheKey);
    if (cached) {
      setChapterData(cached);
      setIsLoadingText(false);
      return;
    }

    const fetchChapter = async () => {
      try {
        const res = await fetch(
          `/api/bible/chapter?bibleId=${encodeURIComponent(selectedVersion)}&chapterId=${encodeURIComponent(selectedChapterId)}`,
          { signal: controller.signal }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || 'Error al obtener el contenido del capítulo.');
        }
        setToClientCache(cacheKey, data as BibleChapterData);
        setChapterData(data as BibleChapterData);
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.error('Error cargando capítulo:', err);
        setChapterError(err.message || 'No se pudo cargar el pasaje seleccionado.');
      } finally {
        setIsLoadingText(false);
      }
    };
    fetchChapter();
  }, [selectedVersion, selectedChapterId, viewMode]);

  // 5. CAPÍTULO PARALELO
  useEffect(() => {
    if (viewMode !== 'parallel' || !secondaryVersion || !selectedBookId || !selectedChapterId) {
      setSecondaryChapterData(null);
      setSecondaryError(null);
      return;
    }

    if (secondaryAbortRef.current) secondaryAbortRef.current.abort();
    const controller = new AbortController();
    secondaryAbortRef.current = controller;

    setIsLoadingSecondary(true);
    setSecondaryError(null);

    const currentBook = books.find((b) => b.id === selectedBookId);
    const currentChapter = currentBook?.chapters.find((c) => c.id === selectedChapterId);
    const chapterNumber = currentChapter?.number || '1';

    const secBook = secondaryBooks.find(
      (b) => b.id === selectedBookId || b.name.toLowerCase() === currentBook?.name.toLowerCase()
    );
    const secChapter = secBook?.chapters.find((c) => c.number === chapterNumber);

    if (!secBook || !secChapter) {
      setSecondaryChapterData(null);
      setSecondaryError('Esta versión secundaria no dispone de este libro o capítulo.');
      setIsLoadingSecondary(false);
      return;
    }

    const cacheKey = `chapter:${secondaryVersion}:${secChapter.id}`;
    const cached = getFromClientCache<BibleChapterData>(cacheKey);
    if (cached) {
      setSecondaryChapterData(cached);
      setIsLoadingSecondary(false);
      return;
    }

    const fetchSecondaryChapter = async () => {
      try {
        const res = await fetch(
          `/api/bible/chapter?bibleId=${encodeURIComponent(secondaryVersion)}&chapterId=${encodeURIComponent(secChapter.id)}`,
          { signal: controller.signal }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || 'Error al obtener versión paralela.');
        }
        setToClientCache(cacheKey, data as BibleChapterData);
        setSecondaryChapterData(data as BibleChapterData);
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        setSecondaryError(err.message || 'No se pudo obtener el texto en la versión paralela.');
      } finally {
        setIsLoadingSecondary(false);
      }
    };
    fetchSecondaryChapter();
  }, [viewMode, secondaryVersion, selectedBookId, selectedChapterId, books, secondaryBooks]);

  // 6. BÚSQUEDA
  const executeSearch = useCallback(
    async (offsetToUse: number) => {
      const queryToUse = searchQuery.trim();
      if (queryToUse.length < 3) {
        setSearchError('Por favor ingresa al menos 3 caracteres para buscar.');
        return;
      }

      if (searchAbortRef.current) searchAbortRef.current.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setIsSearching(true);
      setSearchError(null);

      const cacheKey = `search:${selectedVersion}:${queryToUse}:${offsetToUse}`;
      const cached = getFromClientCache<SearchResponse>(cacheKey);
      if (cached) {
        setSearchResults(cached);
        setSearchOffset(offsetToUse);
        setIsSearching(false);
        return;
      }

      try {
        const res = await fetch(
          `/api/bible/search?bibleId=${encodeURIComponent(selectedVersion)}&query=${encodeURIComponent(queryToUse)}&limit=20&offset=${offsetToUse}`,
          { signal: controller.signal }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || 'Error al ejecutar la búsqueda bíblica.');
        }
        const resData = data as SearchResponse;
        setToClientCache(cacheKey, resData);
        setSearchResults(resData);
        setSearchOffset(offsetToUse);
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        setSearchError(err.message || 'Ocurrió un error al procesar la búsqueda.');
      } finally {
        setIsSearching(false);
      }
    },
    [searchQuery, selectedVersion]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(0);
  };

  const handleOpenSearchResult = (chapterId: string, targetBookId?: string) => {
    if (!chapterId && !targetBookId) return;
    if (!navigateToChapter(chapterId, targetBookId)) {
      if (targetBookId) setSelectedBookId(targetBookId);
      if (chapterId) setSelectedChapterId(chapterId);
      setViewMode('reading');
    }
  };

  const currentBook = books.find((b) => b.id === selectedBookId) || books[0];
  const currentChaptersList = currentBook?.chapters || [];

  const parsedChapterVerses = useMemo(() => {
    if (!chapterData?.content) return [];
    return parseBibleVerses(fixPresentationText(chapterData.content));
  }, [chapterData]);

  const savedStudyList = useMemo(() => {
    const q = studySearch.trim().toLowerCase();
    return Object.values(studyRecords)
      .filter((r) => Boolean(r.bookmarked || r.highlight || (r.note && r.note.trim().length > 0)))
      .filter((r) => {
        if (studyFilter === 'notes') return Boolean(r.note && r.note.trim().length > 0);
        if (studyFilter === 'bookmarks') return Boolean(r.bookmarked);
        if (studyFilter === 'highlights') return Boolean(r.highlight);
        return true;
      })
      .filter((r) => studyModuleFilter === 'all' || (r.moduleTag || '') === studyModuleFilter)
      .filter((r) => {
        if (!q) return true;
        return (
          r.reference.toLowerCase().includes(q) ||
          r.text.toLowerCase().includes(q) ||
          (r.note || '').toLowerCase().includes(q) ||
          (r.moduleTag || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [studyRecords, studyFilter, studyModuleFilter, studySearch]);

  const totalStudyCount = useMemo(
    () =>
      Object.values(studyRecords).filter((r) =>
        Boolean(r.bookmarked || r.highlight || (r.note && r.note.trim().length > 0))
      ).length,
    [studyRecords]
  );

  const persistStudyRecordCloud = async (nextRecord: SavedStudyVerse | null, key: string) => {
    if (!user?.id) return;
    setCloudStatus('syncing');
    try {
      if (!nextRecord) {
        const res = await authFetch(`/api/bible-notes/${encodeURIComponent(key)}`, {
          method: 'DELETE',
        });
        setCloudStatus(res.ok ? 'synced' : 'offline');
      } else {
        const res = await authFetch('/api/bible-notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(toCloudPayload(nextRecord)),
        });
        setCloudStatus(res.ok ? 'synced' : 'offline');
      }
    } catch {
      setCloudStatus('offline');
    }
  };

  const upsertStudyVerse = (
    verseNum: string,
    text: string,
    patch: { highlight?: HighlightTone | null; bookmarked?: boolean; note?: string; moduleTag?: string | null }
  ) => {
    if (!chapterData || !selectedChapterId) return;
    const key = `${selectedChapterId}:${verseNum}`;
    const versionShort = getVersionLabel(selectedVersion).split(' — ')[0] || getVersionLabel(selectedVersion);

    let resultRecord: SavedStudyVerse | null = null;
    setStudyRecords((prev) => {
      const existing = prev[key];
      const nextHighlight = patch.highlight === null ? undefined : patch.highlight ?? existing?.highlight;
      const nextBookmarked = patch.bookmarked !== undefined ? patch.bookmarked : Boolean(existing?.bookmarked);
      const nextNote = patch.note !== undefined ? patch.note : existing?.note || '';
      const nextModuleTag =
        patch.moduleTag === null ? undefined : patch.moduleTag ?? existing?.moduleTag;
      const next = { ...prev };

      if (!nextHighlight && !nextBookmarked && !nextNote.trim()) {
        delete next[key];
        resultRecord = null;
        return next;
      }

      resultRecord = {
        key,
        chapterId: selectedChapterId,
        bookId: selectedBookId,
        versionId: selectedVersion,
        versionLabel: versionShort,
        reference: `${fixPresentationText(chapterData.reference)}:${verseNum}`,
        verseNum,
        text: text.replace(/\s+/g, ' ').trim(),
        highlight: nextHighlight,
        bookmarked: nextBookmarked,
        note: nextNote,
        moduleTag: nextModuleTag,
        updatedAt: new Date().toISOString(),
      };
      next[key] = resultRecord;
      return next;
    });

    // Sincronización en la nube asíncrona
    window.setTimeout(() => {
      persistStudyRecordCloud(resultRecord, key);
    }, 0);
  };

  const handleSaveVerseNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVerse) return;
    upsertStudyVerse(selectedVerse.verseNum, selectedVerse.text, {
      note: noteDraft.trim(),
      moduleTag: noteModuleDraft.trim() || null,
    });
    setShowNoteEditor(false);
    setShareToast('Nota exegética guardada en tu cuaderno en la nube.');
    window.setTimeout(() => setShareToast(null), 2600);
  };

  const handleShareVerseToChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVerse || !chapterData || isSharingToChat) return;
    setIsSharingToChat(true);
    try {
      const cleanText = selectedVerse.text.replace(/\s+/g, ' ').trim();
      const versionShort = getVersionLabel(selectedVersion).split(' — ')[0] || getVersionLabel(selectedVersion);
      const refLabel = `${fixPresentationText(chapterData.reference)}:${selectedVerse.verseNum}`;
      const existingNote = studyRecords[selectedVerse.key]?.note?.trim();
      const commentLine = shareComment.trim() || existingNote || '';
      const messageBody = [
        `📖 «${cleanText}» — ${refLabel} (${versionShort})`,
        commentLine ? `\nReflexión: ${commentLine}` : '',
      ]
        .join('')
        .trim();

      const sharePayload = {
        channel_key: shareChannel,
        category: shareChannel === 'prayer' ? 'prayer' : 'reflection',
        module_name: noteModuleDraft || currentModuleName || '',
        content: messageBody,
      };
      let res: Response | null = null;
      let parsed: { data: any; rawText: string; isJson: boolean } = {
        data: {},
        rawText: '',
        isJson: false,
      };
      try {
        res = await authFetch('/api/community/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sharePayload),
        });
        parsed = await parseApiJsonResponse(res);
      } catch {
        res = null;
      }

      if (res && res.ok && parsed.isJson && parsed.data?.success) {
        // Publicado vía servidor
      } else if (
        user &&
        shouldUseDirectSupabaseFallback(res, parsed.data, parsed.isJson, parsed.rawText)
      ) {
        await insertMessageDirectSupabase(user, sharePayload);
      } else {
        throw new Error(
          formatApiFailureMessage(res, parsed.data, 'No se pudo compartir en el chat.')
        );
      }
      setShowShareModal(false);
      setShareComment('');
      setShareToast('Pasaje compartido en el Chat SBL.');
      window.setTimeout(() => setShareToast(null), 2800);
    } catch (err: any) {
      setShareToast(err?.message || 'Error al compartir el pasaje.');
      window.setTimeout(() => setShareToast(null), 3200);
    } finally {
      setIsSharingToChat(false);
    }
  };

  const handleCopyVerseCitation = async (verseNum: string, text: string, key: string) => {
    const cleanText = text.replace(/\s+/g, ' ').trim();
    const versionShort = getVersionLabel(selectedVersion).split(' — ')[0] || getVersionLabel(selectedVersion);
    const refLabel = chapterData?.reference ? `${fixPresentationText(chapterData.reference)}:${verseNum}` : `v.${verseNum}`;
    const formatted = `«${cleanText}» — ${refLabel} (${versionShort})`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedCitationKey(key);
      window.setTimeout(() => {
        setCopiedCitationKey((curr) => (curr === key ? null : curr));
      }, 2200);
    } catch {
      // Ignorar si restringido
    }
  };

  const handleJumpToStudyRecord = (record: SavedStudyVerse) => {
    if (record.versionId && versions.some((v) => v.id === record.versionId)) {
      setSelectedVersion(record.versionId);
    }
    if (record.bookId) setSelectedBookId(record.bookId);
    if (record.chapterId) setSelectedChapterId(record.chapterId);
    setViewMode('reading');
    setFocusedVerseKey(record.key);
    setShowStudyDrawer(false);
  };

  // --- Lógica de Plan de Lectura Bíblica del Módulo ---
  const normalizedSelectedChapterId = selectedChapterId.toUpperCase();
  const activePlanCompletedCount = useMemo(
    () =>
      activeReadingPlan.chapters.filter((ch) =>
        Boolean(readingCompletedMap[`${activeReadingPlan.id}:${ch.chapterId}`])
      ).length,
    [activeReadingPlan, readingCompletedMap]
  );
  const activePlanPct =
    activeReadingPlan.chapters.length > 0
      ? Math.round((activePlanCompletedCount / activeReadingPlan.chapters.length) * 100)
      : 0;
  const nextUnreadPlanChapter = useMemo(
    () =>
      activeReadingPlan.chapters.find(
        (ch) => !readingCompletedMap[`${activeReadingPlan.id}:${ch.chapterId}`]
      ) || null,
    [activeReadingPlan, readingCompletedMap]
  );
  const currentReadingPlanChapter: ReadingPlanChapter | undefined = useMemo(
    () =>
      activeReadingPlan.chapters.find(
        (ch) => ch.chapterId.toUpperCase() === normalizedSelectedChapterId
      ),
    [activeReadingPlan, normalizedSelectedChapterId]
  );

  const toggleReadingPlanChapter = async (chap: ReadingPlanChapter) => {
    const mapKey = `${activeReadingPlan.id}:${chap.chapterId}`;
    const alreadyDone = Boolean(readingCompletedMap[mapKey]);
    setTogglingReadingChapterId(chap.chapterId);
    try {
      if (alreadyDone) {
        const res = await authFetch(
          `/api/reading-plan/progress?planId=${encodeURIComponent(activeReadingPlan.id)}&chapterId=${encodeURIComponent(chap.chapterId)}`,
          { method: 'DELETE' }
        );
        if (res.ok) {
          setReadingCompletedMap((prev) => {
            const next = { ...prev };
            delete next[mapKey];
            return next;
          });
        }
      } else {
        const res = await authFetch('/api/reading-plan/progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            plan_id: activeReadingPlan.id,
            module_name: activeReadingPlan.moduleName,
            book_id: chap.bookId,
            chapter_id: chap.chapterId,
            chapter_ref: chap.label,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.item) {
          setReadingCompletedMap((prev) => ({
            ...prev,
            [mapKey]: data.item,
          }));
        }
      }
    } finally {
      setTogglingReadingChapterId(null);
    }
  };

  return (
    <div className="space-y-6 md:space-y-7 animate-fade-in">
      {/* Encabezado Institucional */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
            {sectionHdr?.eyebrow || 'Cuaderno Exegético en la Nube'}
          </p>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
            {sectionHdr?.title || 'Biblia Online de Estudio'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
            {sectionHdr?.subtitle || 'Lectura paralela, apuntes exegéticos por módulo en la nube y plan de lectura guiado.'}
          </p>
        </div>

        {user?.id && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl sbl-glass-subtle text-[11px] font-bold text-slate-700 dark:text-slate-300 self-start sm:self-auto whitespace-nowrap shrink-0">
            <Cloud
              className={`w-3.5 h-3.5 ${
                cloudStatus === 'synced'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : cloudStatus === 'syncing'
                    ? 'text-sky-600 animate-pulse'
                    : 'text-amber-600'
              }`}
            />
            <span>
              {cloudStatus === 'synced'
                ? 'Cuaderno sincronizado en la nube'
                : cloudStatus === 'syncing'
                  ? 'Sincronizando apuntes...'
                  : 'Respaldo local activo'}
            </span>
          </div>
        )}
      </div>

      {shareToast && (
        <div
          role="status"
          className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center justify-between gap-3 animate-fade-in"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {shareToast}
          </span>
          <button type="button" onClick={() => setShareToast(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* RENDERIZADO DE ERROR CRÍTICO DE CONFIGURACIÓN O LICENCIA */}
      {versionError ? (
        <div className="sbl-panel rounded-3xl p-6 md:p-10 border-amber-400/40 bg-amber-500/10 text-center space-y-4 max-w-2xl mx-auto my-8">
          <div className="w-14 h-14 bg-amber-500/15 rounded-2xl flex items-center justify-center mx-auto text-amber-700 dark:text-amber-300">
            <AlertCircle className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h3 className="font-black text-lg sm:text-xl text-slate-900 dark:text-amber-200">
              {versionError.isKeyMissing
                ? 'Servicio de Biblia No Configurado'
                : versionError.isQuotaExceeded
                  ? 'Cuota de API.Bible Agotada'
                  : 'Error al Conectar con API.Bible'}
            </h3>
            <p className="text-sm font-medium text-slate-700 dark:text-amber-200/90 leading-relaxed max-w-lg mx-auto">
              {versionError.message}
            </p>
            {versionError.isKeyMissing && (
              <p className="text-xs text-slate-600 dark:text-amber-300/80 italic pt-1">
                Para habilitar las Sagradas Escrituras en la aplicación, configure la clave de API oficial en la variable de entorno{' '}
                <code className="font-mono font-bold bg-amber-500/20 px-1.5 py-0.5 rounded">API_BIBLE_KEY</code>.
              </p>
            )}
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={fetchVersions}
              className="px-6 py-3 bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] rounded-xl font-black text-xs uppercase tracking-wider shadow-md hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-all inline-flex items-center gap-2 cursor-pointer sbl-focus-ring"
            >
              <RefreshCw className="w-4 h-4" /> Reintentar Conexión
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* PLAN DE LECTURA BÍBLICA LIGADO AL MÓDULO EN CURSO */}
          <div className="sbl-panel rounded-3xl p-4 sm:p-5 border border-sky-400/25 dark:border-cyan-400/20 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shrink-0">
                  <ListChecks className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-[0.18em] text-sky-700 dark:text-[#fad02c]">
                      Plan de Lectura · {activeReadingPlan.yearLevel}° Año
                    </span>
                    {(cohortLearnersByPlan[activeReadingPlan.id] || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 sbl-tabular">
                        <Users className="w-3 h-3" />
                        {cohortLearnersByPlan[activeReadingPlan.id]}{' '}
                        {cohortLearnersByPlan[activeReadingPlan.id] === 1 ? 'estudiante leyendo' : 'estudiantes leyendo'}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                    {activeReadingPlan.moduleName}: {activeReadingPlan.title}
                  </h3>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label="Cambiar módulo del plan de lectura"
                  value={activeReadingPlan.id}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="sbl-input-glass rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white max-w-[230px] sbl-focus-ring cursor-pointer"
                >
                  {MODULE_READING_PLANS.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.yearLevel}° Año · {plan.moduleName}
                    </option>
                  ))}
                </select>

                {nextUnreadPlanChapter && (
                  <button
                    type="button"
                    onClick={() => navigateToChapter(nextUnreadPlanChapter.chapterId, nextUnreadPlanChapter.bookId)}
                    className="px-3.5 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:opacity-95 sbl-focus-ring"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Leer siguiente: {nextUnreadPlanChapter.label}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowReadingPlanPanel((prev) => !prev)}
                  className="px-3 py-2 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer sbl-focus-ring"
                >
                  <span className="sbl-tabular">
                    {activePlanCompletedCount}/{activeReadingPlan.chapters.length}
                  </span>
                  {showReadingPlanPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Barra de progreso */}
            <div className="w-full h-2 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-600 to-emerald-500 dark:from-[#fad02c] dark:to-emerald-400 transition-all duration-300"
                style={{ width: `${activePlanPct}%` }}
              />
            </div>

            {showReadingPlanPanel && (
              <div className="pt-1 space-y-2">
                <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                  {activeReadingPlan.description}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeReadingPlan.chapters.map((ch) => {
                    const isDone = Boolean(readingCompletedMap[`${activeReadingPlan.id}:${ch.chapterId}`]);
                    const isCurrent = ch.chapterId.toUpperCase() === normalizedSelectedChapterId;
                    const isBusy = togglingReadingChapterId === ch.chapterId;
                    return (
                      <div
                        key={ch.chapterId}
                        className={`inline-flex items-center rounded-xl border text-xs font-bold transition-all overflow-hidden ${
                          isDone
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-900 dark:text-emerald-200'
                            : isCurrent
                              ? 'bg-sky-500/18 border-sky-500/50 text-sky-900 dark:text-cyan-200'
                              : 'sbl-card-inner border-slate-200/80 dark:border-white/15 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => navigateToChapter(ch.chapterId, ch.bookId)}
                          title={ch.focus || ch.label}
                          className="px-2.5 py-1.5 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          {ch.label}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => toggleReadingPlanChapter(ch)}
                          aria-label={isDone ? `Desmarcar ${ch.label}` : `Marcar ${ch.label} como leído`}
                          title={isDone ? 'Marcar como pendiente' : 'Marcar capítulo como leído'}
                          className={`px-2 py-1.5 border-l border-current/15 cursor-pointer transition-colors ${
                            isDone ? 'bg-emerald-600 text-white' : 'hover:bg-slate-500/10'
                          }`}
                        >
                          <Check className={`w-3.5 h-3.5 ${isBusy ? 'animate-pulse' : ''}`} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Barra de Control Sticky */}
          <div className="sticky top-2 z-30 sbl-glass-strong p-3 sm:p-4 rounded-2xl sm:rounded-3xl flex flex-wrap items-center gap-3">
            {/* Selector de Versión Principal */}
            <div className="flex-grow min-w-[140px]">
              <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-1 block mb-1">
                Versión Principal
              </label>
              <select
                value={selectedVersion}
                onChange={(e) => setSelectedVersion(e.target.value)}
                disabled={isLoadingVersions || versions.length === 0}
                className="w-full p-2.5 sbl-input-glass rounded-xl font-bold text-slate-900 dark:text-white text-xs sm:text-sm disabled:opacity-50 sbl-focus-ring"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {getVersionLabel(v.id)}
                  </option>
                ))}
              </select>
            </div>

            {viewMode === 'parallel' && (
              <div className="flex-grow min-w-[140px] animate-fade-in">
                <label className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase ml-1 block mb-1">
                  Versión Paralela
                </label>
                <select
                  value={secondaryVersion}
                  onChange={(e) => setSecondaryVersion(e.target.value)}
                  disabled={isLoadingVersions || versions.length === 0}
                  className="w-full p-2.5 sbl-input-glass border-emerald-500/50 rounded-xl font-bold text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm disabled:opacity-50 sbl-focus-ring"
                >
                  {versions
                    .filter((v) => v.id !== selectedVersion)
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {getVersionLabel(v.id)}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* Selector de Libro */}
            <div className="flex-grow-[2] min-w-[160px]">
              <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-1 block mb-1">
                Libro
              </label>
              <select
                value={selectedBookId}
                onChange={(e) => {
                  const bId = e.target.value;
                  setSelectedBookId(bId);
                  const b = books.find((item) => item.id === bId);
                  if (b && b.chapters.length > 0) {
                    setSelectedChapterId(b.chapters[0].id);
                  }
                }}
                disabled={isLoadingBooks || books.length === 0}
                className="w-full p-2.5 sbl-input-glass rounded-xl font-bold text-slate-900 dark:text-white text-xs sm:text-sm disabled:opacity-50 sbl-focus-ring"
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {fixPresentationText(b.name)}
                  </option>
                ))}
              </select>
            </div>

            {/* Selector de Capítulo */}
            <div className="w-28">
              <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase ml-1 block mb-1">
                Capítulo
              </label>
              <select
                value={selectedChapterId}
                onChange={(e) => setSelectedChapterId(e.target.value)}
                disabled={isLoadingBooks || currentChaptersList.length === 0}
                className="w-full p-2.5 sbl-input-glass rounded-xl font-bold text-slate-900 dark:text-white text-center text-xs sm:text-sm sbl-tabular disabled:opacity-50 sbl-focus-ring"
              >
                {currentChaptersList.map((c) => (
                  <option key={c.id} value={c.id}>
                    Cap. {c.number}
                  </option>
                ))}
              </select>
            </div>

            {/* Modos de Visualización */}
            <div className="flex items-center sbl-glass-subtle rounded-2xl p-1 gap-1 self-end min-h-[44px]">
              <button
                type="button"
                onClick={() => setViewMode('reading')}
                className={`px-3 py-2 text-xs font-black rounded-xl transition-all flex items-center gap-1.5 cursor-pointer sbl-focus-ring ${
                  viewMode === 'reading'
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" /> Lectura
              </button>
              <button
                type="button"
                onClick={() => setViewMode('parallel')}
                className={`px-3 py-2 text-xs font-black rounded-xl transition-all flex items-center gap-1.5 cursor-pointer sbl-focus-ring ${
                  viewMode === 'parallel'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300'
                }`}
              >
                <Columns className="w-3.5 h-3.5" /> Paralela
              </button>
              <button
                type="button"
                onClick={() => setViewMode('search')}
                className={`px-3 py-2 text-xs font-black rounded-xl transition-all flex items-center gap-1.5 cursor-pointer sbl-focus-ring ${
                  viewMode === 'search'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-300'
                }`}
              >
                <Search className="w-3.5 h-3.5" /> Buscar
              </button>
            </div>

            {/* Botón Cuaderno Exegético */}
            <div className="flex items-center gap-2 self-end ml-auto sm:ml-0">
              <button
                type="button"
                onClick={() => setShowStudyDrawer((prev) => !prev)}
                aria-expanded={showStudyDrawer}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring border ${
                  showStudyDrawer
                    ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] border-transparent'
                    : 'sbl-card-inner border-slate-200/80 dark:border-white/15 text-slate-800 dark:text-slate-200 hover:opacity-90'
                }`}
              >
                <NotebookPen className="w-3.5 h-3.5" />
                <span>Cuaderno</span>
                {totalStudyCount > 0 && (
                  <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-sky-500/20 dark:bg-black/25 sbl-tabular">
                    {totalStudyCount}
                  </span>
                )}
              </button>
              <AccessibilityControls compact align="right" />
            </div>
          </div>

          {/* Drawer Cuaderno Exegético en la Nube */}
          {showStudyDrawer && (
            <div className="sbl-panel rounded-3xl p-5 sm:p-6 space-y-4 border border-sky-400/30 dark:border-cyan-400/25 animate-fade-in">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <NotebookPen className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
                    <span>Cuaderno Exegético Personal</span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Notas exegéticas, resaltados y pasajes favoritos sincronizados con tu cuenta SBL.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'notes', label: 'Con Nota' },
                      { id: 'bookmarks', label: 'Favoritos' },
                      { id: 'highlights', label: 'Resaltados' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStudyFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        studyFilter === f.id
                          ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                          : 'sbl-card-inner text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowStudyDrawer(false)}
                    aria-label="Cerrar cuaderno exegético"
                    className="p-2 sbl-card-inner rounded-xl text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Filtros adicionales del cuaderno */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studySearch}
                    onChange={(e) => setStudySearch(e.target.value)}
                    placeholder="Buscar por cita, texto o nota exegética..."
                    className="w-full pl-9 pr-3 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                  />
                </div>
                <select
                  value={studyModuleFilter}
                  onChange={(e) => setStudyModuleFilter(e.target.value)}
                  className="sbl-input-glass rounded-xl px-3 py-2 text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
                >
                  <option value="all">Todos los módulos / ramos</option>
                  {ALL_MODULES_FLAT.map((mod) => (
                    <option key={mod} value={mod}>
                      {mod}
                    </option>
                  ))}
                </select>
              </div>

              {savedStudyList.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-600 dark:text-slate-400 font-medium">
                  No hay entradas con estos filtros. En modo <strong>Lectura</strong>, haz clic sobre cualquier versículo para escribir una nota exegética, destacarlo o guardarlo.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
                  {savedStudyList.map((rec) => (
                    <div
                      key={rec.key}
                      className="sbl-card-inner rounded-2xl p-4 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-sky-800 dark:text-[#fad02c]">
                            {rec.reference} · {rec.versionLabel}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {rec.highlight && (
                              <span
                                className={`w-3 h-3 rounded-full border ${
                                  HIGHLIGHT_DOTS.find((d) => d.tone === rec.highlight)?.swatch || ''
                                }`}
                                title="Versículo resaltado"
                              />
                            )}
                            {rec.bookmarked && <Bookmark className="w-3.5 h-3.5 text-amber-500 fill-current" />}
                          </div>
                        </div>

                        {rec.moduleTag && (
                          <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/15 text-sky-800 dark:text-cyan-300">
                            {rec.moduleTag}
                          </span>
                        )}

                        <p className="font-serif text-xs sm:text-sm text-slate-800 dark:text-slate-200 line-clamp-2 leading-relaxed">
                          &ldquo;{rec.text}&rdquo;
                        </p>

                        {rec.note && rec.note.trim().length > 0 && (
                          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs text-slate-800 dark:text-slate-100 leading-relaxed">
                            <span className="font-black text-[10px] uppercase tracking-wider text-amber-800 dark:text-[#fad02c] block mb-0.5">
                              Apunte Exegético:
                            </span>
                            {rec.note}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-white/10">
                        <button
                          type="button"
                          onClick={() => handleJumpToStudyRecord(rec)}
                          className="inline-flex items-center gap-1 text-xs font-black text-sky-800 dark:text-cyan-300 hover:underline cursor-pointer"
                        >
                          <span>Ir al pasaje</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStudyRecords((prev) => {
                              const next = { ...prev };
                              delete next[rec.key];
                              return next;
                            });
                            persistStudyRecordCloud(null, rec.key);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                          title="Eliminar entrada"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Contenedor del Texto Bíblico */}
          <div className="sbl-panel rounded-3xl relative min-h-[450px] overflow-hidden">
            {isLoadingVersions || isLoadingBooks ? (
              <div className="p-20 text-center flex flex-col items-center justify-center gap-3">
                <div className="w-8 h-8 border-2 border-sky-700 dark:border-[#fad02c] border-t-transparent rounded-full animate-spin" />
                <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
                  Cargando índice de la Biblia...
                </p>
              </div>
            ) : viewMode === 'search' ? (
              <div className="p-6 sm:p-10 space-y-6">
                <form onSubmit={handleSearchSubmit} className="space-y-3 max-w-2xl mx-auto">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Escribe palabra o referencia (ej: Gracia, Juan 3:16)..."
                      className="flex-grow p-3.5 sm:p-4 sbl-input-glass rounded-2xl font-bold text-slate-900 dark:text-white text-sm sbl-focus-ring"
                    />
                    <button
                      type="submit"
                      disabled={isSearching || searchQuery.trim().length < 3}
                      className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] px-6 py-3.5 sm:py-0 rounded-2xl shadow-md font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 hover:bg-[#0d4168] dark:hover:bg-[#ffe066] disabled:opacity-50 transition-all shrink-0 min-h-[48px] cursor-pointer sbl-focus-ring"
                    >
                      {isSearching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                      <span>Buscar</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 text-center">
                    Mínimo 3 caracteres en la versión seleccionada ({getVersionLabel(selectedVersion)}).
                  </p>
                </form>

                {searchError && (
                  <div className="p-4 bg-rose-500/12 border border-rose-400/35 text-rose-800 dark:text-rose-300 rounded-2xl text-xs font-bold text-center max-w-xl mx-auto">
                    {searchError}
                  </div>
                )}

                {isSearching ? (
                  <div className="p-16 text-center flex flex-col items-center justify-center gap-3">
                    <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
                      Consultando concordancias en la Escritura...
                    </p>
                  </div>
                ) : searchResults ? (
                  <div className="space-y-6 max-w-4xl mx-auto">
                    <div className="flex flex-col sm:flex-row items-center justify-between pb-3 border-b border-slate-200/70 dark:border-white/10 gap-2">
                      <p className="text-xs font-black text-sky-800 dark:text-[#fad02c] uppercase tracking-wider sbl-tabular">
                        Se encontraron {searchResults.total} coincidencia(s) para &ldquo;{searchResults.query}&rdquo;
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 font-medium sbl-tabular">
                        Mostrando {searchResults.offset + 1} - {Math.min(searchResults.offset + searchResults.limit, searchResults.total)}
                      </p>
                    </div>

                    {searchResults.passages && searchResults.passages.length > 0 && (
                      <div className="space-y-3">
                        <p className="text-[11px] font-black text-amber-700 dark:text-[#fad02c] uppercase tracking-widest">
                          Pasajes Directos
                        </p>
                        {searchResults.passages.map((p) => (
                          <div
                            key={p.id}
                            onClick={() => handleOpenSearchResult(p.chapterId, p.bookId)}
                            className="p-4 rounded-2xl sbl-card-inner bg-amber-500/10 border-amber-400/35 hover:border-amber-400/60 cursor-pointer transition-all space-y-1.5"
                          >
                            <div className="flex justify-between items-center">
                              <span className="font-black text-sm text-sky-900 dark:text-[#fad02c]">
                                {p.reference}
                              </span>
                              <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                Abrir Capítulo &rarr;
                              </span>
                            </div>
                            <p className="font-serif text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                              {p.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {searchResults.verses && searchResults.verses.length > 0 ? (
                      <div className="space-y-3">
                        {searchResults.verses.map((v) => (
                          <div
                            key={v.id}
                            onClick={() => handleOpenSearchResult(v.chapterId, v.bookId)}
                            className="p-4 rounded-2xl sbl-card-inner hover:border-sky-500/40 dark:hover:border-[#fad02c]/50 cursor-pointer transition-all space-y-1"
                          >
                            <div className="flex justify-between items-center">
                              <span className="font-black text-xs text-sky-800 dark:text-[#fad02c]">
                                {v.reference}
                              </span>
                              <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                Ver en contexto &rarr;
                              </span>
                            </div>
                            <p className="font-serif text-sm text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
                              {v.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      (!searchResults.passages || searchResults.passages.length === 0) && (
                        <div className="text-center py-12 text-slate-600 dark:text-slate-400 text-sm italic">
                          No se encontraron versículos con ese término.
                        </div>
                      )
                    )}

                    {searchResults.total > 20 && (
                      <div className="flex items-center justify-between pt-4 border-t border-slate-200/70 dark:border-white/10">
                        <button
                          type="button"
                          onClick={() => executeSearch(Math.max(0, searchOffset - 20))}
                          disabled={searchOffset === 0}
                          className="px-4 py-2 sbl-card-inner rounded-xl font-bold text-xs text-slate-800 dark:text-slate-200 disabled:opacity-40 flex items-center gap-1 hover:opacity-90 cursor-pointer sbl-focus-ring"
                        >
                          <ChevronLeft className="w-4 h-4" /> Anterior
                        </button>
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-400 sbl-tabular">
                          Página {Math.floor(searchOffset / 20) + 1} de {Math.ceil(searchResults.total / 20)}
                        </span>
                        <button
                          type="button"
                          onClick={() => executeSearch(searchOffset + 20)}
                          disabled={searchOffset + 20 >= searchResults.total}
                          className="px-4 py-2 sbl-card-inner rounded-xl font-bold text-xs text-slate-800 dark:text-slate-200 disabled:opacity-40 flex items-center gap-1 hover:opacity-90 cursor-pointer sbl-focus-ring"
                        >
                          Siguiente <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center text-slate-600 dark:text-slate-400 py-16 text-sm italic space-y-2">
                    <BookMarked className="w-10 h-10 mx-auto text-slate-400 dark:text-slate-500" />
                    <p>Ingresa un término de búsqueda para consultar concordancias en las Escrituras.</p>
                  </div>
                )}
              </div>
            ) : viewMode === 'parallel' ? (
              <div className="flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-slate-200/70 dark:divide-white/10 min-h-[500px]">
                <div className="md:w-1/2 p-6 sm:p-8 overflow-y-auto max-h-[75vh]">
                  <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-200/70 dark:border-white/10">
                    <p className="text-[11px] font-black text-sky-800 dark:text-[#fad02c] uppercase tracking-widest">
                      {getVersionLabel(selectedVersion)} — {chapterData?.reference ? fixPresentationText(chapterData.reference) : 'Cargando...'}
                    </p>
                  </div>
                  {isLoadingText ? (
                    <div className="p-12 text-center text-xs font-bold text-slate-600 dark:text-slate-400 flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Cargando texto principal...</span>
                    </div>
                  ) : chapterError ? (
                    <div className="p-4 bg-rose-500/12 border border-rose-400/35 text-rose-800 dark:text-rose-300 rounded-xl text-xs font-bold">
                      {chapterError}
                    </div>
                  ) : chapterData ? (
                    <div className="space-y-4">
                      <div className="font-serif text-base sm:text-lg leading-[1.8] text-slate-900 dark:text-slate-100 text-justify whitespace-pre-wrap selection:bg-[#fad02c]/30">
                        {fixPresentationText(chapterData.content)}
                      </div>
                      {chapterData.copyright && (
                        <p className="text-[10px] text-slate-600 dark:text-slate-400 italic pt-2 border-t border-slate-200/60 dark:border-white/10">
                          {chapterData.copyright}
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="md:w-1/2 p-6 sm:p-8 overflow-y-auto max-h-[75vh] bg-sky-50/40 dark:bg-[#04101e]/55">
                  <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-200/70 dark:border-white/10">
                    <p className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-widest">
                      {getVersionLabel(secondaryVersion)} — {secondaryChapterData?.reference ? fixPresentationText(secondaryChapterData.reference) : 'Paralelo'}
                    </p>
                  </div>
                  {isLoadingSecondary ? (
                    <div className="p-12 text-center text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Cargando versión secundaria...</span>
                    </div>
                  ) : secondaryError ? (
                    <div className="p-4 bg-amber-500/12 text-amber-900 dark:text-amber-300 rounded-xl text-xs font-bold border border-amber-400/35">
                      {secondaryError}
                    </div>
                  ) : secondaryChapterData ? (
                    <div className="space-y-4">
                      <div className="font-serif text-base sm:text-lg leading-[1.8] text-slate-800 dark:text-slate-200 text-justify whitespace-pre-wrap selection:bg-emerald-500/20">
                        {fixPresentationText(secondaryChapterData.content)}
                      </div>
                      {secondaryChapterData.copyright && (
                        <p className="text-[10px] text-slate-600 dark:text-slate-400 italic pt-2 border-t border-slate-200/60 dark:border-white/10">
                          {secondaryChapterData.copyright}
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              /* MODO LECTURA ESTÁNDAR */
              <div className="p-6 sm:p-10 md:p-12 space-y-6">
                {isLoadingText ? (
                  <div className="p-20 text-center flex flex-col items-center justify-center gap-3">
                    <div className="w-8 h-8 border-2 border-sky-700 dark:border-[#fad02c] border-t-transparent rounded-full animate-spin" />
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
                      Abriendo las Escrituras...
                    </p>
                  </div>
                ) : chapterError ? (
                  <div className="p-8 text-center space-y-3 max-w-md mx-auto">
                    <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
                    <p className="text-sm font-bold text-rose-700 dark:text-rose-400">{chapterError}</p>
                    <button
                      type="button"
                      onClick={() => setSelectedChapterId(selectedChapterId)}
                      className="px-4 py-2 sbl-card-inner text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl cursor-pointer sbl-focus-ring"
                    >
                      Reintentar Capítulo
                    </button>
                  </div>
                ) : chapterData ? (
                  <div>
                    <div className="mb-4 pb-3 border-b border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-black text-sky-800 dark:text-[#fad02c] uppercase tracking-widest">
                        {fixPresentationText(chapterData.reference)} ({getVersionLabel(selectedVersion)})
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        {currentReadingPlanChapter && (() => {
                          const isChapterDone = Boolean(
                            readingCompletedMap[`${activeReadingPlan.id}:${currentReadingPlanChapter.chapterId}`]
                          );
                          return (
                            <button
                              type="button"
                              onClick={() => toggleReadingPlanChapter(currentReadingPlanChapter)}
                              disabled={togglingReadingChapterId === currentReadingPlanChapter.chapterId}
                              className={`px-3 py-1.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring ${
                                isChapterDone
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{isChapterDone ? 'Leído en el plan ✓' : 'Marcar capítulo leído'}</span>
                            </button>
                          );
                        })()}
                        <span className="text-xs text-slate-600 dark:text-slate-400 font-medium sbl-tabular">
                          {chapterData.verseCount} Versículos · Toca un versículo para anotar
                        </span>
                      </div>
                    </div>

                    {/* Barra contextual de estudio + Nota exegética + Compartir */}
                    {selectedVerse && (() => {
                      const existing = studyRecords[selectedVerse.key];
                      const isBookmarked = Boolean(existing?.bookmarked);
                      const hasNote = Boolean(existing?.note && existing.note.trim().length > 0);
                      const activeTone = existing?.highlight;
                      const isCopied = copiedCitationKey === selectedVerse.key;

                      return (
                        <div className="mb-5 p-4 rounded-2xl sbl-card-inner border border-sky-400/40 dark:border-cyan-400/35 space-y-3 animate-fade-in">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <Highlighter className="w-4 h-4 text-sky-700 dark:text-[#fad02c] shrink-0" />
                              <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                                {fixPresentationText(chapterData.reference)}:{selectedVerse.verseNum}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex items-center gap-1.5 pr-2 border-r border-slate-300/60 dark:border-white/15">
                                {HIGHLIGHT_DOTS.map((d) => (
                                  <button
                                    key={d.tone}
                                    type="button"
                                    onClick={() =>
                                      upsertStudyVerse(selectedVerse.verseNum, selectedVerse.text, {
                                        highlight: activeTone === d.tone ? null : d.tone,
                                      })
                                    }
                                    aria-label={`Resaltar ${d.label}`}
                                    title={`Resaltar ${d.label}`}
                                    className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform hover:scale-110 ${d.swatch} ${
                                      activeTone === d.tone ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110' : ''
                                    }`}
                                  />
                                ))}
                                {activeTone && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      upsertStudyVerse(selectedVerse.verseNum, selectedVerse.text, { highlight: null })
                                    }
                                    className="text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:underline px-1.5 cursor-pointer"
                                  >
                                    Limpiar
                                  </button>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  upsertStudyVerse(selectedVerse.verseNum, selectedVerse.text, {
                                    bookmarked: !isBookmarked,
                                  })
                                }
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                  isBookmarked
                                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-900 dark:text-amber-200'
                                    : 'sbl-glass-subtle border-slate-300/60 dark:border-white/15 text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current text-amber-500' : ''}`} />
                                <span>{isBookmarked ? 'Guardado' : 'Favorito'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setShowNoteEditor((prev) => !prev);
                                  setShowShareModal(false);
                                }}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                  showNoteEditor || hasNote
                                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-900 dark:text-cyan-200'
                                    : 'sbl-glass-subtle border-slate-300/60 dark:border-white/15 text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                <NotebookPen className="w-3.5 h-3.5" />
                                <span>{hasNote ? 'Editar nota' : 'Nota exegética'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyVerseCitation(selectedVerse.verseNum, selectedVerse.text, selectedVerse.key)
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] cursor-pointer whitespace-nowrap shrink-0"
                              >
                                {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                <span>{isCopied ? '¡Copiada!' : 'Copiar'}</span>
                              </button>

                              {user?.id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowShareModal((prev) => !prev);
                                    setShowNoteEditor(false);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                  <span>Compartir en Chat</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setSelectedVerse(null)}
                                aria-label="Cerrar barra de versículo"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Nota Exegética existente (vista rápida cuando no se está editando) */}
                          {hasNote && !showNoteEditor && !showShareModal && (
                            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs text-slate-800 dark:text-slate-100">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-black text-[10px] uppercase tracking-wider text-amber-800 dark:text-[#fad02c]">
                                  Tu Apunte Exegético
                                  {existing?.moduleTag ? ` · ${existing.moduleTag}` : ''}
                                </span>
                              </div>
                              <p className="leading-relaxed whitespace-pre-wrap">{existing?.note}</p>
                            </div>
                          )}

                          {/* Editor Inline de Nota Exegética */}
                          {showNoteEditor && (
                            <form onSubmit={handleSaveVerseNote} className="space-y-2.5 pt-2 border-t border-slate-200/60 dark:border-white/10">
                              <div className="flex flex-col sm:flex-row gap-2.5">
                                <div className="flex-1">
                                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 block mb-1">
                                    Asociar a Módulo / Ramo SBL
                                  </label>
                                  <select
                                    value={noteModuleDraft}
                                    onChange={(e) => setNoteModuleDraft(e.target.value)}
                                    className="w-full px-3 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
                                  >
                                    <option value="">Sin módulo específico (estudio personal)</option>
                                    {ALL_MODULES_FLAT.map((mod) => (
                                      <option key={mod} value={mod}>
                                        {mod}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                              <textarea
                                rows={3}
                                value={noteDraft}
                                onChange={(e) => setNoteDraft(e.target.value)}
                                placeholder="Escribe tu observación exegética, contexto histórico, palabras clave o aplicación pastoral..."
                                className="w-full p-3 sbl-input-glass rounded-xl text-xs sm:text-sm font-medium outline-none sbl-focus-ring"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setShowNoteEditor(false)}
                                  className="px-3.5 py-2 rounded-xl sbl-glass-subtle text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="submit"
                                  className="px-4 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black cursor-pointer"
                                >
                                  Guardar en Cuaderno
                                </button>
                              </div>
                            </form>
                          )}

                          {/* Compartir versículo al Chat SBL */}
                          {showShareModal && (
                            <form onSubmit={handleShareVerseToChat} className="space-y-2.5 pt-2 border-t border-slate-200/60 dark:border-white/10">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 block mb-1">
                                    Sala de Chat Destino
                                  </label>
                                  <select
                                    value={shareChannel}
                                    onChange={(e) => setShareChannel(e.target.value)}
                                    className="w-full px-3 py-2 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer"
                                  >
                                    <option value="general">Muro General</option>
                                    <option value="prayer">Oración y Comunión</option>
                                    {isStaff ? (
                                      [1, 2, 3, 4, 5, 6].map((y) => (
                                        <option key={y} value={`year_${y}`}>
                                          Grupo {y}° Año
                                        </option>
                                      ))
                                    ) : (
                                      <option value={`year_${studentYear}`}>Grupo {studentYear}° Año</option>
                                    )}
                                  </select>
                                </div>
                                <div>
                                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 block mb-1">
                                    Comentario breve (opcional)
                                  </label>
                                  <input
                                    type="text"
                                    value={shareComment}
                                    onChange={(e) => setShareComment(e.target.value)}
                                    placeholder="Ej: Destaca este punto de la clase..."
                                    className="w-full px-3 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none"
                                  />
                                </div>
                              </div>
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setShowShareModal(false)}
                                  className="px-3.5 py-2 rounded-xl sbl-glass-subtle text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="submit"
                                  disabled={isSharingToChat}
                                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                                >
                                  {isSharingToChat ? 'Compartiendo...' : 'Publicar Pasaje en Chat'}
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      );
                    })()}

                    {/* Texto del Capítulo con Versículos Interactivos */}
                    <div className="font-serif text-lg sm:text-xl md:text-2xl leading-[1.9] text-slate-900 dark:text-slate-100 text-justify whitespace-pre-wrap selection:bg-[#fad02c]/30">
                      {parsedChapterVerses.map((seg, idx) => {
                        if (!seg.verseNum) {
                          return <span key={`hdr-${idx}`}>{seg.text}</span>;
                        }
                        const vKey = `${selectedChapterId}:${seg.verseNum}`;
                        const rec = studyRecords[vKey];
                        const isSelected = selectedVerse?.key === vKey;
                        const isFocused = focusedVerseKey === vKey;
                        const toneClass = rec?.highlight ? HIGHLIGHT_CLASSES[rec.highlight] : '';
                        const hasNote = Boolean(rec?.note && rec.note.trim().length > 0);

                        return (
                          <span
                            key={`${vKey}-${idx}`}
                            id={`bible-verse-${vKey}`}
                            onClick={() =>
                              setSelectedVerse((curr) =>
                                curr?.key === vKey ? null : { key: vKey, verseNum: seg.verseNum!, text: seg.text }
                              )
                            }
                            title="Haz clic para anotar, resaltar, guardar favorito o compartir"
                            className={`cursor-pointer transition-colors hover:bg-sky-500/10 dark:hover:bg-white/10 rounded ${toneClass} ${
                              isSelected ? 'ring-2 ring-sky-600/60 dark:ring-[#fad02c]/70 rounded px-1' : ''
                            } ${isFocused ? 'ring-2 ring-amber-500 bg-amber-400/20 rounded px-1' : ''}`}
                          >
                            <sup className="font-sans font-black text-[0.62em] text-sky-700 dark:text-[#fad02c] mr-1 select-none sbl-tabular">
                              [{seg.verseNum}]
                              {rec?.bookmarked && (
                                <span className="ml-0.5 text-amber-500" aria-label="Favorito">★</span>
                              )}
                              {hasNote && (
                                <span className="ml-0.5 text-emerald-600 dark:text-emerald-400" title="Tiene nota exegética">✎</span>
                              )}
                            </sup>
                            {seg.text}
                          </span>
                        );
                      })}
                    </div>

                    {/* Pie de Página / Navegación */}
                    <div className="mt-10 pt-4 border-t border-slate-200/70 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400 font-medium">
                      <div className="flex items-center gap-2">
                        {chapterData.previous && (
                          <button
                            type="button"
                            onClick={() => setSelectedChapterId(chapterData.previous!.id)}
                            className="px-3.5 py-2 sbl-card-inner hover:opacity-90 rounded-xl text-slate-800 dark:text-slate-200 font-bold transition-all flex items-center gap-1 cursor-pointer sbl-focus-ring"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" /> Anterior
                          </button>
                        )}
                        {chapterData.next && (
                          <button
                            type="button"
                            onClick={() => setSelectedChapterId(chapterData.next!.id)}
                            className="px-3.5 py-2 sbl-card-inner hover:opacity-90 rounded-xl text-slate-800 dark:text-slate-200 font-bold transition-all flex items-center gap-1 cursor-pointer sbl-focus-ring"
                          >
                            Siguiente <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {chapterData.copyright && (
                        <span className="italic text-[11px] text-right max-w-lg">
                          {chapterData.copyright}
                        </span>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default BibleSection;
