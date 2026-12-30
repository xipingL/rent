const app = getApp();
const carService = require('../../../../services/car');
const { isValidPhone, sanitizePhone, toastError } = require('../../../../utils/validator');
const i18n = require('../../../../i18n/index');

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
    submitting: false,
    form: {
      sourceType: 'acquisition', // 'acquisition' | 'self_owned'
      name: '',
      brand: '',
      plateNo: '',
      frameNo: '',
      color: '',
      battery: '',
      note: '',
      photoFront: '',
      photoSide: '',
      photoBack: '',
      frameNoPhoto: '',
      plateNoPhoto: '',
      extraPhotos: [],
      originOwnerName: '',
      originOwnerPhone: '',
      originOwnerIdFront: '',
      originOwnerIdBack: '',
      acquisitionAgreementPhotos: [],
      legalCommitmentPhotos: [],
    },
  },

  onLoad() {
    i18n.applyI18n(this);
    this._unsubI18n = i18n.subscribe(() => {
      i18n.applyI18n(this);
    });
  },

  onUnload() {
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  async onShow() {
    i18n.applyI18n(this);
    await app.ensureMerchantAccess();
  },

  onSwitchSource(e) {
    const mode = e.currentTarget.dataset.mode;
    if (!mode || mode === this.data.form.sourceType) return;
    this.setData({ 'form.sourceType': mode });
  },

  onFieldInput(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    let value = e.detail.value;
    if (field === 'originOwnerPhone') {
      value = sanitizePhone(value);
    } else if (field === 'plateNo' || field === 'frameNo') {
      value = String(value || '').toUpperCase();
    }
    this.setData({ [`form.${field}`]: value });
  },

  onPhotoChange(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ [`form.${field}`]: e.detail.value });
  },

  validateForm() {
    const f = this.data.form;
    const isAcq = f.sourceType === 'acquisition';

    if (!String(f.name || '').trim()) {
      return toastError(i18n.t('carAdd.valName'));
    }
    if (isAcq && !String(f.brand || '').trim()) {
      return toastError(i18n.t('carAdd.valBrand'));
    }
    if (!String(f.plateNo || '').trim()) {
      return toastError(i18n.t('carAdd.valPlate'));
    }
    if (isAcq && !String(f.frameNo || '').trim()) {
      return toastError(i18n.t('carAdd.valFrame'));
    }

    if (isAcq) {
      if (!f.photoFront) return toastError(i18n.t('carAdd.valPhotoFront'));
      if (!f.photoSide) return toastError(i18n.t('carAdd.valPhotoSide'));
      if (!f.photoBack) return toastError(i18n.t('carAdd.valPhotoBack'));
      if (!f.frameNoPhoto) return toastError(i18n.t('carAdd.valFramePhoto'));
      if (!f.plateNoPhoto) return toastError(i18n.t('carAdd.valPlatePhoto'));

      if (!String(f.originOwnerName || '').trim()) {
        return toastError(i18n.t('carAdd.valOriginName'));
      }
      if (!isValidPhone(f.originOwnerPhone)) {
        return toastError(i18n.t('carAdd.valOriginPhone'));
      }
      if (!f.originOwnerIdFront) {
        return toastError(i18n.t('carAdd.valOriginIdFront'));
      }
      if (!f.originOwnerIdBack) {
        return toastError(i18n.t('carAdd.valOriginIdBack'));
      }
      if (!Array.isArray(f.acquisitionAgreementPhotos) || f.acquisitionAgreementPhotos.length === 0) {
        return toastError(i18n.t('carAdd.valAgreement'));
      }
      if (!Array.isArray(f.legalCommitmentPhotos) || f.legalCommitmentPhotos.length === 0) {
        return toastError(i18n.t('carAdd.valCommitment'));
      }
    }

    return true;
  },

  async onSubmit() {
    if (this.data.submitting) return;
    if (!this.validateForm()) return;

    this.setData({ submitting: true });
    wx.showLoading({ title: i18n.t('carAdd.validating'), mask: true });

    try {
      const [plateDup, frameDup] = await Promise.all([
        carService.isPlateDuplicate(this.data.form.plateNo),
        carService.isFrameNoDuplicate(this.data.form.frameNo),
      ]);
      if (plateDup) {
        wx.hideLoading();
        this.setData({ submitting: false });
        toastError(i18n.t('carAdd.dupPlate'));
        return;
      }
      if (frameDup) {
        wx.hideLoading();
        this.setData({ submitting: false });
        toastError(i18n.t('carAdd.dupFrame'));
        return;
      }

      await carService.addCar(this.data.form);
      wx.hideLoading();
      wx.showToast({
        title: this.data.form.sourceType === 'acquisition' ? i18n.t('carAdd.acqSuccess') : i18n.t('carAdd.selfSuccess'),
        icon: 'success',
        duration: 1500,
      });

      setTimeout(() => {
        wx.redirectTo({ url: '/subPackages/car/pages/garage/garage' });
      }, 600);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      console.error('提交车辆入库失败:', err);
      toastError(err.message || i18n.t('common.submitFailed'));
    }
  },
});
