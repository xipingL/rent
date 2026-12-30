const app = getApp();
const carService = require('../../../../services/car');
const saleService = require('../../../../services/sale');
const { CAR_STATUS } = require('../../../../config/constants');
const { formatDate, formatTimeOnly } = require('../../../../utils/date');
const { isValidPhone, isValidIdCard, sanitizePhone, toastError } = require('../../../../utils/validator');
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
    saleDate: '',
    saleTimeOnly: '',
    form: {
      buyerName: '',
      buyerPhone: '',
      buyerIdCardNo: '',
      buyerIdCardFront: '',
      buyerIdCardBack: '',
      buyerRegion: [],
      buyerAddress: '',
      saleAgreementPhotos: [],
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
    this.setData({
      saleDate: formatDate(now),
      saleTimeOnly: formatTimeOnly(now),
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
    if (this.data.car) {
      this.setData({
        archivePhotos: buildArchivePhotos(this.data.car),
      });
    }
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
        toastError(i18n.t('sale.onlyIdleErr'));
        this.goBackDelayed();
        return;
      }
      this.setData({
        loading: false,
        car,
        archivePhotos: buildArchivePhotos(car),
      });
    } catch (err) {
      console.error('加载车辆信息失败:', err);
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
    if (field === 'buyerPhone') {
      val = sanitizePhone(val);
    } else if (field === 'buyerIdCardNo') {
      val = String(val || '').replace(/[^0-9xX]/g, '').toUpperCase().slice(0, 18);
    }
    this.setData({ [`form.${field}`]: val });
  },

  onRegionChange(e) {
    this.setData({ 'form.buyerRegion': e.detail.value || [] });
  },

  onPhotoChange(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: e.detail.value });
  },

  onSaleDateChange(e) {
    this.setData({ saleDate: e.detail.value });
  },

  onSaleTimeChange(e) {
    this.setData({ saleTimeOnly: e.detail.value });
  },

  validate() {
    const f = this.data.form;
    if (!f.buyerName.trim()) return toastError(i18n.t('sale.valName'));
    if (!isValidPhone(f.buyerPhone)) return toastError(i18n.t('sale.valPhone'));
    if (f.buyerIdCardNo.trim() && !isValidIdCard(f.buyerIdCardNo)) {
      return toastError(i18n.t('sale.valIdNo'));
    }
    if (!f.buyerIdCardFront) return toastError(i18n.t('sale.valIdFront'));
    if (!f.buyerIdCardBack) return toastError(i18n.t('sale.valIdBack'));
    if (!f.buyerRegion || f.buyerRegion.length < 2) return toastError(i18n.t('sale.valRegion'));
    if (!f.buyerAddress.trim()) return toastError(i18n.t('sale.valAddr'));
    if (!Array.isArray(f.saleAgreementPhotos) || f.saleAgreementPhotos.length === 0) {
      return toastError(i18n.t('sale.valAgree'));
    }
    return true;
  },

  onSubmit() {
    if (this.data.submitting || !this.data.car || !this.validate()) return;

    wx.showModal({
      title: i18n.t('sale.modalTitle'),
      content: i18n.t('sale.modalContent'),
      confirmText: i18n.t('sale.modalConfirm'),
      cancelText: i18n.t('common.cancel'),
      confirmColor: '#0066cc',
      success: (res) => {
        if (res.confirm) {
          this.doCreateSale();
        }
      },
    });
  },

  async doCreateSale() {
    this.setData({ submitting: true });
    wx.showLoading({ title: i18n.t('sale.submitting') });
    try {
      const saleTime = combineDateTime(this.data.saleDate, this.data.saleTimeOnly);
      await saleService.createSale(this.data.car, {
        ...this.data.form,
        saleTime,
      });
      wx.hideLoading();
      wx.showToast({ title: i18n.t('sale.successToast'), icon: 'success' });
      const carId = this.data.car._id;
      setTimeout(() => {
        wx.redirectTo({
          url: `/subPackages/car/pages/garage-detail/garage-detail?id=${carId}`,
        });
      }, 900);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      toastError(err.message || i18n.t('common.submitFailed'));
    }
  },
});
