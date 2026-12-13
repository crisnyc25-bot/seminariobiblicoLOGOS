// Configuración de Año Académico y Versión del Portal
const parsedYear = Number(((import.meta as any).env?.VITE_ACADEMIC_YEAR) || 2026);
export const ACADEMIC_YEAR: number = !isNaN(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : 2026;
export const ACADEMIC_YEAR_STRING: string = String(ACADEMIC_YEAR);
export const PORTAL_VERSION = '2.0';
export const PORTAL_LABEL = 'Portal Académico SBL';
