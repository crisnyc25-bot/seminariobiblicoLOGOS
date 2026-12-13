import { useEffect, useState } from 'react';
import {
  FinancialAgreementScope,
  FinancialAgreementType,
  StudentFinancialAgreement,
} from '../types';
import { authFetch } from './authFetch';

export const AGREEMENT_TYPE_META: Record<
  FinancialAgreementType,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  scholarship: {
    label: 'Beca Académica / Pastoral',
    shortLabel: 'Beca',
    badgeClass:
      'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-500/35',
  },
  family_discount: {
    label: 'Descuento Familiar',
    shortLabel: 'Descuento Familiar',
    badgeClass:
      'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
  },
  fixed_fee: {
    label: 'Arancel Especial Fijo',
    shortLabel: 'Arancel Fijo',
    badgeClass:
      'bg-cyan-500/15 text-sky-900 dark:text-cyan-200 border-cyan-500/35',
  },
  payment_agreement: {
    label: 'Convenio de Pago',
    shortLabel: 'Convenio',
    badgeClass:
      'bg-amber-500/15 text-amber-900 dark:text-[#fad02c] border-amber-500/35',
  },
};

export const AGREEMENT_SCOPE_LABELS: Record<FinancialAgreementScope, string> = {
  monthly: 'Solo Mensualidad',
  enrollment: 'Solo Matrícula',
  both: 'Matrícula y Mensualidad',
};

export function doesAgreementApplyToCategory(
  agreement: StudentFinancialAgreement | null | undefined,
  category: 'enrollment' | 'monthly',
  referenceYear?: number
): boolean {
  if (!agreement || !agreement.is_active) return false;
  if (
    referenceYear &&
    agreement.academic_year &&
    Number(agreement.academic_year) !== Number(referenceYear)
  ) {
    return false;
  }
  if (agreement.applies_to === 'both') return true;
  return agreement.applies_to === category;
}

export function computeEffectiveFeeCLP(
  baseClp: number,
  agreement: StudentFinancialAgreement | null | undefined,
  category: 'enrollment' | 'monthly',
  referenceYear?: number
): {
  effectiveClp: number;
  hasDiscount: boolean;
  savedClp: number;
} {
  const safeBase = Math.max(0, Math.round(Number(baseClp) || 0));
  if (!doesAgreementApplyToCategory(agreement, category, referenceYear) || !agreement) {
    return { effectiveClp: safeBase, hasDiscount: false, savedClp: 0 };
  }

  let effective = safeBase;
  const customFee =
    category === 'enrollment'
      ? agreement.custom_enrollment_clp
      : agreement.custom_monthly_clp;

  if (customFee !== null && customFee !== undefined && Number.isFinite(Number(customFee))) {
    effective = Math.max(0, Math.round(Number(customFee)));
  } else if (Number(agreement.discount_percent) > 0) {
    const pct = Math.min(100, Math.max(0, Number(agreement.discount_percent)));
    effective = Math.max(0, Math.round(safeBase * (1 - pct / 100)));
  }

  const savedClp = Math.max(0, safeBase - effective);
  return {
    effectiveClp: effective,
    hasDiscount: effective < safeBase,
    savedClp,
  };
}

export function useMyFinancialAgreement(userId?: string | null): {
  agreement: StudentFinancialAgreement | null;
  agreements: StudentFinancialAgreement[];
  loading: boolean;
} {
  const [agreement, setAgreement] = useState<StudentFinancialAgreement | null>(null);
  const [agreements, setAgreements] = useState<StudentFinancialAgreement[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(userId));

  useEffect(() => {
    if (!userId) {
      setAgreement(null);
      setAgreements([]);
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);

    authFetch('/api/my/financial-agreement')
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json().catch(() => null);
      })
      .then((data) => {
        if (!mounted || !data) return;
        const list = Array.isArray(data.agreements) ? data.agreements : [];
        setAgreements(list);
        setAgreement(data.agreement || list[0] || null);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [userId]);

  return { agreement, agreements, loading };
}

export interface SaveFinancialAgreementInput {
  id?: string;
  user_id: string;
  agreement_type: FinancialAgreementType;
  title: string;
  discount_percent: number;
  custom_enrollment_clp?: number | null;
  custom_monthly_clp?: number | null;
  applies_to: FinancialAgreementScope;
  academic_year: number;
  valid_from?: string | null;
  valid_until?: string | null;
  installments_note?: string | null;
  notes?: string | null;
  is_active: boolean;
}

export const financialAgreementService = {
  async listAdmin(): Promise<{
    agreements: StudentFinancialAgreement[];
    migrationPending: boolean;
  }> {
    const res = await authFetch('/api/admin/financial-agreements');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'No se pudo cargar el registro de becas y convenios.');
    }
    return {
      agreements: Array.isArray(data.agreements) ? data.agreements : [],
      migrationPending: Boolean(data.migrationPending),
    };
  },

  async saveAdmin(input: SaveFinancialAgreementInput): Promise<{
    agreement: StudentFinancialAgreement;
    migrationPending: boolean;
  }> {
    const res = await authFetch('/api/admin/financial-agreements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.agreement) {
      throw new Error(data?.error || 'No se pudo guardar el beneficio o convenio.');
    }
    return {
      agreement: data.agreement as StudentFinancialAgreement,
      migrationPending: Boolean(data.migrationPending),
    };
  },

  async deleteAdmin(id: string): Promise<{ migrationPending: boolean }> {
    const res = await authFetch(`/api/admin/financial-agreements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'No se pudo eliminar el convenio.');
    }
    return { migrationPending: Boolean(data.migrationPending) };
  },
};
