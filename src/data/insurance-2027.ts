// General full-time tiers only. NHI provisional, see sources on tool page.
import { healthGrades2026 } from './insurance-2026';
export const healthGrades2027 = [30900, ...healthGrades2026.slice(2)];
export const laborGrades2027 = healthGrades2027.filter(w => w <= 45800);
export const pensionGrades2027 = healthGrades2027.filter(w => w <= 150000);
export const accidentGrades2027 = healthGrades2027.filter(w => w <= 72800);
