const app = getApp();
const statsService = require('../../services/stats');
const carService = require('../../services/car');
const rentalService = require('../../services/rental');
const i18n = require('../../i18n/index');
const { calcRemainingInfo } = require('../../utils/date');

Page({
  data: {
    lang: i18n.getLang(),
    langLabel: i18n.getLangMeta().label,
    languages: i18n.LANGUAGES,
    i18n: i18n.getDict(),
    loading: true,
    storeName: i18n.t('common.storeDefault'),
    demoMode: false,
    todayStats: {
      totalCars: 0,
      idleCars: 0,
      rentingCars: 0,
      pendingSettle: 0,
      maintenanceCars: 0,
      soldCars: 0,
      todayOrders: 0,
    },
    overdueTitleText: i18n.t('home.overdueTitle', { count: 1 }),
    todayOrdersText: i18n.t('home.todayOrders', { count: 0 }),
    featuredCars: [],
    urgentOrder: null,
  },

  onLoad() {
    this._unsubI18n = i18n.subscribe(() => {
      i18n.applyI18n(this);
      this.refreshDynamicTexts();
    });
  },

  onUnload() {
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  buildDynamicTexts(todayStats) {
    const stats = todayStats || this.data.todayStats || {};
    return {
      overdueTitleText: i18n.t('home.overdueTitle', { count: stats.pendingSettle || 1 }),
      todayOrdersText: i18n.t('home.todayOrders', { count: stats.todayOrders || 0 }),
    };
  },

  refreshDynamicTexts() {
    const patch = {
      ...this.buildDynamicTexts(this.data.todayStats),
      storeName: (app.globalData.store && app.globalData.store.storeName) || i18n.t('common.storeDefault'),
    };
    const urgent = this.data.urgentOrder;
    if (urgent && urgent.expireTime) {
      const info = calcRemainingInfo(urgent.expireTime);
      patch.urgentOrder = { ...urgent, remainingText: info.text };
    }
    this.setData(patch);
  },

  async onShow() {
    i18n.applyI18n(this);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ active: 0 });
    }
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;

    this.setData({
      storeName: (app.globalData.store && app.globalData.store.storeName) || i18n.t('common.storeDefault'),
      demoMode: app.globalData.demoMode,
      ...this.buildDynamicTexts(this.data.todayStats),
    });
    this.loadSummary();
  },

  async loadSummary() {
    try {
      const [{ todayStats }, cars] = await Promise.all([
        statsService.getStatsBundle(),
        carService.listCars(false),
      ]);

      const carsMap = {};
      cars.forEach((c) => {
        carsMap[c._id] = c;
      });

      let urgentOrder = null;
      try {
        const activeOrders = await rentalService.listActiveOrdersByCar(carsMap);
        urgentOrder = activeOrders.find((o) => o.isPending) || null;
      } catch (e) {
        urgentOrder = null;
      }

      this.setData({
        loading: false,
        todayStats,
        ...this.buildDynamicTexts(todayStats),
        featuredCars: cars.slice(0, 6),
        urgentOrder,
      });
    } catch (err) {
      console.error('加载首页数据失败:', err);
      this.setData({ loading: false });
    }
  },

  async onPullDownRefresh() {
    await this.loadSummary();
    wx.stopPullDownRefresh();
  },

  goToGarage() {
    wx.navigateTo({ url: '/subPackages/car/pages/garage/garage' });
  },

  goToGarageByStatus(e) {
    const status = e.currentTarget.dataset.status;
    if (status === undefined || status === '') {
      this.goToGarage();
      return;
    }
    wx.navigateTo({ url: `/subPackages/car/pages/garage/garage?status=${status}` });
  },

  goToCarAdd() {
    wx.navigateTo({ url: '/subPackages/car/pages/car-add/car-add' });
  },

  goToRental() {
    wx.navigateTo({ url: '/subPackages/car/pages/garage/garage?selectMode=rental' });
  },

  goToRenew() {
    wx.navigateTo({ url: '/subPackages/car/pages/garage/garage?selectMode=renew' });
  },

  goToSettle() {
    wx.navigateTo({ url: '/subPackages/car/pages/garage/garage?selectMode=settle' });
  },

  goToSale() {
    wx.navigateTo({ url: '/subPackages/car/pages/garage/garage?selectMode=sale' });
  },

  goToCarDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/subPackages/car/pages/garage-detail/garage-detail?id=${id}` });
  },

  goToCarRental(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/subPackages/business/pages/rental/rental?id=${id}` });
  },

  goToCarSale(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/subPackages/business/pages/sale/sale?id=${id}` });
  },

  goToCarRenew(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/subPackages/business/pages/renew/renew?id=${id}` });
  },

  goToCarSettle(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/subPackages/business/pages/settle/settle?id=${id}` });
  },

  goToQueryCenter() {
    wx.navigateTo({ url: '/subPackages/business/pages/query-center/query-center' });
  },

  goToOperationLog() {
    wx.navigateTo({ url: '/subPackages/business/pages/operation-log/operation-log' });
  },

  goToStats() {
    wx.switchTab({ url: '/pages/stats/stats' });
  },

  goToOrders() {
    wx.switchTab({ url: '/pages/orders/orders' });
  },
});
