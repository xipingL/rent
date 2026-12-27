function isValidPhone(phone) {
  return /^1[3-9]\d{9}$/.test(String(phone || '').trim());
}

function isValidIdCard(idNo) {
  const val = String(idNo || '').trim();
  if (!val) return true; // 身份证号选填时放行
  return /(^\d{15}$)|(^\d{17}(\d|X|x)$)/.test(val);
}

function toastError(title) {
  wx.showToast({ title, icon: 'none', duration: 2200 });
  return false;
}

function sanitizePhone(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 11);
}

module.exports = {
  isValidPhone,
  isValidIdCard,
  toastError,
  sanitizePhone,
};
