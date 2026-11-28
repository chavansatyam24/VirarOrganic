const businessTimeZone = 'Asia/Kolkata';
const offsetMinutes = 330;

function getBusinessDateParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: businessTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
}

export function businessDayStart(date = new Date()) {
  const { year, month, day } = getBusinessDateParts(date);
  return new Date(Date.UTC(year, month - 1, day) - offsetMinutes * 60_000);
}

export function businessMonthStart(date = new Date()) {
  const { year, month } = getBusinessDateParts(date);
  return new Date(Date.UTC(year, month - 1, 1) - offsetMinutes * 60_000);
}

export function parseBusinessDate(value) {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Object.assign(new Error('Follow-up date must use YYYY-MM-DD format'), { status: 400 });
  const [year, month, day] = value.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (utcDate.getUTCFullYear() !== year || utcDate.getUTCMonth() !== month - 1 || utcDate.getUTCDate() !== day) throw Object.assign(new Error('Follow-up date is invalid'), { status: 400 });
  return new Date(utcDate.getTime() - offsetMinutes * 60_000);
}

export const businessDayEnd = date => new Date(businessDayStart(date).getTime() + 24 * 60 * 60 * 1000);
