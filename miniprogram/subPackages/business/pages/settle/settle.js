const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const { calcRemainingInfo } = require('../../../../utils/date');
const { toastError } = require('../../../../utils/validator');
const i18n = require('../../../../i18n/index');

function buildDisplayRecords(activeChain) {
  let renewIdx = 0;
  let totalDurationDays = 0;
  const displayRecords = (activeChain || []).map((item) => {
    const isRenew = item.type === 1;
    if (isRenew) renewIdx += 1;
    totalDurationDays += Number(item.durationDays) || 0;
    return {
      ...item,
      typeLabel: isRenew ? i18n.t('settle.nthRenew', { n: renewIdx }) : i18n.t('settle.firstRent'),
      typeTone: isRenew ? 'dark' : 'info',
    };
  });
  return { displayRecords, totalDurationDays };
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
    summaryMetaText: '',
    firstRental: null,
    latestRental: null,
    remainingText: '',
    isExpired: false,
    totalDurationDays: 0,
    personCarPhotoUrl: '',
    vehiclePhotoUrls: [],
    condPhotosTitleText: '',
    settlePhotos: [],
    settleRemark: '',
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
      condPhotosTitleText: i18n.t('settle.condPhotosTitle', {
        count: (this.data.vehiclePhotoUrls || []).length,
      }),
    };
    if (this.data.activeChain && this.data.activeChain.length > 0) {
      const { displayRecords, totalDurationDays } = buildDisplayRecords(this.data.activeChain);
      updates.displayRecords = displayRecords;
      updates.totalDurationDays = totalDurationDays;
      updates.summaryMetaText = i18n.t('settle.summaryMeta', {
        days: totalDurationDays,
        count: displayRecords.length,
      });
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
        toastError(i18n.t('settle.noActiveErr'));
        this.goBackDelayed();
        return;
      }

      const firstRental = activeChain.find((r) => r.type === 0) || activeChain[0];
      const latestRental = activeChain[activeChain.length - 1];
      const remaining = calcRemainingInfo(latestRental.expireTime);
      const { displayRecords, totalDurationDays } = buildDisplayRecords(activeChain);

      const personCarPhotoUrl = firstRental.personCarPhotoUrl || '';
      const vehiclePhotoUrls = Array.isArray(firstRental.vehiclePhotoUrls)
        ? firstRental.vehiclePhotoUrls.filter(Boolean)
        : [];

      this.setData({
        loading: false,
        car,
        activeChain,
        displayRecords,
        summaryMetaText: i18n.t('settle.summaryMeta', {
          days: totalDurationDays,
          count: displayRecords.length,
        }),
        firstRental,
        latestRental,
        remainingText: remaining.text,
        isExpired: remaining.expired,
        totalDurationDays,
        personCarPhotoUrl,
        vehiclePhotoUrls,
        condPhotosTitleText: i18n.t('settle.condPhotosTitle', { count: vehiclePhotoUrls.length }),
      });
    } catch (err) {
      console.error('加载结算信息失败:', err);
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

  onCallRenter() {
    const phone = this.data.firstRental && this.data.firstRental.renterPhone;
    if (!phone) return;
    wx.makePhoneCall({ phoneNumber: phone });
  },

  onPreviewComparePhoto(e) {
    const current = e.currentTarget.dataset.url;
    const urls = [];
    if (this.data.personCarPhotoUrl) urls.push(this.data.personCarPhotoUrl);
    (this.data.vehiclePhotoUrls || []).forEach((u) => {
      if (u && urls.indexOf(u) === -1) urls.push(u);
    });
    if (!urls.length) return;
    wx.previewImage({
      current: current || urls[0],
      urls,
    });
  },

  onPhotosChange(e) {
    this.setData({ settlePhotos: e.detail.value || [] });
  },

  onRemarkInput(e) {
    this.setData({ settleRemark: e.detail.value });
  },

  onSubmit() {
    if (this.data.submitting || !this.data.car || !this.data.activeChain.length) return;

    wx.showModal({
      title: i18n.t('settle.modalTitle'),
      content: i18n.t('settle.modalContent'),
      confirmText: i18n.t('settle.modalConfirm'),
      cancelText: i18n.t('common.cancel'),
      confirmColor: '#0066cc',
      success: (res) => {
        if (res.confirm) {
          this.doSettle();
        }
      },
    });
  },

  async doSettle() {
    this.setData({ submitting: true });
    wx.showLoading({ title: i18n.t('settle.submitting') });
    try {
      await rentalService.settleCarRentals(this.data.car, this.data.activeChain, {
        settlePhotos: this.data.settlePhotos,
        settleRemark: this.data.settleRemark,
      });
      wx.hideLoading();
      wx.showToast({
        title: i18n.t('settle.successToast'),
        icon: 'none',
        duration: 1800,
      });
      setTimeout(() => {
        wx.redirectTo({ url: '/subPackages/car/pages/garage/garage' });
      }, 1000);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      toastError(err.message || i18n.t('common.opFailed'));
    }
  },
});
