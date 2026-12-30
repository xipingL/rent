// app.js — YeaRent 二手电动车合规管理与租赁系统 (v2.0)
const { CLOUD_ENV } = require('./config/constants');
const authService = require('./services/auth');
const i18n = require('./i18n/index');

App({
  globalData: {
    env: CLOUD_ENV,
    demoMode: !CLOUD_ENV,
    lang: i18n.getLang(),
    openId: null,
    userInfo: null,
    role: 'merchant', // 'merchant' | 'admin'
    store: null,      // 当前门店认证记录
    storeId: null,
    systemInfo: null,
  },

  _readyPromise: null,

  onLaunch() {
    this.globalData.lang = i18n.getLang();
    // 读取窗口与胶囊尺寸，供自定义 nav-header 精准适配
    try {
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      const statusBarHeight = win.statusBarHeight || 20;
      const navContentHeight = menu
        ? (menu.top - statusBarHeight) * 2 + menu.height
        : 44;
      this.globalData.systemInfo = {
        statusBarHeight,
        navContentHeight,
        navTotalHeight: statusBarHeight + navContentHeight,
        windowWidth: win.windowWidth || 375,
      };
    } catch (e) {
      this.globalData.systemInfo = {
        statusBarHeight: 20,
        navContentHeight: 44,
        navTotalHeight: 64,
        windowWidth: 375,
      };
    }

    if (!this.globalData.demoMode && wx.cloud) {
      wx.cloud.init({
        env: this.globalData.env,
        traceUser: true,
      });
    }

    this._readyPromise = this.bootstrap();
  },

  async bootstrap() {
    try {
      const session = await authService.initSession(this.globalData.demoMode);
      this.globalData.openId = session.openId;
      this.globalData.userInfo = session.userInfo;
      this.globalData.role = session.role;
      this.globalData.store = session.store;
      this.globalData.storeId = session.store ? session.store._id : null;
      return session;
    } catch (err) {
      console.error('应用初始化失败:', err);
      return null;
    }
  },

  waitForReady() {
    if (!this._readyPromise) {
      this._readyPromise = this.bootstrap();
    }
    return this._readyPromise;
  },

  async refreshStore() {
    const store = await authService.getMyStore(this.globalData.openId, this.globalData.demoMode);
    this.globalData.store = store;
    this.globalData.storeId = store ? store._id : null;
    return store;
  },

  /**
   * 门禁检查：所有门店业务页面 onShow 调用
   * - 管理员自动跳转审核工作台
   * - 未通过认证的门店强制停留 auth-gate
   */
  async ensureMerchantAccess() {
    await this.waitForReady();
    if (this.globalData.role === 'admin') {
      wx.reLaunch({ url: '/subPackages/admin/pages/admin-home/admin-home' });
      return false;
    }
    if (!this.globalData.store || this.globalData.store.status !== 'approved') {
      wx.reLaunch({ url: '/pages/auth-gate/auth-gate' });
      return false;
    }
    return true;
  },
});
