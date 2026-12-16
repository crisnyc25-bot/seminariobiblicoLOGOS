import React, { useState, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import { supabase } from '../supabase';
import { Grade, PaymentRecord, UserProfile, TabType } from '../types';
import { useInstitutionalSettings, useSiteCmsConfig } from '../services/settingsService';
import { 
  Award, 
  GraduationCap, 
  Download, 
  Loader2, 
  ShieldCheck,
  FileCheck,
  CreditCard,
  ShieldAlert,
  Search,
  AlertCircle,
  RefreshCw,
  Ban,
  Copy,
  Check,
  CheckCircle2,
  Info,
  ExternalLink,
  UserCheck
} from 'lucide-react';

const CERTIFICATE_TEMPLATE_URL: string = 'https://srdfctzgawswykdvlvob.supabase.co/storage/v1/object/public/assets/plantilla.png'; 

interface CertificatesSectionProps {
  user: {
    role: string;
    full_name?: string;
    id?: string;
    student_type?: 'regular' | 'auditor' | 'graduate';
    year_level?: number;
    current_group_level?: number;
    academic_status?: string;
  };
  grades: Grade[];
  payments: PaymentRecord[];
  allUsers?: UserProfile[];
}

interface DBStatusCert {
  id: string;
  verification_code: string;
  holder_name: string;
  certificate_type: string;
  title: string;
  academic_year: number;
  level: string | null;
  issued_at: string;
  status: 'valid' | 'revoked';
  revoked_at?: string;
}

const CertificatesSection: React.FC<CertificatesSectionProps> = ({ user, allUsers = [] }) => {
  const instSettings = useInstitutionalSettings();
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.CERTIFICATES];
  const activeCycle = instSettings.academic_year || 2026;
  const activeCycleStr = String(activeCycle);
  const isTeacherOrAdmin = user.role === 'teacher' || user.role === 'admin';
  const [modalType, setModalType] = useState<'none' | 'financial' | 'grades'>('none');
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<'request' | 'manage'>(
    isTeacherOrAdmin ? 'manage' : 'request'
  );
  const [selectedTargetStudentId, setSelectedTargetStudentId] = useState<string>('');

  // Estados para la gestión de profesores
  const [issuedCertificates, setIssuedCertificates] = useState<DBStatusCert[]>([]);
  const [isLoadingCerts, setIsLoadingCerts] = useState(false);
  const [certSearchTerm, setCertSearchTerm] = useState('');
  const [certError, setCertError] = useState<string | null>(null);

  // Estados para el historial propio del estudiante
  const [studentCertificates, setStudentCertificates] = useState<DBStatusCert[]>([]);
  const [isLoadingStudentCerts, setIsLoadingStudentCerts] = useState(false);
  const [studentCertError, setStudentCertError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Estados de feedback en interfaz (sin alert/confirm)
  const [issueConfigError, setIssueConfigError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  
  // Modal de revocación
  const [revokingCert, setRevokingCert] = useState<DBStatusCert | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);

  const eligibleStudents = React.useMemo(() => {
    return (allUsers || [])
      .filter(
        (u) =>
          u.role === 'student' &&
          u.student_type !== 'auditor' &&
          ((u.academic_status || 'active') === 'active' ||
            u.student_type === 'graduate' ||
            u.academic_status === 'graduated')
      )
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers]);

  const selectedTargetStudent = React.useMemo(() => {
    return eligibleStudents.find((s) => s.id === selectedTargetStudentId) || null;
  }, [eligibleStudents, selectedTargetStudentId]);

  useEffect(() => {
    if (modalType === 'none' && !revokingCert) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (revokingCert && !isRevoking) {
          setRevokingCert(null);
          setRevokeError(null);
        } else if (modalType !== 'none') {
          setModalType('none');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalType, revokingCert, isRevoking]);

  const fetchIssuedCertificates = useCallback(async () => {
    if (user.role !== 'teacher' && user.role !== 'admin') return;
    setIsLoadingCerts(true);
    setCertError(null);
    try {
      // Consulta explícita a columnas seguras sin SELECT *
      const { data, error } = await supabase
        .from('certificates')
        .select('id, verification_code, holder_name, certificate_type, title, academic_year, level, issued_at, status, revoked_at')
        .order('issued_at', { ascending: false });

      if (error) {
        setCertError('Configuración pendiente: La base de datos aún no cuenta con la tabla o funciones de certificados verificables.');
      } else {
        setIssuedCertificates(data || []);
      }
    } catch (e: any) {
      setCertError('Configuración pendiente: No se pudo conectar con el registro de certificados.');
    } finally {
      setIsLoadingCerts(false);
    }
  }, [user.role]);

  const fetchStudentCertificates = useCallback(async () => {
    if (user.role === 'teacher' || user.role === 'admin') return;
    setIsLoadingStudentCerts(true);
    setStudentCertError(null);
    try {
      // Consulta explícita a columnas seguras sin SELECT *
      const { data, error } = await supabase
        .from('certificates')
        .select('id, verification_code, holder_name, certificate_type, title, academic_year, level, issued_at, status, revoked_at')
        .order('issued_at', { ascending: false });

      if (error) {
        console.error('Error al consultar historial de certificados del estudiante:', error);
        setStudentCertError('No se pudo cargar su historial de certificados. Intente nuevamente.');
      } else {
        setStudentCertificates(data || []);
      }
    } catch (e: any) {
      console.error('Excepción al consultar historial de certificados del estudiante:', e);
      setStudentCertError('No se pudo conectar con el registro de certificados.');
    } finally {
      setIsLoadingStudentCerts(false);
    }
  }, [user.role]);

  useEffect(() => {
    if (isTeacherOrAdmin) {
      if (activeTab === 'manage') {
        fetchIssuedCertificates();
      }
    } else {
      fetchStudentCertificates();
    }
  }, [activeTab, isTeacherOrAdmin, fetchIssuedCertificates, fetchStudentCertificates]);

  const refreshCertificates = useCallback(() => {
    if (isTeacherOrAdmin) {
      fetchIssuedCertificates();
    } else {
      fetchStudentCertificates();
    }
  }, [isTeacherOrAdmin, fetchIssuedCertificates, fetchStudentCertificates]);

  const getPublicAppUrl = (): string => {
    const envUrl = import.meta.env.VITE_PUBLIC_APP_URL;
    let raw = (envUrl && typeof envUrl === 'string' && envUrl.trim().length > 0)
      ? envUrl.trim()
      : window.location.origin;

    if (!/^https?:\/\//i.test(raw)) {
      raw = `https://${raw}`;
    }
    return raw.replace(/\/+$/, '');
  };

  const handleCopyVerificationLink = (code: string) => {
    const baseUrl = getPublicAppUrl();
    const url = `${baseUrl}/?verify=${encodeURIComponent(code)}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedCode(code);
      setTimeout(() => {
        setCopiedCode(null);
      }, 2500);
    }).catch(err => {
      console.error('Error al copiar enlace de verificación:', err);
    });
  };

  const LEVELS = ['1° Año', '2° Año', '3° Año', '4° Año', '5° Año', '6° Año'];
  const FINANCIAL_YEARS = Array.from(new Set(['2025', activeCycleStr])).sort();

  const getTodayDate = () => {
    return new Date().toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  interface IssuedCertData {
    verificationCode: string;
    verificationUrl: string;
    holderName: string;
    title: string;
    academicYear: number;
    level?: string | null;
    snapshot: {
      holder_name?: string;
      academic_year?: number;
      level?: string | null;
      payments?: Array<{ item_name: string; status: string; updated_at: string; amount?: number }>;
      grades?: Array<{ subject: string; grade: number; date: string }>;
      average?: number;
      enrollment_status?: string;
      approved_modules_count?: number;
      module_hours?: number;
      total_hours?: number;
      program_total_hours?: number;
    };
  }

  // Emite el certificado en la base de datos exclusivamente vía RPC
  const issueCertificateInDB = async (
    certificateType: 'regular_student' | 'enrollment' | 'financial' | 'grades' | 'graduation',
    academicYear: number,
    level?: string | null,
    targetUserId?: string
  ): Promise<IssuedCertData> => {
    const publicUrl = getPublicAppUrl();

    const params: Record<string, any> = {
      p_certificate_type: certificateType,
      p_academic_year: academicYear,
      p_level: level || null
    };
    if (targetUserId) {
      params.p_user_id = targetUserId;
    }

    const { data, error } = await supabase.rpc('issue_certificate', params);

    if (error) {
      console.error('Supabase RPC Error:', error);
      if (error.code === '42P01' || error.code === 'PGRST202') {
        throw new Error('CONFIG_PENDING: La base de datos requiere sincronizar las migraciones de certificados (20261128_enable_all_certificates.sql).');
      }
      throw new Error('No se pudo procesar la emisión del certificado en el servidor.');
    }

    if (data && data.status === 'unsupported_configuration') {
      const msg = data.message || 'La emisión de este tipo de certificado requiere actualizar la función en la base de datos.';
      throw new Error(`UNSUPPORTED_CONFIG: ${msg}`);
    }

    if (!data || data.status !== 'success') {
      const msg = data?.message || 'No se pudo completar la emisión del certificado.';
      if (certificateType === 'graduation' && String(msg).toLowerCase().includes('tipo de certificado inválido')) {
        throw new Error('UNSUPPORTED_CONFIG: El Certificado de Egreso requiere ejecutar en Supabase el SQL actualizado (20261201_graduation_certificate.sql).');
      }
      throw new Error(`Error de emisión: ${msg}`);
    }

    const d = data.data;

    const isValid =
      d &&
      typeof d.certificate_id === 'string' && d.certificate_id.trim().length > 0 &&
      typeof d.verification_code === 'string' && /^SBL-\d{4}-[A-F0-9]{12}$/.test(d.verification_code) &&
      typeof d.holder_name === 'string' && d.holder_name.trim().length > 0 &&
      typeof d.title === 'string' && d.title.trim().length > 0 &&
      typeof d.certificate_type === 'string' && d.certificate_type.trim().length > 0 &&
      typeof d.academic_year === 'number' && !isNaN(d.academic_year) &&
      typeof d.issued_at === 'string' && d.issued_at.trim().length > 0 &&
      d.status === 'valid' &&
      typeof d.snapshot === 'object' && d.snapshot !== null;

    if (!isValid) {
      throw new Error('Error de emisión: La respuesta del servidor es incompleta o inválida.');
    }

    const code = d.verification_code;
    const verificationUrl = `${publicUrl}/?verify=${encodeURIComponent(code)}`;
    return {
      verificationCode: code,
      verificationUrl,
      holderName: d.holder_name,
      title: d.title,
      academicYear: d.academic_year,
      level: d.level || null,
      snapshot: d.snapshot
    };
  };

  const getBase64ImageFromUrl = async (imageUrl: string): Promise<string> => {
    try {
      const res = await fetch(imageUrl);
      if (!res.ok) throw new Error(`Error HTTP: ${res.status}`);
      const blob = await res.blob();
      
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch (error) {
      console.error("Error cargando plantilla de certificado:", error);
      throw error;
    }
  };

  const createBasePDF = async (title: string) => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF();
    const width = doc.internal.pageSize.width;
    const height = doc.internal.pageSize.height;

    try {
      if (CERTIFICATE_TEMPLATE_URL && CERTIFICATE_TEMPLATE_URL.length > 10) {
        const imgData = await getBase64ImageFromUrl(CERTIFICATE_TEMPLATE_URL);
        doc.addImage(imgData, 'PNG', 0, 0, width, height);
      } else {
        doc.setFillColor(240, 240, 240);
        doc.rect(0, 0, width, height, 'F');
      }
    } catch (e) {
      console.warn("Usando plantilla neutra.");
    }

    doc.setTextColor(10, 51, 82); 
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text(title.toUpperCase(), width / 2, 70, { align: "center" });

    return doc;
  };

  const addQrCodeAndFooter = async (doc: any, verificationCode: string, verificationUrl: string) => {
    const height = doc.internal.pageSize.height;
    const width = doc.internal.pageSize.width;
    const publicUrl = getPublicAppUrl();

    try {
      const qrDataUrl = await QRCode.toDataURL(verificationUrl, {
        width: 300,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0a3352',
          light: '#ffffff'
        }
      });

      doc.addImage(qrDataUrl, 'PNG', 20, height - 38, 28, 28);

      doc.setTextColor(10, 51, 82);
      doc.setFontSize(7.5);
      doc.setFont("helvetica", "bold");
      doc.text("VERIFICACIÓN DIGITAL QR", 52, height - 28);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.setTextColor(100, 100, 100);
      doc.text(`Código: ${verificationCode}`, 52, height - 22);
      doc.text(`Validar en: ${publicUrl}`, 52, height - 17);
    } catch (e) {
      console.warn("No se pudo dibujar el QR:", e);
    }

    doc.setTextColor(100, 100, 100);
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.text(`Fecha de Emisión: ${getTodayDate()}`, width - 20, height - 10, { align: "right" });
  };

  const handleIssueError = (e: any) => {
    console.error('Error en emisión de certificado:', e);
    if (e?.message?.startsWith('UNSUPPORTED_CONFIG:')) {
      setIssueConfigError(e.message.replace('UNSUPPORTED_CONFIG: ', ''));
    } else if (e?.message?.startsWith('CONFIG_PENDING:')) {
      setIssueConfigError('El servicio de verificación de certificados requiere sincronizar la base de datos.');
    } else if (e?.message?.startsWith('Error de emisión:')) {
      setIssueConfigError(e.message.replace('Error de emisión: ', ''));
    } else {
      setIssueConfigError('No se pudo procesar la emisión del certificado en este momento.');
    }
  };

  // --- GENERADORES DE PDF ---

  const resolveEmissionTarget = (
    certificateType: 'regular_student' | 'enrollment' | 'financial' | 'grades' | 'graduation'
  ): { ok: boolean; targetUserId?: string } => {
    if (isTeacherOrAdmin) {
      if (!selectedTargetStudentId || !selectedTargetStudent) {
        setIssueConfigError('Selecciona un estudiante destinatario antes de emitir un certificado.');
        return { ok: false };
      }
      if (selectedTargetStudent.student_type === 'auditor') {
        setIssueConfigError('La modalidad de Alumno Oyente / Libre no contempla la emisión de certificados oficiales.');
        return { ok: false };
      }
      const isGraduateTarget =
        selectedTargetStudent.student_type === 'graduate' ||
        selectedTargetStudent.academic_status === 'graduated';
      const targetYear = Number(selectedTargetStudent.current_group_level || selectedTargetStudent.year_level || 1);

      if (isGraduateTarget && ['regular_student', 'enrollment', 'financial'].includes(certificateType)) {
        setIssueConfigError('Para un Alumno Graduado solo se emiten Certificado de Egreso / Graduación o Concentración Histórica de Notas.');
        return { ok: false };
      }
      if (certificateType === 'graduation' && !isGraduateTarget && targetYear < 6) {
        setIssueConfigError('El Certificado de Egreso y Graduación solo puede emitirse para alumnos graduados o de 6° Año.');
        return { ok: false };
      }
      return { ok: true, targetUserId: selectedTargetStudent.id };
    }
    if (user.student_type === 'auditor') {
      setIssueConfigError('La modalidad de Alumno Oyente / Libre no contempla la emisión de certificados oficiales.');
      return { ok: false };
    }
    const isGraduateUser = user.student_type === 'graduate' || user.academic_status === 'graduated';
    const userYear = Number(user.current_group_level || user.year_level || 1);

    if (isGraduateUser && ['regular_student', 'enrollment', 'financial'].includes(certificateType)) {
      setIssueConfigError('La modalidad de Alumno Graduado no contempla certificados de alumno regular o aranceles en curso.');
      return { ok: false };
    }
    if (certificateType === 'graduation' && !isGraduateUser && userYear < 6) {
      setIssueConfigError('El Certificado de Egreso y Graduación corresponde únicamente al finalizar el 6° Año.');
      return { ok: false };
    }
    return { ok: true };
  };

  const generateRegularStudent = async () => {
    const target = resolveEmissionTarget('regular_student');
    if (!target.ok) return;

    setIsGenerating(true);
    setIssueConfigError(null);
    setActionFeedback(null);
    try {
      const year = activeCycle;
      const certInfo = await issueCertificateInDB('regular_student', year, null, target.targetUserId);

      const doc = await createBasePDF("CERTIFICADO DE ALUMNO REGULAR");
      const width = doc.internal.pageSize.width;
      const margin = 25;
      const textWidth = width - (margin * 2);
      const bodyStart = 95;

      doc.setFontSize(12);
      doc.setTextColor(20, 20, 20);
      doc.setFont("helvetica", "normal");

      doc.text("A quien corresponda:", margin, bodyStart);

      doc.text(
        "Por medio del presente documento, la Dirección Académica del Seminario Bíblico Logos certifica que:",
        margin, 
        bodyStart + 15, 
        { maxWidth: textWidth, align: "justify" }
      );

      doc.setFont("helvetica", "bold"); 
      doc.setFontSize(14);
      doc.setTextColor(10, 51, 82);
      doc.text(certInfo.holderName.toUpperCase(), margin, bodyStart + 40);
      
      doc.setFont("helvetica", "normal"); 
      doc.setFontSize(12);
      doc.setTextColor(20, 20, 20);
      
      const parrafo1 = `Es alumno(a) regular de nuestra institución para el ciclo académico ${certInfo.academicYear}. Se encuentra matriculado(a) y cursando sus estudios teológicos de manera activa.`;
      doc.text(parrafo1, margin, bodyStart + 60, { maxWidth: textWidth, align: "justify", lineHeightFactor: 1.5 });

      const parrafo2 = "Este certificado se expide a solicitud del interesado(a) para los fines que estime conveniente.";
      doc.text(parrafo2, margin, bodyStart + 85, { maxWidth: textWidth, align: "justify", lineHeightFactor: 1.5 });

      await addQrCodeAndFooter(doc, certInfo.verificationCode, certInfo.verificationUrl);
      doc.save(`Certificado_Regular_${certInfo.holderName.replace(/\s+/g, '_')}.pdf`);
      setActionFeedback({ type: 'success', text: `Certificado de Alumno Regular emitido (${certInfo.verificationCode}).` });
      refreshCertificates();
    } catch (e: any) {
      handleIssueError(e);
    } finally {
      setIsGenerating(false);
    }
  };

  const generateMatricula = async () => {
    const target = resolveEmissionTarget('enrollment');
    if (!target.ok) return;

    setIsGenerating(true);
    setIssueConfigError(null);
    setActionFeedback(null);
    try {
      const year = activeCycle;
      const certInfo = await issueCertificateInDB('enrollment', year, null, target.targetUserId);

      const doc = await createBasePDF("CERTIFICADO DE MATRÍCULA");
      
      const statusText = certInfo.snapshot.enrollment_status || 'PENDIENTE DE PAGO';
      const isPaid = statusText.includes('PAGADA') || statusText.includes('VIGENTE');
      const statusColor = isPaid ? [16, 185, 129] : [239, 68, 68];

      const width = doc.internal.pageSize.width;
      const margin = 25;
      const textWidth = width - (margin * 2);
      const bodyStart = 95;

      doc.setFontSize(12);
      doc.setTextColor(20, 20, 20);
      doc.setFont("helvetica", "normal");

      doc.text(
        "La Dirección de Finanzas certifica la condición de matrícula del estudiante:",
        margin, bodyStart, { maxWidth: textWidth, align: "justify" }
      );

      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(10, 51, 82);
      doc.text(certInfo.holderName.toUpperCase(), margin, bodyStart + 15);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(12);
      doc.setTextColor(20, 20, 20);
      doc.text("Estado de Matrícula:", margin, bodyStart + 30);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(20);
      doc.setTextColor(statusColor[0], statusColor[1], statusColor[2]);
      doc.text(statusText, width / 2, bodyStart + 50, { align: "center" });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(12);
      doc.setTextColor(20, 20, 20);
      doc.text(
        "Se extiende el presente para acreditar su vinculación formal con la institución.",
        margin, bodyStart + 70, { maxWidth: textWidth, align: "justify" }
      );

      await addQrCodeAndFooter(doc, certInfo.verificationCode, certInfo.verificationUrl);
      doc.save(`Certificado_Matricula_${certInfo.holderName.replace(/\s+/g, '_')}.pdf`);
      setActionFeedback({ type: 'success', text: `Certificado de Matrícula emitido (${certInfo.verificationCode}).` });
      refreshCertificates();
    } catch (e: any) {
      handleIssueError(e);
    } finally {
      setIsGenerating(false);
    }
  };

  const generateFinancial = async (selectedYear: string) => {
    const target = resolveEmissionTarget('financial');
    if (!target.ok) return;

    setIsGenerating(true);
    setModalType('none');
    setIssueConfigError(null);
    setActionFeedback(null);
    try {
      const year = parseInt(selectedYear, 10) || 2026;
      const certInfo = await issueCertificateInDB('financial', year, null, target.targetUserId);

      const { default: autoTable } = await import('jspdf-autotable');
      const doc = await createBasePDF(`CERTIFICADO FINANCIERO ${certInfo.academicYear}`);
      const margin = 25;

      const snapshotPayments = certInfo.snapshot.payments || [];

      doc.setFontSize(12);
      doc.setTextColor(20, 20, 20);
      
      doc.setFont("helvetica", "bold");
      doc.text("Estudiante:", margin, 85);
      doc.setFont("helvetica", "normal");
      doc.text(certInfo.holderName.toUpperCase(), margin + 30, 85);

      const tableData = snapshotPayments.length > 0 
        ? snapshotPayments.map(p => [
            p.item_name,
            new Date(p.updated_at).toLocaleDateString('es-CL'),
            p.status === 'paid' ? 'PAGADO' : p.status === 'late' ? 'EN MORA' : 'PENDIENTE'
          ])
        : [['Sin registros financieros reportados en el sistema', '-', '-']];

      autoTable(doc, {
        startY: 95,
        head: [['Concepto', 'Fecha Registro', 'Estado']],
        body: tableData,
        theme: 'plain',
        headStyles: { fillColor: [10, 51, 82], textColor: 255, fontStyle: 'bold', halign: 'center' },
        bodyStyles: { textColor: 50 },
        columnStyles: { 
          0: { cellWidth: 90 }, 
          2: { fontStyle: 'bold', halign: 'center' } 
        },
        margin: { left: margin, right: margin }
      });

      await addQrCodeAndFooter(doc, certInfo.verificationCode, certInfo.verificationUrl);
      doc.save(`Certificado_Pagos_${certInfo.academicYear}_${certInfo.holderName.replace(/\s+/g, '_')}.pdf`);
      setActionFeedback({ type: 'success', text: `Certificado Financiero ${certInfo.academicYear} emitido (${certInfo.verificationCode}).` });
      refreshCertificates();
    } catch (e: any) {
      handleIssueError(e);
    } finally {
      setIsGenerating(false);
    }
  };

  const generateGrades = async (selectedLevel: string) => {
    const target = resolveEmissionTarget('grades');
    if (!target.ok) return;

    setIsGenerating(true);
    setModalType('none');
    setIssueConfigError(null);
    setActionFeedback(null);
    try {
      const year = activeCycle;
      const levelParam = selectedLevel === 'Total' ? null : selectedLevel;
      const certInfo = await issueCertificateInDB('grades', year, levelParam, target.targetUserId);

      const { default: autoTable } = await import('jspdf-autotable');
      const isTotal = selectedLevel === 'Total';
      const title = isTotal ? "CERTIFICADO DE NOTAS - HISTORIAL ACADÉMICO" : `CERTIFICADO DE NOTAS - ${selectedLevel.toUpperCase()}`;
      const doc = await createBasePDF(title);
      const margin = 25;

      const snapshotGrades = certInfo.snapshot.grades || [];
      const avg = certInfo.snapshot.average !== undefined ? Number(certInfo.snapshot.average).toFixed(1) : "0.0";

      doc.setFontSize(12);
      doc.setTextColor(20, 20, 20);
      
      doc.setFont("helvetica", "bold");
      doc.text("Estudiante:", margin, 85);
      doc.setFont("helvetica", "normal");
      doc.text(certInfo.holderName.toUpperCase(), margin + 30, 85);

      doc.setFont("helvetica", "bold");
      doc.text(`Promedio Ponderado ${isTotal ? 'General' : ''}: ${avg}`, margin, 92);

      const tableData = snapshotGrades.length > 0
        ? snapshotGrades.map(g => [
            isTotal ? g.subject : g.subject.replace(`(${selectedLevel})`, '').trim(),
            new Date(g.date).toLocaleDateString('es-CL'),
            Number(g.grade).toFixed(1)
          ])
        : [[`Sin notas registradas ${isTotal ? 'en el sistema' : 'para este nivel'}`, '-', '-']];

      autoTable(doc, {
        startY: 100,
        head: [['Módulo / Asignatura', 'Fecha', 'Nota']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [10, 51, 82], textColor: 255, halign: 'center' },
        columnStyles: { 
          0: { cellWidth: 100 }, 
          2: { fontStyle: 'bold', halign: 'center', cellWidth: 30 }
        },
        margin: { left: margin, right: margin }
      });

      await addQrCodeAndFooter(doc, certInfo.verificationCode, certInfo.verificationUrl);
      doc.save(`Notas_${isTotal ? 'Completo' : selectedLevel.replace('° ','')}_${certInfo.holderName.replace(/\s+/g, '_')}.pdf`);
      setActionFeedback({ type: 'success', text: `Certificado de Notas emitido (${certInfo.verificationCode}).` });
      refreshCertificates();
    } catch (e: any) {
      handleIssueError(e);
    } finally {
      setIsGenerating(false);
    }
  };

  const generateGraduation = async () => {
    const target = resolveEmissionTarget('graduation');
    if (!target.ok) return;

    setIsGenerating(true);
    setIssueConfigError(null);
    setActionFeedback(null);
    try {
      const year = activeCycle;
      const certInfo = await issueCertificateInDB('graduation', year, '6° Año Completo', target.targetUserId);

      const doc = await createBasePDF("CERTIFICADO DE EGRESO Y GRADUACIÓN");
      const width = doc.internal.pageSize.width;
      const margin = 25;
      const textWidth = width - (margin * 2);
      const bodyStart = 92;

      const modulesCount = certInfo.snapshot.approved_modules_count || 24;
      const totalHours = certInfo.snapshot.total_hours || (modulesCount * (instSettings.module_hours_default || 12));
      const avg = certInfo.snapshot.average && certInfo.snapshot.average > 0
        ? Number(certInfo.snapshot.average).toFixed(1)
        : null;

      doc.setFontSize(12);
      doc.setTextColor(20, 20, 20);
      doc.setFont("helvetica", "normal");
      doc.text("A quien corresponda:", margin, bodyStart);

      doc.text(
        "La Dirección Académica del Seminario Bíblico Logos certifica que el(la) estudiante:",
        margin,
        bodyStart + 14,
        { maxWidth: textWidth, align: "justify" }
      );

      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.setTextColor(10, 51, 82);
      doc.text(certInfo.holderName.toUpperCase(), margin, bodyStart + 34);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(12);
      doc.setTextColor(20, 20, 20);
      const parrafoEgreso = `Ha egresado satisfactoriamente del Plan Curricular de seis años (1° a 6° Año) de formación teológica y ministerial en nuestra institución, acreditando ${modulesCount} módulos curriculares con un total de ${totalHours} horas académicas${avg ? ` y un promedio general de ${avg}` : ''}.`;
      doc.text(parrafoEgreso, margin, bodyStart + 52, { maxWidth: textWidth, align: "justify", lineHeightFactor: 1.5 });

      doc.text(
        "Se otorga el presente Certificado de Egreso y Graduación para constancia ministerial, académica y los fines que el(la) interesado(a) estime pertinentes.",
        margin,
        bodyStart + 86,
        { maxWidth: textWidth, align: "justify", lineHeightFactor: 1.5 }
      );

      await addQrCodeAndFooter(doc, certInfo.verificationCode, certInfo.verificationUrl);
      doc.save(`Certificado_Egreso_${certInfo.holderName.replace(/\s+/g, '_')}.pdf`);
      setActionFeedback({ type: 'success', text: `Certificado de Egreso y Graduación emitido (${certInfo.verificationCode}).` });
      refreshCertificates();
    } catch (e: any) {
      handleIssueError(e);
    } finally {
      setIsGenerating(false);
    }
  };

  // Revocación de certificado por profesor
  const handleConfirmRevoke = async () => {
    if (!revokingCert) return;
    if (revokeReason.trim().length < 5) {
      setRevokeError('Por favor ingrese un motivo válido de al menos 5 caracteres.');
      return;
    }
    setIsRevoking(true);
    setRevokeError(null);
    try {
      const { data, error } = await supabase.rpc('revoke_certificate', {
        p_certificate_id: revokingCert.id,
        p_reason: revokeReason.trim()
      });

      if (error) {
        console.error('Error de Supabase al revocar certificado:', error);
        setRevokeError('No se pudo revocar el certificado. Intente nuevamente o contacte a administración.');
      } else if (data && data.status === 'success') {
        setActionFeedback({ type: 'success', text: data.message || 'Certificado revocado exitosamente.' });
        setRevokingCert(null);
        setRevokeReason('');
        setRevokeError(null);
        fetchIssuedCertificates();
      } else {
        console.error('Error de respuesta al revocar certificado:', data);
        setRevokeError(data?.message || 'No se pudo revocar el certificado. Intente nuevamente.');
      }
    } catch (e: any) {
      console.error('Excepción al revocar certificado:', e);
      setRevokeError('No se pudo revocar el certificado. Intente nuevamente o contacte a administración.');
    } finally {
      setIsRevoking(false);
    }
  };

  const filteredIssuedCerts = issuedCertificates.filter(c => {
    const term = certSearchTerm.toLowerCase().trim();
    if (!term) return true;
    return (
      (c.holder_name && c.holder_name.toLowerCase().includes(term)) ||
      (c.verification_code && c.verification_code.toLowerCase().includes(term)) ||
      (c.title && c.title.toLowerCase().includes(term))
    );
  });

  return (
    <div className="space-y-6 md:space-y-8 animate-fade-in relative">
      {/* Encabezado Institucional */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
            {sectionHdr?.eyebrow || 'Secretaría y Registro Digital'}
          </p>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
            {sectionHdr?.title || 'Certificados Verificables'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
            {sectionHdr?.subtitle || 'Emisión oficial con código QR y verificación pública en tiempo real.'}
          </p>
        </div>

        {/* Pestañas de Vista para Profesores/Admins */}
        {isTeacherOrAdmin && (
          <div className="flex sbl-glass-subtle p-1 rounded-2xl shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('request')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'request'
                  ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Emisión de Certificados
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('manage')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'manage'
                  ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Registro & Revocación
            </button>
          </div>
        )}
      </div>

      {actionFeedback && (
        <div
          role="alert"
          aria-live="polite"
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-bold animate-fade-in ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{actionFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-xs underline cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Alerta de Configuración Pendiente durante Emisión */}
      {issueConfigError && (
        <div className="p-5 bg-amber-500/12 dark:bg-amber-500/15 border border-amber-500/35 rounded-2xl flex items-start gap-4">
          <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1">
            <h4 className="font-bold text-sm text-amber-900 dark:text-amber-200">
              Aviso de Emisión
            </h4>
            <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
              {issueConfigError}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIssueConfigError(null)}
            className="text-amber-700 dark:text-amber-300 hover:underline font-bold text-xs cursor-pointer"
          >
            Entendido
          </button>
        </div>
      )}

      {activeTab === 'request' ? (
        !isTeacherOrAdmin && user.student_type === 'auditor' ? (
          <div className="p-8 sbl-panel rounded-3xl border-cyan-500/25 text-center space-y-4 max-w-2xl mx-auto">
            <Info className="w-12 h-12 text-sky-700 dark:text-cyan-300 mx-auto" />
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Modalidad Oyente / Libre
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Su cuenta está configurada bajo la modalidad de alumno oyente. Esta modalidad de acceso libre <strong>no contempla la emisión de certificados oficiales</strong>, historial de calificaciones ni comprobantes de matrícula.
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200/70 dark:border-white/10">
              Si requiere acceder a estos documentos, contacte a la administración para regularizar su situación como estudiante regular.
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {!isTeacherOrAdmin && (user.student_type === 'graduate' || user.academic_status === 'graduated') && (
              <div className="p-5 sm:p-6 sbl-panel rounded-3xl border border-violet-500/30 flex items-start gap-4">
                <div className="w-11 h-11 rounded-2xl bg-violet-500/15 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    Perfil Alumno Graduado (6° Año Completo)
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Como egresado del seminario, puedes descargar directamente tu <strong>Certificado de Egreso y Graduación</strong> con código QR verificable y tu concentración histórica de notas. Los certificados de alumno regular o aranceles en curso no aplican a este perfil.
                  </p>
                </div>
              </div>
            )}

            {isTeacherOrAdmin && (
              <div className="sbl-panel rounded-3xl p-5 sm:p-6 border border-cyan-500/25 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/15 text-sky-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                        Emisión Docente / Administrativa
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Selecciona un estudiante regular o graduado para generar y registrar su certificado oficial con QR.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-center">
                  <select
                    value={selectedTargetStudentId}
                    onChange={(e) => {
                      setSelectedTargetStudentId(e.target.value);
                      setIssueConfigError(null);
                    }}
                    aria-label="Seleccionar estudiante para emitir certificado"
                    className="w-full px-4 py-3 sbl-input-glass rounded-xl font-bold text-xs sm:text-sm outline-none cursor-pointer sbl-focus-ring"
                  >
                    <option value="">-- Seleccionar Estudiante ({eligibleStudents.length}) --</option>
                    {eligibleStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({s.student_type === 'graduate' || s.academic_status === 'graduated' ? 'Graduado · 6° Año' : `${s.current_group_level || s.year_level || 1}° Año`}){s.rut ? ` — ${s.rut}` : ''}
                      </option>
                    ))}
                  </select>
                  {selectedTargetStudent && (
                    <span className="px-3.5 py-2 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-black whitespace-nowrap">
                      Destinatario listo
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {/* Certificado de Egreso y Graduación (Graduados, 6° Año y Staff) */}
              {(isTeacherOrAdmin ||
                user.student_type === 'graduate' ||
                user.academic_status === 'graduated' ||
                Number(user.current_group_level || user.year_level || 1) >= 6) && (
                <div className="sbl-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between group border border-violet-500/25 sm:col-span-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-500/25 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <GraduationCap className="w-6 h-6" />
                      </div>
                      <div>
                        <span className="inline-block px-2.5 py-0.5 rounded-lg bg-violet-500/15 text-violet-800 dark:text-violet-300 text-[10px] font-black uppercase tracking-wider mb-1">
                          Egresados · 6° Año Completo
                        </span>
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                          Certificado de Egreso y Graduación
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
                          Acredita la finalización de los 6 años del plan teológico (24 módulos y horas académicas aprobadas) con código QR verificable.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isGenerating || (isTeacherOrAdmin && !selectedTargetStudentId)}
                      onClick={generateGraduation}
                      className="min-h-[44px] px-6 bg-violet-700 hover:bg-violet-800 dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider py-3 rounded-xl flex items-center justify-center gap-2 active:scale-95 transition-all shadow-md disabled:opacity-50 cursor-pointer sbl-focus-ring whitespace-nowrap shrink-0"
                    >
                      {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                      <span>Descargar Certificado de Egreso</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Alumno Regular */}
              {(isTeacherOrAdmin || user.student_type !== 'graduate') && (
              <div className="sbl-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between group">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-cyan-500/12 dark:bg-cyan-400/15 border border-cyan-500/20 text-sky-700 dark:text-cyan-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Alumno Regular</h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                      Acredita matrícula y vigencia académica en el ciclo en curso. Incluye QR verificable.
                    </p>
                  </div>
                </div>
                <button 
                  type="button"
                  disabled={isGenerating || (isTeacherOrAdmin && !selectedTargetStudentId)} 
                  onClick={generateRegularStudent} 
                  className="mt-6 min-h-[44px] w-full bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider py-3 rounded-xl flex items-center justify-center gap-2 hover:bg-[#0d4168] dark:hover:bg-[#ffe066] active:scale-95 transition-all shadow-md disabled:opacity-50 cursor-pointer sbl-focus-ring"
                >
                  {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  <span>Descargar PDF Verificable</span>
                </button>
              </div>
              )}

              {/* Certificado de Notas */}
              <div className="sbl-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between group">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/12 dark:bg-emerald-400/15 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <GraduationCap className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Certificado de Notas</h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                      Concentración de notas por nivel o historial general acumulado con promedio ponderado y QR.
                    </p>
                  </div>
                </div>
                <button 
                  type="button"
                  disabled={isGenerating || (isTeacherOrAdmin && !selectedTargetStudentId)} 
                  onClick={() => setModalType('grades')}
                  className="mt-6 min-h-[44px] w-full bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider py-3 rounded-xl flex items-center justify-center gap-2 hover:bg-[#0d4168] dark:hover:bg-[#ffe066] active:scale-95 transition-all shadow-md disabled:opacity-50 cursor-pointer sbl-focus-ring"
                >
                  <FileCheck className="w-4 h-4" />
                  <span>Elegir Nivel y Descargar</span>
                </button>
              </div>

              {/* Certificado Financiero */}
              {(isTeacherOrAdmin || user.student_type !== 'graduate') && (
              <div className="sbl-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between group">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/12 dark:bg-amber-400/15 border border-amber-500/25 text-amber-700 dark:text-amber-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <CreditCard className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Certificado Financiero</h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                      Estado de cuenta anual, cuotas canceladas y detalle vigente por ciclo académico.
                    </p>
                  </div>
                </div>
                <button 
                  type="button"
                  disabled={isGenerating || (isTeacherOrAdmin && !selectedTargetStudentId)} 
                  onClick={() => setModalType('financial')}
                  className="mt-6 min-h-[44px] w-full bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider py-3 rounded-xl flex items-center justify-center gap-2 hover:bg-[#0d4168] dark:hover:bg-[#ffe066] active:scale-95 transition-all shadow-md disabled:opacity-50 cursor-pointer sbl-focus-ring"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Elegir Ciclo y Descargar</span>
                </button>
              </div>
              )}

              {/* Certificado Matrícula */}
              {(isTeacherOrAdmin || user.student_type !== 'graduate') && (
              <div className="sbl-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between group">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-500/12 dark:bg-indigo-400/15 border border-indigo-500/25 text-indigo-700 dark:text-indigo-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <Award className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Certificado de Matrícula</h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                      Comprobante oficial de formalización e inscripción anual validado en tesorería.
                    </p>
                  </div>
                </div>
                <button 
                  type="button"
                  disabled={isGenerating || (isTeacherOrAdmin && !selectedTargetStudentId)} 
                  onClick={generateMatricula}
                  className="mt-6 min-h-[44px] w-full bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider py-3 rounded-xl flex items-center justify-center gap-2 hover:bg-[#0d4168] dark:hover:bg-[#ffe066] active:scale-95 transition-all shadow-md disabled:opacity-50 cursor-pointer sbl-focus-ring"
                >
                  {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  <span>Descargar PDF Verificable</span>
                </button>
              </div>
              )}
            </div>

            {/* SECCIÓN "MIS CERTIFICADOS VERIFICABLES" DEL ESTUDIANTE */}
            <div className="sbl-panel rounded-3xl p-6 sm:p-7 space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-cyan-500/12 dark:bg-cyan-400/15 border border-cyan-500/20 text-sky-700 dark:text-cyan-300">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                      Mis Certificados Verificables
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Historial de documentos digitales emitidos a su nombre.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={fetchStudentCertificates}
                  className="px-3.5 py-2 sbl-card-inner text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs flex items-center gap-2 hover:border-cyan-500/40 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStudentCerts ? 'animate-spin' : ''}`} />
                  <span>Actualizar Historial</span>
                </button>
              </div>

              {studentCertError ? (
                <div className="p-5 bg-amber-500/12 border border-amber-500/35 rounded-2xl text-center space-y-1">
                  <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 mx-auto" />
                  <p className="font-bold text-xs text-amber-900 dark:text-amber-200">{studentCertError}</p>
                </div>
              ) : isLoadingStudentCerts ? (
                <div className="py-8 text-center text-xs font-bold text-slate-600 dark:text-slate-400 flex flex-col items-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-sky-700 dark:text-cyan-300" />
                  <span>Cargando su historial de certificados...</span>
                </div>
              ) : studentCertificates.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <ShieldCheck className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">
                    Aún no ha emitido certificados verificables. Al descargar un certificado, aparecerá en este registro.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200/70 dark:border-white/10 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
                        <th className="py-3 px-3">Código</th>
                        <th className="py-3 px-3">Documento</th>
                        <th className="py-3 px-3">Año / Nivel</th>
                        <th className="py-3 px-3">Fecha Emisión</th>
                        <th className="py-3 px-3">Estado</th>
                        <th className="py-3 px-3 text-right">Verificación</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/10 text-xs font-medium">
                      {studentCertificates.map((cert) => (
                        <tr key={cert.id} className="hover:bg-cyan-500/5 dark:hover:bg-white/5 transition-colors">
                          <td className="py-3 px-3 font-mono font-bold text-sky-800 dark:text-[#fad02c] sbl-tabular">
                            {cert.verification_code}
                          </td>
                          <td className="py-3 px-3 font-bold text-slate-900 dark:text-slate-100">
                            {cert.title}
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300 text-[11px] sbl-tabular">
                            {cert.academic_year} {cert.level ? `(${cert.level})` : ''}
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300 text-[11px] sbl-tabular">
                            {new Date(cert.issued_at).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="py-3 px-3">
                            {cert.status === 'revoked' ? (
                              <span className="px-2.5 py-1 bg-rose-500/15 text-rose-700 dark:text-rose-300 rounded-lg text-[10px] font-black uppercase inline-block">
                                Revocado
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-lg text-[10px] font-black uppercase inline-block">
                                Vigente
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="inline-flex items-center gap-2 justify-end">
                              <a
                                href={`${getPublicAppUrl()}/?verify=${encodeURIComponent(cert.verification_code)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1.5 bg-cyan-500/12 dark:bg-cyan-400/15 hover:bg-[#0a3352] hover:text-white dark:hover:bg-[#fad02c] dark:hover:text-[#041423] text-sky-800 dark:text-cyan-200 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1"
                                title="Abrir verificación en nueva pestaña"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Verificar</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => handleCopyVerificationLink(cert.verification_code)}
                                className="px-3 py-1.5 sbl-card-inner hover:bg-[#0a3352] hover:text-white dark:hover:bg-[#fad02c] dark:hover:text-[#041423] text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer"
                                title="Copiar enlace de verificación pública"
                              >
                                {copiedCode === cert.verification_code ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    <span className="text-emerald-700 dark:text-emerald-400">¡Copiado!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copiar Enlace</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        /* VISTA DE GESTIÓN Y REVOCACIÓN DE CERTIFICADOS (PROFESORES / ADMINS) */
        <div className="space-y-6">
          <div className="sbl-panel rounded-3xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-500 dark:text-slate-400" />
                <input
                  type="text"
                  value={certSearchTerm}
                  onChange={e => setCertSearchTerm(e.target.value)}
                  placeholder="Buscar por alumno o código (SBL-)..."
                  className="w-full pl-10 pr-4 py-2.5 sbl-input-glass rounded-xl font-bold text-xs outline-none sbl-focus-ring"
                />
              </div>

              <button
                type="button"
                onClick={fetchIssuedCertificates}
                className="px-4 py-2 sbl-card-inner text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs flex items-center gap-2 hover:border-cyan-500/40 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCerts ? 'animate-spin' : ''}`} /> Actualizar
              </button>
            </div>

            {certError ? (
              <div className="p-6 bg-amber-500/12 border border-amber-500/35 rounded-2xl text-center space-y-2">
                <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400 mx-auto" />
                <p className="font-bold text-xs text-amber-900 dark:text-amber-200">{certError}</p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  La interfaz de la aplicación funciona correctamente.
                </p>
              </div>
            ) : isLoadingCerts ? (
              <div className="py-12 text-center text-xs font-bold text-slate-600 dark:text-slate-400 flex flex-col items-center gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-sky-700 dark:text-cyan-300" />
                <span>Cargando registro de certificados emitidos...</span>
              </div>
            ) : filteredIssuedCerts.length === 0 ? (
              <div className="py-12 text-center text-slate-600 dark:text-slate-400 text-xs italic">
                {certSearchTerm ? 'No se encontraron certificados con ese término.' : 'Aún no se han registrado emisiones en la base de datos.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/70 dark:border-white/10 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      <th className="py-3 px-3">Código</th>
                      <th className="py-3 px-3">Estudiante</th>
                      <th className="py-3 px-3">Documento</th>
                      <th className="py-3 px-3">Año</th>
                      <th className="py-3 px-3">Fecha Emisión</th>
                      <th className="py-3 px-3">Estado</th>
                      <th className="py-3 px-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/10 text-xs font-medium">
                    {filteredIssuedCerts.map((cert) => (
                      <tr key={cert.id} className="hover:bg-cyan-500/5 dark:hover:bg-white/5 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-sky-800 dark:text-[#fad02c] sbl-tabular">
                          {cert.verification_code}
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-slate-100">
                          {cert.holder_name}
                        </td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                          {cert.title}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300 text-[11px] sbl-tabular">
                          {cert.academic_year} {cert.level ? `(${cert.level})` : ''}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300 text-[11px] sbl-tabular">
                          {new Date(cert.issued_at).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="py-3 px-3">
                          {cert.status === 'revoked' ? (
                            <span className="px-2.5 py-1 bg-rose-500/15 text-rose-700 dark:text-rose-300 rounded-lg text-[10px] font-black uppercase">
                              Revocado
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-lg text-[10px] font-black uppercase">
                              Vigente
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {cert.status !== 'revoked' && (
                            <button
                              type="button"
                              onClick={() => {
                                setRevokingCert(cert);
                                setRevokeReason('');
                                setRevokeError(null);
                              }}
                              className="px-3 py-1 bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" /> Revocar
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN DE REVOCACIÓN */}
      {revokingCert && (
        <div 
          className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={() => !isRevoking && setRevokingCert(null)}
        >
          <div 
            className="sbl-glass-strong rounded-3xl p-6 sm:p-8 max-w-md w-full border border-rose-500/35 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <ShieldAlert className="w-7 h-7 shrink-0" />
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">Revocar Certificado</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">Código: <code className="font-mono text-rose-600 dark:text-rose-400">{revokingCert.verification_code}</code></p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Está a punto de revocar el certificado emitido a <strong className="text-slate-900 dark:text-white">{revokingCert.holder_name}</strong> ({revokingCert.title}). Esta acción inhabilitará permanentemente la validación pública del documento.
            </p>

            {revokeError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300">
                {revokeError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400 block">
                Motivo Institucional de Revocación (mínimo 5 caracteres)
              </label>
              <textarea
                value={revokeReason}
                onChange={e => {
                  setRevokeReason(e.target.value);
                  if (revokeError) setRevokeError(null);
                }}
                placeholder="Ej: Emisión duplicada por corrección de datos / Anulación de matrícula..."
                className="w-full p-3 sbl-input-glass rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-rose-500 h-20"
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={isRevoking}
                onClick={() => { setRevokingCert(null); setRevokeError(null); }}
                className="flex-1 py-2.5 sbl-card-inner text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs uppercase cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isRevoking || revokeReason.trim().length < 5}
                onClick={handleConfirmRevoke}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-black text-xs uppercase tracking-wider shadow-md disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isRevoking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />}
                Confirmar Revocación
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- MODALES DE SELECCIÓN --- */}

      {/* Modal Financiero */}
      {modalType === 'financial' && (
        <div 
          className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in" 
          onClick={() => setModalType('none')}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-financial-title"
        >
          <div 
            className="sbl-glass-strong rounded-3xl p-6 sm:p-8 max-w-sm w-full space-y-5" 
            onClick={e => e.stopPropagation()}
          >
            <div className="text-center space-y-1">
              <h3 id="modal-financial-title" className="text-xl font-bold text-slate-900 dark:text-white">Selecciona Periodo</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">¿De qué ciclo anual necesitas el certificado?</p>
            </div>
            <div className="space-y-2.5">
              {FINANCIAL_YEARS.map(year => (
                <button 
                  key={year} 
                  type="button"
                  onClick={() => generateFinancial(year)} 
                  className="w-full py-3.5 px-4 rounded-xl sbl-card-inner hover:bg-[#0a3352] hover:text-white dark:hover:bg-[#fad02c] dark:hover:text-[#041423] font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200 transition-colors cursor-pointer sbl-tabular"
                >
                  Ciclo Académico {year}
                </button>
              ))}
            </div>
            <button 
              type="button"
              onClick={() => setModalType('none')} 
              className="w-full py-2.5 text-slate-600 dark:text-slate-400 hover:text-rose-500 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Modal Notas */}
      {modalType === 'grades' && (
        <div 
          className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in" 
          onClick={() => setModalType('none')}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-grades-title"
        >
          <div 
            className="sbl-glass-strong rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-5" 
            onClick={e => e.stopPropagation()}
          >
            <div className="text-center space-y-1">
              <h3 id="modal-grades-title" className="text-xl font-bold text-slate-900 dark:text-white">Selecciona Nivel Académico</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">Selecciona el curso o solicita el historial completo.</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {LEVELS.map(level => (
                <button 
                  key={level} 
                  type="button"
                  onClick={() => generateGrades(level)} 
                  className="py-3 px-3 rounded-xl sbl-card-inner hover:bg-[#0a3352] hover:text-white dark:hover:bg-[#fad02c] dark:hover:text-[#041423] font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  {level}
                </button>
              ))}
              <button 
                type="button"
                onClick={() => generateGrades('Total')} 
                className="col-span-2 py-3 px-4 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider transition-colors shadow-sm cursor-pointer sbl-focus-ring"
              >
                Historial Completo (Todos los Años)
              </button>
            </div>
            <button 
              type="button"
              onClick={() => setModalType('none')} 
              className="w-full py-2.5 text-slate-600 dark:text-slate-400 hover:text-rose-500 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CertificatesSection;
