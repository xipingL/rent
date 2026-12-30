const i18n = require('../../i18n/index');

Component({
  options: {
    multipleSlots: true,
  },
  properties: {
    title: { type: String, value: '' },
    subtitle: { type: String, value: '' },
    showBack: { type: Boolean, value: false },
    bg: { type: String, value: 'rgba(245, 245, 247, 0.88)' },
    dark: { type: Boolean, value: false },
    border: { type: Boolean, value: true },
  },
  data: {
    statusBarHeight: 20,
    navContentHeight: 44,
    backText: i18n.t('common.back'),
  },
  lifetimes: {
    attached() {
      const app = getApp();
      const sys = (app && app.globalData && app.globalData.systemInfo) || {};
      this.setData({
        statusBarHeight: sys.statusBarHeight || 20,
        navContentHeight: sys.navContentHeight || 44,
        backText: i18n.t('common.back'),
      });
      this._unsub = i18n.subscribe(() => {
        this.setData({ backText: i18n.t('common.back') });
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
    onBack() {
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack();
      } else {
        wx.switchTab({ url: '/pages/home/home' });
      }
      this.triggerEvent('back');
    },
  },
});
