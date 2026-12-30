const app = getApp();
const carService = require('../../../../services/car');
const { CAR_STATUS } = require('../../../../config/constants');
const { toastError } = require('../../../../utils/validator');
const i18n = require('../../../../i18n/index');

const SINGLE_PHOTO_FIELDS = [
  { key: 'photoFront', urlKey: 'photoFrontUrl' },
  { key: 'photoSide', urlKey: 'photoSideUrl' },
  { key: 'photoBack', urlKey: 'photoBackUrl' },
  { key: 'frameNoPhoto', urlKey: 'frameNoPhotoUrl' },
  { key: 'plateNoPhoto', urlKey: 'plateNoPhotoUrl' },
];

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
    loading: true,
    submitting: false,
    carId: '',
    sourceType: 'acquisition',
    carStatus: 0,
    form: {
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
    },
  },

  // 保存原始「临时展示 URL -> 云端 fileID」映射，防止未修改的照片误存临时链接
  _origSingleMap: {},
  _origExtraUrlMap: {},

  async onLoad(options) {
    i18n.applyI18n(this);
    this._unsubI18n = i18n.subscribe(() => {
      i18n.applyI18n(this);
    });

    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;

    const carId = options && options.id ? String(options.id) : '';
    if (!carId) {
      toastError(i18n.t('common.missingCarParam'));
      setTimeout(() => this.goBack(), 700);
      return;
    }

    this.setData({ carId });
    await this.loadCar(carId);
  },

  onShow() {
    i18n.applyI18n(this);
  },

  onUnload() {
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  async loadCar(carId) {
    this.setData({ loading: true });
    try {
      const car = await carService.getCarById(carId);
      if (!car) {
        this.setData({ loading: false });
        toastError(i18n.t('common.carNotFound'));
        setTimeout(() => this.goBack(), 900);
        return;
      }

      if (car.status === CAR_STATUS.SOLD) {
        this.setData({ loading: false });
        toastError(i18n.t('carEdit.soldNoEdit'));
        setTimeout(() => this.goBack(), 900);
        return;
      }

      const origSingleMap = {};
      const photoValues = {};
      SINGLE_PHOTO_FIELDS.forEach(({ key, urlKey }) => {
        const rawFileId = car[key] || '';
        const displayUrl = car[urlKey] || rawFileId || '';
        origSingleMap[key] = {
          fileId: rawFileId,
          url: displayUrl,
        };
        photoValues[key] = displayUrl;
      });

      const origExtraUrlMap = {};
      const rawExtras = Array.isArray(car.extraPhotos) ? car.extraPhotos : [];
      const displayExtras = Array.isArray(car.extraPhotoUrls) && car.extraPhotoUrls.length > 0
        ? car.extraPhotoUrls
        : rawExtras;
      displayExtras.forEach((url, idx) => {
        if (url && rawExtras[idx]) {
          origExtraUrlMap[url] = rawExtras[idx];
        }
      });

      this._origSingleMap = origSingleMap;
      this._origExtraUrlMap = origExtraUrlMap;

      this.setData({
        loading: false,
        sourceType: car.sourceType || 'acquisition',
        carStatus: car.status,
        form: {
          name: car.name || '',
          brand: car.brand || '',
          plateNo: car.plateNo || '',
          frameNo: car.frameNo || '',
          color: car.color || '',
          battery: car.battery || '',
          note: car.note || '',
          photoFront: photoValues.photoFront,
          photoSide: photoValues.photoSide,
          photoBack: photoValues.photoBack,
          frameNoPhoto: photoValues.frameNoPhoto,
          plateNoPhoto: photoValues.plateNoPhoto,
          extraPhotos: displayExtras.filter(Boolean),
        },
      });
    } catch (err) {
      console.error('加载车辆编辑数据失败:', err);
      this.setData({ loading: false });
      toastError(i18n.t('common.loadFailed'));
    }
  },

  onFieldInput(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    let value = e.detail.value;
    if (field === 'plateNo' || field === 'frameNo') {
      value = String(value || '').toUpperCase();
    }
    this.setData({ [`form.${field}`]: value });
  },

  onPhotoChange(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ [`form.${field}`]: e.detail.value });
  },

  buildSubmitPayload() {
    const f = this.data.form;
    const resolveSingle = (key) => {
      const val = f[key] || '';
      if (!val) return '';
      const orig = this._origSingleMap[key];
      if (orig && orig.url && val === orig.url) {
        return orig.fileId;
      }
      return val;
    };

    const extraPhotos = (Array.isArray(f.extraPhotos) ? f.extraPhotos : [])
      .filter(Boolean)
      .map((val) => (this._origExtraUrlMap[val] ? this._origExtraUrlMap[val] : val));

    return {
      name: f.name,
      brand: f.brand,
      plateNo: f.plateNo,
      frameNo: f.frameNo,
      color: f.color,
      battery: f.battery,
      note: f.note,
      photoFront: resolveSingle('photoFront'),
      photoSide: resolveSingle('photoSide'),
      photoBack: resolveSingle('photoBack'),
      frameNoPhoto: resolveSingle('frameNoPhoto'),
      plateNoPhoto: resolveSingle('plateNoPhoto'),
      extraPhotos,
    };
  },

  async onSubmit() {
    if (this.data.submitting || this.data.loading) return;
    const { form, carId } = this.data;

    if (!String(form.name || '').trim()) {
      return toastError(i18n.t('carAdd.valName'));
    }
    if (!String(form.plateNo || '').trim()) {
      return toastError(i18n.t('carAdd.valPlate'));
    }

    this.setData({ submitting: true });
    wx.showLoading({ title: i18n.t('carEdit.savingToast'), mask: true });

    try {
      const [plateDup, frameDup] = await Promise.all([
        carService.isPlateDuplicate(form.plateNo, carId),
        carService.isFrameNoDuplicate(form.frameNo, carId),
      ]);
      if (plateDup) {
        wx.hideLoading();
        this.setData({ submitting: false });
        toastError(i18n.t('carEdit.dupPlateOther'));
        return;
      }
      if (frameDup) {
        wx.hideLoading();
        this.setData({ submitting: false });
        toastError(i18n.t('carEdit.dupFrameOther'));
        return;
      }

      const payload = this.buildSubmitPayload();
      await carService.updateCar(carId, payload);

      wx.hideLoading();
      wx.showToast({ title: i18n.t('carEdit.saveSuccess'), icon: 'success', duration: 1400 });
      setTimeout(() => {
        this.goBack();
      }, 600);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      console.error('保存车辆修改失败:', err);
      toastError(err.message || i18n.t('common.submitFailed'));
    }
  },

  goBack() {
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack();
    } else {
      wx.redirectTo({ url: '/subPackages/car/pages/garage/garage' });
    }
  },
});
