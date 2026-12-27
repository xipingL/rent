const app = getApp();
const carService = require('../../../../services/car');
const saleService = require('../../../../services/sale');
const { CAR_STATUS } = require('../../../../config/constants');
const { formatDate, formatTimeOnly } = require('../../../../utils/date');
const { isValidPhone, isValidIdCard, sanitizePhone, toastError } = require('../../../../utils/validator');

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
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;

    const carId = options && options.id;
    if (!carId) {
      toastError('缺少车辆参数');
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

  async loadCar(carId) {
    try {
      const car = await carService.getCarById(carId);
      if (!car) {
        toastError('未找到该车辆档案');
        this.goBackDelayed();
        return;
      }
      if (car.status !== CAR_STATUS.IDLE) {
        toastError('仅空闲车辆可出售');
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
    if (!f.buyerName.trim()) return toastError('请输入新车主姓名');
    if (!isValidPhone(f.buyerPhone)) return toastError('请输入正确的11位新车主手机号');
    if (f.buyerIdCardNo.trim() && !isValidIdCard(f.buyerIdCardNo)) {
      return toastError('新车主身份证号格式不正确');
    }
    if (!f.buyerIdCardFront) return toastError('请上传新车主身份证正面');
    if (!f.buyerIdCardBack) return toastError('请上传新车主身份证反面');
    if (!f.buyerRegion || f.buyerRegion.length < 2) return toastError('请选择新车主所在省市区');
    if (!f.buyerAddress.trim()) return toastError('请输入住址或使用区域详细地址');
    if (!Array.isArray(f.saleAgreementPhotos) || f.saleAgreementPhotos.length === 0) {
      return toastError('请上传门店与新车主签署的转让协议');
    }
    return true;
  },

  onSubmit() {
    if (this.data.submitting || !this.data.car || !this.validate()) return;

    wx.showModal({
      title: '确认办理二手车售出',
      content: '确认售出后该车辆将永久锁定为「已售出」，不可再租赁、出售或删除',
      confirmText: '确认售出',
      confirmColor: '#0e0f0c',
      success: (res) => {
        if (res.confirm) {
          this.doCreateSale();
        }
      },
    });
  },

  async doCreateSale() {
    this.setData({ submitting: true });
    wx.showLoading({ title: '登记售出中...' });
    try {
      const saleTime = combineDateTime(this.data.saleDate, this.data.saleTimeOnly);
      await saleService.createSale(this.data.car, {
        ...this.data.form,
        saleTime,
      });
      wx.hideLoading();
      wx.showToast({ title: '销售登记成功', icon: 'success' });
      const carId = this.data.car._id;
      setTimeout(() => {
        wx.redirectTo({
          url: `/subPackages/car/pages/garage-detail/garage-detail?id=${carId}`,
        });
      }, 900);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      toastError(err.message || '销售登记失败，请重试');
    }
  },
});
