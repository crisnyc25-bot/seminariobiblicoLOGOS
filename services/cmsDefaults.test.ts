import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SITE_CMS_CONFIG,
  interpolateCmsTokens,
  mergeSiteCmsConfig,
  sanitizeSafeHref,
} from './cmsDefaults';
import { sanitizeCmsValueServer } from '../server/routes/cmsRoutes';

test('sanitizeSafeHref bloquea esquemas peligrosos y permite enlaces válidos', () => {
  assert.equal(sanitizeSafeHref('javascript:alert(1)', '#'), '#');
  assert.equal(sanitizeSafeHref('  JaVaScRiPt:void(0)', '/fallback'), '/fallback');
  assert.equal(sanitizeSafeHref('data:text/html,<script>alert(1)</script>', '#'), '#');
  assert.equal(sanitizeSafeHref('vbscript:msgbox(1)', '#'), '#');
  assert.equal(sanitizeSafeHref('', '#'), '#');

  assert.equal(sanitizeSafeHref('https://seminario.cl/recurso', '#'), 'https://seminario.cl/recurso');
  assert.equal(sanitizeSafeHref('http://localhost:3000/test', '#'), 'http://localhost:3000/test');
  assert.equal(sanitizeSafeHref('mailto:secretaria@logos.cl', '#'), 'mailto:secretaria@logos.cl');
  assert.equal(sanitizeSafeHref('/assets/aistudio/logo.png', '#'), '/assets/aistudio/logo.png');
  assert.equal(sanitizeSafeHref('#inscripcion', '#'), '#inscripcion');
});

test('interpolateCmsTokens reemplaza variables dinámicas académicas y de aranceles', () => {
  const template =
    'Ciclo {{academic_year}}: Matrícula {{ enrollment_fee }} y mensualidad {{monthly_fee}} ({{ billing_months }}).';
  const result = interpolateCmsTokens(template, {
    academicYear: 2027,
    enrollmentFee: '$12.000',
    monthlyFee: '$9.500',
    billingMonths: 'Marzo a Diciembre',
  });
  assert.equal(
    result,
    'Ciclo 2027: Matrícula $12.000 y mensualidad $9.500 (Marzo a Diciembre).'
  );
  assert.equal(interpolateCmsTokens(undefined, {}), '');
});

test('mergeSiteCmsConfig preserva estructura completa y aplica ediciones parciales', () => {
  const fromInvalid = mergeSiteCmsConfig(null);
  assert.equal(fromInvalid.brand.institutionName, DEFAULT_SITE_CMS_CONFIG.brand.institutionName);

  const merged = mergeSiteCmsConfig({
    brand: { institutionName: 'Seminario Editado' },
    landing: {
      sectionVisibility: { faq: false },
      hero: { slogan: 'Nuevo lema ministerial' },
    },
    portal: {
      hubTitle: 'Explorar Campus',
      documents: [{ id: 'doc-custom', title: 'Guía', url: 'https://example.com', description: 'Desc', category: 'General', size: 'PDF' }],
    },
  });

  assert.equal(merged.brand.institutionName, 'Seminario Editado');
  assert.equal(merged.brand.slogan, DEFAULT_SITE_CMS_CONFIG.brand.slogan);
  assert.equal(merged.landing.sectionVisibility.faq, false);
  assert.equal(merged.landing.sectionVisibility.historia, true);
  assert.equal(merged.landing.hero.slogan, 'Nuevo lema ministerial');
  assert.equal(merged.landing.hero.ctaApplyLabel, DEFAULT_SITE_CMS_CONFIG.landing.hero.ctaApplyLabel);
  assert.equal(merged.portal.hubTitle, 'Explorar Campus');
  assert.equal(merged.portal.documents.length, 1);
});

test('sanitizeCmsValueServer protege contra prototype pollution, profundidad excesiva y URLs inseguras', () => {
  const malicious = JSON.parse(
    '{"__proto__":{"polluted":true},"constructor":{"bad":1},"brand":{"ctaHref":"javascript:evil()","imageUrl":"data:image/png;base64,abc","href":"https://logos.cl/ok"}}'
  );
  const sanitized = sanitizeCmsValueServer(malicious) as Record<string, any>;

  assert.equal(({} as any).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized, 'constructor'), false);
  assert.equal(sanitized.brand.ctaHref, '#');
  assert.equal(sanitized.brand.imageUrl, '');
  assert.equal(sanitized.brand.href, 'https://logos.cl/ok');

  const deep: any = { level: 0 };
  let cursor = deep;
  for (let i = 1; i <= 12; i++) {
    cursor.nested = { level: i };
    cursor = cursor.nested;
  }
  const truncated = sanitizeCmsValueServer(deep) as any;
  let ptr = truncated;
  let maxObservedDepth = 0;
  while (ptr && typeof ptr === 'object' && ptr.nested !== undefined) {
    ptr = ptr.nested;
    maxObservedDepth++;
  }
  assert.ok(maxObservedDepth <= 8);
});
