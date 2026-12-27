const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const { CAR_STATUS, SUBSCRIBE_TEMPLATES } = require('../../../../config/constants');
const { formatDate, formatTimeOnly, formatDateTime, calcExpireTime } = require('../../../../utils/date');
const { isValidPhone, sanitizePhone, toastError } = require('../../../../utils/validator');

function combineDateTime(dateStr, timeStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  const [hh, mm] = String(timeStr || '09:00').split(':').map(Number);
  if (!y || !m || !d) return Date.now();
  return new Date(y, m - 1, d, isNaN(hh) ? 9 : hh, isNaN(mm) ? 0 : mm, 0, 0).getTime();
}

function buildArchivePhotos(car) {
  if (!car) return [];
  return [
    { label: '车头照', url: car.photoFrontUrl },
    { label: '车身侧面', url: car.photoSideUrl },
    { label: '车尾照', url: car.photoBackUrl },
    { label: '车架号特写', url: car.frameNoPhotoUrl },
    { label: '牌照特写', url: car.plateNoPhotoUrl },
  ].filter((item) => Boolean(item.url));
}

Page({
  data: {
    loading: true,
    submitting: false,
    car: null,
    archivePhotos: [],
    startDate: '',
    startTimeOnly: '',
    startTime: 0,
    expireTime: 0,
    expireTimeStr: '',
    durationUnit: 'month',
    durationValue: 1,
    durationDays: 30,
    durationLabel: '1个月',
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
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;

    const carId = options && options.id;
    if (!carId) {
      toastError('缺少车辆参数');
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
    });

    await this.loadCar(carId);
  },

  async loadCar(carId) {
    try {
      const car = await carService.getCarById(carId);
      if (!car) {
        toastError('未找到该车辆档案');
        this.goBackDelayed();
        return;
      }
      if (car.status !== CAR_STATUS.IDLE) {
        toastError('仅空闲车辆可办理租赁');
        this.goBackDelayed();
        return;
      }
      this.setData({
        loading: false,
        car,
        archivePhotos: buildArchivePhotos(car),
      });
    } catch (err) {
      console.error('加载车辆详情失败:', err);
      this.setData({ loading: false });
      toastError('加载车辆失败');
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
    });
  },

  validate() {
    const f = this.data.form;
    if (!f.renterName.trim()) return toastError('请输入租车人姓名');
    if (!isValidPhone(f.renterPhone)) return toastError('请输入正确的11位租车人手机号');
    if (!f.idCardFront) return toastError('请上传租车人身份证正面');
    if (!f.idCardBack) return toastError('请上传租车人身份证反面');
    if (!f.personCarPhoto) return toastError('请上传人车合影照片');
    if (!this.data.expireTime || this.data.expireTime <= this.data.startTime) {
      return toastError('请选择有效的租赁时长');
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
    wx.showLoading({ title: '提交租赁中...' });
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
      wx.showToast({ title: '租赁登记成功', icon: 'success' });
      setTimeout(() => {
        wx.switchTab({ url: '/pages/orders/orders' });
      }, 900);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      toastError(err.message || '提交失败，请重试');
    }
  },
});
