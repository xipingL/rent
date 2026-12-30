const app = getApp();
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
    refreshing: false,
    pendingOrders: [],
    rentingOrders: [],
    highlightId: '',
    scrollIntoId: '',
  },

  _timer: null,

  decorateOrder(o) {
    const info = calcRemainingInfo(o.expireTime);
    return {
      ...o,
      remainingText: info.text,
      expired: info.expired,
      isPending: o.isPending || info.expired,
      renewedChipText: o.renewCount > 0 ? i18n.t('orders.renewedChip', { count: o.renewCount }) : '',
    };
  },

  onLoad(options) {
    if (options && options.id) {
      this._targetOrderId = options.id;
    }
    this._unsubI18n = i18n.subscribe(() => {
      i18n.applyI18n(this);
      this.setData({
        pendingOrders: this.data.pendingOrders.map((o) => this.decorateOrder(o)),
        rentingOrders: this.data.rentingOrders.map((o) => this.decorateOrder(o)),
      });
    });
  },

  async onShow() {
    i18n.applyI18n(this);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ active: 1 });
    }
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;

    await this.loadOrders();
    this.startTimer();
  },

  onHide() {
    this.stopTimer();
  },

  onUnload() {
    this.stopTimer();
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  async loadOrders() {
    try {
      const cars = await carService.listCars(false);
      const carsMap = {};
      cars.forEach((c) => { carsMap[c._id] = c; });

      const active = await rentalService.listActiveOrdersByCar(carsMap);
      const decorated = active.map((o) => this.decorateOrder(o));
      const pendingOrders = decorated.filter((o) => o.isPending);
      const rentingOrders = decorated.filter((o) => !o.isPending);

      this.setData(
        {
          loading: false,
          pendingOrders,
          rentingOrders,
        },
        () => {
          if (this._targetOrderId) {
            this.scrollToOrder(this._targetOrderId);
            this._targetOrderId = null;
          }
        }
      );
    } catch (err) {
      console.error('加载订单监控失败:', err);
      this.setData({ loading: false });
      wx.showToast({ title: i18n.t('orders.loadErr'), icon: 'none' });
    }
  },

  scrollToOrder(orderId) {
    this.setData({
      highlightId: orderId,
      scrollIntoId: `order-${orderId}`,
    });
    setTimeout(() => {
      this.setData({ highlightId: '' });
    }, 3000);
  },

  async onPullRefresh() {
    if (this.data.refreshing) return;
    this.setData({ refreshing: true });
    await this.loadOrders();
    this.setData({ refreshing: false });
  },

  startTimer() {
    this.stopTimer();
    this._timer = setInterval(() => {
      const nextPending = this.data.pendingOrders.map((o) => this.decorateOrder(o));
      const nextRenting = [];
      this.data.rentingOrders.forEach((o) => {
        const updated = this.decorateOrder(o);
        if (updated.expired) {
          nextPending.push(updated);
        } else {
          nextRenting.push(updated);
        }
      });

      this.setData({ pendingOrders: nextPending, rentingOrders: nextRenting });
    }, 60000);
  },

  stopTimer() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  onCallRenter(e) {
    const phone = e.currentTarget.dataset.phone;
    if (!phone || phone === '-') return;
    wx.makePhoneCall({ phoneNumber: String(phone) });
  },

  goToRenew(e) {
    const carId = e.currentTarget.dataset.carId;
    wx.navigateTo({ url: `/subPackages/business/pages/renew/renew?id=${carId}` });
  },

  goToSettle(e) {
    const carId = e.currentTarget.dataset.carId;
    wx.navigateTo({ url: `/subPackages/business/pages/settle/settle?id=${carId}` });
  },

  goToDetail(e) {
    const carId = e.currentTarget.dataset.carId;
    wx.navigateTo({ url: `/subPackages/car/pages/garage-detail/garage-detail?id=${carId}` });
  },

  goToRental() {
    wx.navigateTo({ url: '/subPackages/car/pages/garage/garage?selectMode=rental' });
  },

  goToQueryCenter() {
    wx.navigateTo({ url: '/subPackages/business/pages/query-center/query-center?tab=rental' });
  },
});
