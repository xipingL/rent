const i18n = require('../../i18n/index');

Component({
  properties: {
    variant: { type: String, value: 'light' }, // 'light' | 'dark'
    compact: { type: Boolean, value: false },
  },

  data: {
    lang: 'zh',
    label: '简体中文',
    shortLabel: '中文',
  },

  lifetimes: {
    attached() {
      this.syncLang();
      this._unsub = i18n.subscribe(() => {
        this.syncLang();
      });
    },
    detached() {
      if (this._unsub) {
        this._unsub();
        this._unsub = null;
      }
    },
  },

  methods: {
    syncLang() {
      const lang = i18n.getLang();
      const meta = i18n.getLangMeta(lang);
      this.setData({
        lang,
        label: meta.label,
        shortLabel: meta.shortLabel,
      });
    },

    onTap() {
      i18n.openLanguagePicker((nextLang) => {
        this.syncLang();
        this.triggerEvent('change', { lang: nextLang });
      });
    },
  },
});
