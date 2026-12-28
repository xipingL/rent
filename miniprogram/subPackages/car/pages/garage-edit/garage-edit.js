const app = getApp();
const carService = require('../../../../services/car');
const { CAR_STATUS } = require('../../../../config/constants');
const { toastError } = require('../../../../utils/validator');

const SINGLE_PHOTO_FIELDS = [
  { key: 'photoFront', urlKey: 'photoFrontUrl' },
  { key: 'photoSide', urlKey: 'photoSideUrl' },
  { key: 'photoBack', urlKey: 'photoBackUrl' },
  { key: 'frameNoPhoto', urlKey: 'frameNoPhotoUrl' },
  { key: 'plateNoPhoto', urlKey: 'plateNoPhotoUrl' },
];

Page({
  data: {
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
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;

    const carId = options && options.id ? String(options.id) : '';
    if (!carId) {
      toastError('缺少车辆参数');
      setTimeout(() => this.goBack(), 700);
      return;
    }

    this.setData({ carId });
    await this.loadCar(carId);
  },

  async loadCar(carId) {
    this.setData({ loading: true });
    try {
      const car = await carService.getCarById(carId);
      if (!car) {
        this.setData({ loading: false });
        toastError('未找到该车辆档案');
        setTimeout(() => this.goBack(), 900);
        return;
      }

      if (car.status === CAR_STATUS.SOLD) {
        this.setData({ loading: false });
        toastError('已售出车辆不可编辑');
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
      toastError('加载车辆数据失败');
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
      return toastError('请输入车款名称');
    }
    if (!String(form.plateNo || '').trim()) {
      return toastError('请输入牌照号');
    }

    this.setData({ submitting: true });
    wx.showLoading({ title: '正在保存修改...', mask: true });

    try {
      const [plateDup, frameDup] = await Promise.all([
        carService.isPlateDuplicate(form.plateNo, carId),
        carService.isFrameNoDuplicate(form.frameNo, carId),
      ]);
      if (plateDup) {
        wx.hideLoading();
        this.setData({ submitting: false });
        toastError('该牌照号已被其他车辆使用');
        return;
      }
      if (frameDup) {
        wx.hideLoading();
        this.setData({ submitting: false });
        toastError('该车架号已被其他车辆使用');
        return;
      }

      const payload = this.buildSubmitPayload();
      await carService.updateCar(carId, payload);

      wx.hideLoading();
      wx.showToast({ title: '保存成功', icon: 'success', duration: 1400 });
      setTimeout(() => {
        this.goBack();
      }, 600);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      console.error('保存车辆修改失败:', err);
      toastError(err.message || '保存失败，请重试');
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
