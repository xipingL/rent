const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const { SUBSCRIBE_TEMPLATES } = require('../../../../config/constants');
const { toDate, formatDateTime, calcExpireTime, calcRemainingInfo } = require('../../../../utils/date');
const { toastError } = require('../../../../utils/validator');
const i18n = require('../../../../i18n/index');

function buildDisplayRecords(activeChain) {
  let renewIdx = 0;
  return (activeChain || []).map((item) => {
    const isRenew = item.type === 1;
    if (isRenew) renewIdx += 1;
    return {
      ...item,
      typeLabel: isRenew ? i18n.t('renew.nthRenew', { n: renewIdx }) : i18n.t('renew.firstRent'),
      typeTone: isRenew ? 'dark' : 'info',
    };
  });
}

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
    loading: true,
    submitting: false,
    car: null,
    activeChain: [],
    displayRecords: [],
    totalRecordsText: '',
    firstRental: null,
    latestRental: null,
    latestExpireMs: 0,
    remainingText: '',
    isExpired: false,
    expireTime: 0,
    expireTimeStr: '',
    durationUnit: 'month',
    durationValue: 1,
    durationDays: 30,
    afterExpireText: i18n.t('renew.afterExpire', { days: 30 }),
    remark: '',
  },

  async onLoad(options) {
    i18n.applyI18n(this);
    this._unsubI18n = i18n.subscribe(() => {
      this.refreshI18n();
    });

    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;

    const carId = options && options.id;
    if (!carId) {
      toastError(i18n.t('common.missingCarParam'));
      this.goBackDelayed();
      return;
    }

    await this.loadData(carId);
  },

  onShow() {
    this.refreshI18n();
  },

  onUnload() {
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  refreshI18n() {
    i18n.applyI18n(this);
    const updates = {
      afterExpireText: i18n.t('renew.afterExpire', { days: this.data.durationDays }),
    };
    if (this.data.activeChain && this.data.activeChain.length > 0) {
      const displayRecords = buildDisplayRecords(this.data.activeChain);
      updates.displayRecords = displayRecords;
      updates.totalRecordsText = i18n.t('renew.totalRecords', { count: displayRecords.length });
    }
    if (this.data.latestRental) {
      const remaining = calcRemainingInfo(this.data.latestRental.expireTime);
      updates.remainingText = remaining.text;
      updates.isExpired = remaining.expired;
    }
    this.setData(updates);
  },

  async loadData(carId) {
    try {
      const [car, activeChain] = await Promise.all([
        carService.getCarById(carId),
        rentalService.listCarRentals(carId, true),
      ]);

      if (!car) {
        toastError(i18n.t('common.carNotFound'));
        this.goBackDelayed();
        return;
      }

      if (!activeChain || activeChain.length === 0) {
        toastError(i18n.t('renew.noActiveErr'));
        this.goBackDelayed();
        return;
      }

      const firstRental = activeChain.find((r) => r.type === 0) || activeChain[0];
      const latestRental = activeChain[activeChain.length - 1];
      const latestDate = toDate(latestRental.expireTime) || new Date();
      const latestExpireMs = latestDate.getTime();
      const remaining = calcRemainingInfo(latestRental.expireTime);
      const initialCalc = calcExpireTime(latestExpireMs, { unit: 'month', value: 1 });
      const displayRecords = buildDisplayRecords(activeChain);

      this.setData({
        loading: false,
        car,
        activeChain,
        displayRecords,
        totalRecordsText: i18n.t('renew.totalRecords', { count: displayRecords.length }),
        firstRental,
        latestRental,
        latestExpireMs,
        remainingText: remaining.text,
        isExpired: remaining.expired,
        expireTime: initialCalc.expireTime,
        expireTimeStr: formatDateTime(initialCalc.expireTime),
        durationDays: initialCalc.durationDays,
        afterExpireText: i18n.t('renew.afterExpire', { days: initialCalc.durationDays }),
      });
    } catch (err) {
      console.error('加载续租数据失败:', err);
      this.setData({ loading: false });
      toastError(i18n.t('common.loadFailed'));
      this.goBackDelayed();
    }
  },

  goBackDelayed() {
    setTimeout(() => {
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack();
      } else {
        wx.switchTab({ url: '/pages/orders/orders' });
      }
    }, 1200);
  },

  onDurationChange(e) {
    const { durationUnit, durationValue, durationDays, expireTime, expireTimeStr } = e.detail || {};
    this.setData({
      durationUnit,
      durationValue,
      durationDays,
      expireTime,
      expireTimeStr,
      afterExpireText: i18n.t('renew.afterExpire', { days: durationDays }),
    });
  },

  onRemarkInput(e) {
    this.setData({ remark: e.detail.value });
  },

  onCallRenter() {
    const phone = this.data.firstRental && this.data.firstRental.renterPhone;
    if (!phone) return;
    wx.makePhoneCall({ phoneNumber: phone });
  },

  async onSubmit() {
    if (this.data.submitting || !this.data.car || !this.data.activeChain.length) return;
    if (!this.data.expireTime || this.data.expireTime <= this.data.latestExpireMs) {
      toastError(i18n.t('renew.valDuration'));
      return;
    }

    if (!app.globalData.demoMode && wx.requestSubscribeMessage) {
      try {
        await wx.requestSubscribeMessage({
          tmplIds: [SUBSCRIBE_TEMPLATES.RENTAL_EXPIRE],
        });
      } catch (e) {
        // 忽略拒绝或异常
      }
    }

    this.setData({ submitting: true });
    wx.showLoading({ title: i18n.t('renew.submitting') });
    try {
      await rentalService.createRenew(this.data.car, this.data.activeChain, {
        expireTime: this.data.expireTime,
        durationUnit: this.data.durationUnit,
        durationValue: this.data.durationValue,
        durationDays: this.data.durationDays,
        remark: this.data.remark,
      });
      wx.hideLoading();
      wx.showToast({ title: i18n.t('renew.successToast'), icon: 'success' });
      setTimeout(() => {
        wx.switchTab({ url: '/pages/orders/orders' });
      }, 900);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      toastError(err.message || i18n.t('common.submitFailed'));
    }
  },
});
