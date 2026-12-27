Component({
  options: {
    multipleSlots: true,
  },
  properties: {
    title: { type: String, value: '' },
    subtitle: { type: String, value: '' },
    showBack: { type: Boolean, value: false },
    bg: { type: String, value: '#e8ebe6' },
    dark: { type: Boolean, value: false },
  },
  data: {
    statusBarHeight: 20,
    navContentHeight: 44,
  },
  lifetimes: {
    attached() {
      const app = getApp();
      const sys = (app && app.globalData && app.globalData.systemInfo) || {};
      this.setData({
        statusBarHeight: sys.statusBarHeight || 20,
        navContentHeight: sys.navContentHeight || 44,
      });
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
