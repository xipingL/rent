const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const { SUBSCRIBE_TEMPLATES } = require('../../../../config/constants');
const { toDate, formatDateTime, calcExpireTime, calcRemainingInfo } = require('../../../../utils/date');
const { toastError } = require('../../../../utils/validator');

Page({
  data: {
    loading: true,
    submitting: false,
    car: null,
    activeChain: [],
    displayRecords: [],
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
    remark: '',
  },

  async onLoad(options) {
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;

    const carId = options && options.id;
    if (!carId) {
      toastError('缺少车辆参数');
      this.goBackDelayed();
      return;
    }

    await this.loadData(carId);
  },

  async loadData(carId) {
    try {
      const [car, activeChain] = await Promise.all([
        carService.getCarById(carId),
        rentalService.listCarRentals(carId, true),
      ]);

      if (!car) {
        toastError('未找到该车辆档案');
        this.goBackDelayed();
        return;
      }

      if (!activeChain || activeChain.length === 0) {
        toastError('该车辆暂无进行中的租赁记录');
        this.goBackDelayed();
        return;
      }

      const firstRental = activeChain.find((r) => r.type === 0) || activeChain[0];
      const latestRental = activeChain[activeChain.length - 1];
      const latestDate = toDate(latestRental.expireTime) || new Date();
      const latestExpireMs = latestDate.getTime();
      const remaining = calcRemainingInfo(latestRental.expireTime);
      const initialCalc = calcExpireTime(latestExpireMs, { unit: 'month', value: 1 });

      let renewIdx = 0;
      const displayRecords = activeChain.map((item) => {
        const isRenew = item.type === 1;
        if (isRenew) renewIdx += 1;
        return {
          ...item,
          typeLabel: isRenew ? `第${renewIdx}次续租` : '首次租赁',
          typeTone: isRenew ? 'dark' : 'info',
        };
      });

      this.setData({
        loading: false,
        car,
        activeChain,
        displayRecords,
        firstRental,
        latestRental,
        latestExpireMs,
        remainingText: remaining.text,
        isExpired: remaining.expired,
        expireTime: initialCalc.expireTime,
        expireTimeStr: formatDateTime(initialCalc.expireTime),
        durationDays: initialCalc.durationDays,
      });
    } catch (err) {
      console.error('加载续租数据失败:', err);
      this.setData({ loading: false });
      toastError('加载租赁信息失败');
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
      toastError('请选择有效的续租时长');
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
    wx.showLoading({ title: '提交续租中...' });
    try {
      await rentalService.createRenew(this.data.car, this.data.activeChain, {
        expireTime: this.data.expireTime,
        durationUnit: this.data.durationUnit,
        durationValue: this.data.durationValue,
        durationDays: this.data.durationDays,
        remark: this.data.remark,
      });
      wx.hideLoading();
      wx.showToast({ title: '续租成功', icon: 'success' });
      setTimeout(() => {
        wx.switchTab({ url: '/pages/orders/orders' });
      }, 900);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      toastError(err.message || '续租失败，请重试');
    }
  },
});
