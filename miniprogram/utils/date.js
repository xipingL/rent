const i18n = require('../i18n/index');

function pad(n) {
  return String(n).padStart(2, '0');
}

function toDate(val) {
  if (!val) return null;
  if (val instanceof Date) return val;
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

function formatDate(val) {
  const d = toDate(val);
  if (!d) return '-';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDateTime(val) {
  const d = toDate(val);
  if (!d) return '-';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatTimeOnly(val) {
  const d = toDate(val);
  if (!d) return '09:00';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function addMonths(date, months) {
  const result = new Date(date.getTime());
  const originalDay = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(originalDay, lastDay));
  return result;
}

/**
 * 计算租赁结束时间：支持按月（自然月顺延）、按天、自定义年/月/日
 */
function calcExpireTime(startMs, { unit, value, custom }) {
  const start = new Date(startMs || Date.now());
  let end = new Date(start.getTime());

  if (unit === 'month') {
    end = addMonths(start, Number(value) || 1);
  } else if (unit === 'day') {
    end = new Date(start.getTime() + (Number(value) || 1) * 86400000);
  } else if (unit === 'custom' && custom) {
    const years = Number(custom.years) || 0;
    const months = Number(custom.months) || 0;
    const days = Number(custom.days) || 0;
    end = addMonths(start, years * 12 + months);
    end = new Date(end.getTime() + days * 86400000);
  } else {
    end = new Date(start.getTime() + (Number(value) || 1) * 86400000);
  }

  const durationDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
  return { expireTime: end.getTime(), durationDays };
}

function calcRemainingInfo(expireVal) {
  const expire = toDate(expireVal);
  if (!expire) return { expired: false, text: i18n.t('common.unknown') };
  const diff = expire.getTime() - Date.now();
  const abs = Math.abs(diff);
  const days = Math.floor(abs / 86400000);
  const hours = Math.floor((abs % 86400000) / 3600000);
  const minutes = Math.floor((abs % 3600000) / 60000);

  const isZh = i18n.getLang() === 'zh';
  const dU = i18n.t('common.dayUnit');
  const hU = i18n.t('common.hourUnit');
  const mU = i18n.t('common.minuteUnit');

  const parts = [];
  if (days > 0) parts.push(isZh ? `${days}${dU}` : `${days} ${dU}`);
  if (hours > 0) parts.push(isZh ? `${hours}${hU}` : `${hours} ${hU}`);
  if (minutes > 0 || parts.length === 0) parts.push(isZh ? `${minutes}${mU}` : `${minutes} ${mU}`);

  return {
    expired: diff < 0,
    text: parts.join(isZh ? '' : ' '),
  };
}

function getStartOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function getStartOfWeek() {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const d = new Date(now);
  d.setDate(now.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getStartOfMonth() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
}

module.exports = {
  toDate,
  formatDate,
  formatDateTime,
  formatTimeOnly,
  calcExpireTime,
  calcRemainingInfo,
  getStartOfToday,
  getStartOfWeek,
  getStartOfMonth,
};
