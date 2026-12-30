const zh = require('./zh');
const ky = require('./ky');
const uz = require('./uz');

const STORAGE_KEY = 'yearent_lang';
const DEFAULT_LANG = 'zh';

const LANGUAGES = [
  { code: 'zh', label: '简体中文', shortLabel: '中文', nativeDesc: '汉语（默认）' },
  { code: 'ky', label: 'Кыргызча', shortLabel: 'Кыр', nativeDesc: '吉尔吉斯语' },
  { code: 'uz', label: 'O‘zbekcha', shortLabel: 'O‘zb', nativeDesc: '乌兹别克语' },
];

const DICTS = { zh, ky, uz };

let currentLang = null;
const listeners = new Set();

function normalizeLang(code) {
  return DICTS[code] ? code : DEFAULT_LANG;
}

function getLang() {
  if (currentLang && DICTS[currentLang]) return currentLang;
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const saved = wx.getStorageSync(STORAGE_KEY);
      currentLang = normalizeLang(saved);
      return currentLang;
    }
  } catch (e) {
    // 忽略存储读取异常
  }
  currentLang = DEFAULT_LANG;
  return currentLang;
}

function getLangMeta(code) {
  const lang = normalizeLang(code || getLang());
  return LANGUAGES.find((item) => item.code === lang) || LANGUAGES[0];
}

function getDict(code) {
  const lang = normalizeLang(code || getLang());
  return DICTS[lang] || DICTS[DEFAULT_LANG];
}

function resolvePath(obj, path) {
  if (!obj || !path) return undefined;
  const parts = String(path).split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i += 1) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[parts[i]];
  }
  return cur;
}

function interpolate(template, params) {
  if (typeof template !== 'string' || !params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    params[k] !== undefined && params[k] !== null ? String(params[k]) : ''
  );
}

function t(keyPath, params, code) {
  const lang = normalizeLang(code || getLang());
  let val = resolvePath(DICTS[lang], keyPath);
  if (val === undefined) {
    val = resolvePath(DICTS[DEFAULT_LANG], keyPath);
  }
  if (typeof val === 'string') {
    return interpolate(val, params);
  }
  return val !== undefined ? val : keyPath;
}

function setLang(code) {
  const next = normalizeLang(code);
  const changed = next !== getLang();
  currentLang = next;
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(STORAGE_KEY, next);
    }
  } catch (e) {
    // 忽略存储写入异常
  }

  try {
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && app.globalData) {
      app.globalData.lang = next;
    }
  } catch (e) {
    // 忽略 getApp 未就绪
  }

  if (changed) {
    const dict = getDict(next);
    const meta = getLangMeta(next);
    listeners.forEach((fn) => {
      try {
        fn(next, dict, meta);
      } catch (err) {
        console.error('i18n listener error:', err);
      }
    });
  }
  return next;
}

function subscribe(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function applyI18n(target) {
  if (!target || typeof target.setData !== 'function') return;
  const lang = getLang();
  const meta = getLangMeta(lang);
  target.setData({
    lang,
    langLabel: meta.label,
    langShortLabel: meta.shortLabel,
    languages: LANGUAGES,
    i18n: getDict(lang),
  });
  if (typeof target.getTabBar === 'function' && target.getTabBar()) {
    const tabBar = target.getTabBar();
    if (typeof tabBar.refreshI18n === 'function') {
      tabBar.refreshI18n();
    }
  }
}

function openLanguagePicker(onChanged) {
  const cur = getLang();
  const itemList = LANGUAGES.map((item) =>
    item.code === cur ? `${item.label} ✓` : item.label
  );
  if (typeof wx === 'undefined' || !wx.showActionSheet) return;
  wx.showActionSheet({
    itemList,
    success: (res) => {
      const picked = LANGUAGES[res.tapIndex];
      if (!picked) return;
      const prev = getLang();
      setLang(picked.code);
      if (picked.code !== prev && wx.showToast) {
        wx.showToast({ title: t('common.langSwitched'), icon: 'none' });
      }
      if (typeof onChanged === 'function') {
        onChanged(picked.code);
      }
    },
  });
}

module.exports = {
  STORAGE_KEY,
  DEFAULT_LANG,
  LANGUAGES,
  DICTS,
  getLang,
  setLang,
  getLangMeta,
  getDict,
  t,
  subscribe,
  applyI18n,
  openLanguagePicker,
};
