const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const { CAR_STATUS, SUBSCRIBE_TEMPLATES } = require('../../../../config/constants');
const { formatDate, formatTimeOnly, formatDateTime, calcExpireTime } = require('../../../../utils/date');
const { isValidPhone, sanitizePhone, toastError } = require('../../../../utils/validator');
const i18n = require('../../../../i18n/index');

function combineDateTime(dateStr, timeStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  const [hh, mm] = String(timeStr || '09:00').split(':').map(Number);
  if (!y || !m || !d) return Date.now();
  return new Date(y, m - 1, d, isNaN(hh) ? 9 : hh, isNaN(mm) ? 0 : mm, 0, 0).getTime();
}

function buildArchivePhotos(car) {
  if (!car) return [];
  return [
    { key: 'front', label: i18n.t('rental.archiveLabels.front'), url: car.photoFrontUrl },
    { key: 'side', label: i18n.t('rental.archiveLabels.side'), url: car.photoSideUrl },
    { key: 'back', label: i18n.t('rental.archiveLabels.back'), url: car.photoBackUrl },
    { key: 'frame', label: i18n.t('rental.archiveLabels.frame'), url: car.frameNoPhotoUrl },
    { key: 'plate', label: i18n.t('rental.archiveLabels.plate'), url: car.plateNoPhotoUrl },
  ].filter((item) => Boolean(item.url));
}

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
    loading: true,
    submitting: false,
    car: null,
    archivePhotos: [],
    totalPhotosText: '',
    startDate: '',
    startTimeOnly: '',
    startTime: 0,
    expireTime: 0,
    expireTimeStr: '',
    durationUnit: 'month',
    durationValue: 1,
    durationDays: 30,
    durationLabel: i18n.t('comp.presets.1m'),
    estExpireText: i18n.t('rental.estExpire', { days: 30 }),
    form: {
      renterName: '',
      renterPhone: '',
      idCardFront: '',
      idCardBack: '',
      personCarPhoto: '',
      vehiclePhotos: [],
      remark: '',
    },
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

    const now = new Date();
    const startDate = formatDate(now);
    const startTimeOnly = formatTimeOnly(now);
    const startTime = combineDateTime(startDate, startTimeOnly);
    const initialCalc = calcExpireTime(startTime, { unit: 'month', value: 1 });

    this.setData({
      startDate,
      startTimeOnly,
      startTime,
      expireTime: initialCalc.expireTime,
      expireTimeStr: formatDateTime(initialCalc.expireTime),
      durationDays: initialCalc.durationDays,
      estExpireText: i18n.t('rental.estExpire', { days: initialCalc.durationDays }),
    });

    await this.loadCar(carId);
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
      estExpireText: i18n.t('rental.estExpire', { days: this.data.durationDays }),
    };
    if (this.data.car) {
      const archivePhotos = buildArchivePhotos(this.data.car);
      updates.archivePhotos = archivePhotos;
      updates.totalPhotosText = i18n.t('rental.totalPhotos', { count: archivePhotos.length });
    }
    this.setData(updates);
  },

  async loadCar(carId) {
    try {
      const car = await carService.getCarById(carId);
      if (!car) {
        toastError(i18n.t('common.carNotFound'));
        this.goBackDelayed();
        return;
      }
      if (car.status !== CAR_STATUS.IDLE) {
        toastError(i18n.t('rental.onlyIdleErr'));
        this.goBackDelayed();
        return;
      }
      const archivePhotos = buildArchivePhotos(car);
      this.setData({
        loading: false,
        car,
        archivePhotos,
        totalPhotosText: i18n.t('rental.totalPhotos', { count: archivePhotos.length }),
      });
    } catch (err) {
      console.error('加载车辆详情失败:', err);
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
        wx.switchTab({ url: '/pages/home/home' });
      }
    }, 1200);
  },

  onPreviewArchivePhoto(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const urls = this.data.archivePhotos.map((p) => p.url);
    if (!urls.length) return;
    wx.previewImage({
      current: urls[idx] || urls[0],
      urls,
    });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    let val = e.detail.value;
    if (field === 'renterPhone') {
      val = sanitizePhone(val);
    }
    this.setData({ [`form.${field}`]: val });
  },

  onPhotoChange(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: e.detail.value });
  },

  onStartDateChange(e) {
    const startDate = e.detail.value;
    const startTime = combineDateTime(startDate, this.data.startTimeOnly);
    this.setData({ startDate, startTime });
  },

  onStartTimeChange(e) {
    const startTimeOnly = e.detail.value;
    const startTime = combineDateTime(this.data.startDate, startTimeOnly);
    this.setData({ startTimeOnly, startTime });
  },

  onDurationChange(e) {
    const { durationUnit, durationValue, durationDays, expireTime, expireTimeStr, label } = e.detail || {};
    this.setData({
      durationUnit,
      durationValue,
      durationDays,
      expireTime,
      expireTimeStr,
      durationLabel: label || '',
      estExpireText: i18n.t('rental.estExpire', { days: durationDays }),
    });
  },

  validate() {
    const f = this.data.form;
    if (!f.renterName.trim()) return toastError(i18n.t('rental.valName'));
    if (!isValidPhone(f.renterPhone)) return toastError(i18n.t('rental.valPhone'));
    if (!f.idCardFront) return toastError(i18n.t('rental.valIdFront'));
    if (!f.idCardBack) return toastError(i18n.t('rental.valIdBack'));
    if (!f.personCarPhoto) return toastError(i18n.t('rental.valPersonCar'));
    if (!this.data.expireTime || this.data.expireTime <= this.data.startTime) {
      return toastError(i18n.t('rental.valDuration'));
    }
    return true;
  },

  async onSubmit() {
    if (this.data.submitting || !this.data.car || !this.validate()) return;

    // 真实云端模式下引导订阅到期提醒（用户拒绝不阻塞提交）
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
    wx.showLoading({ title: i18n.t('rental.submitting') });
    try {
      await rentalService.createRental(this.data.car, {
        ...this.data.form,
        startTime: this.data.startTime,
        expireTime: this.data.expireTime,
        durationUnit: this.data.durationUnit,
        durationValue: this.data.durationValue,
        durationDays: this.data.durationDays,
      });
      wx.hideLoading();
      wx.showToast({ title: i18n.t('rental.successToast'), icon: 'success' });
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
