const app = getApp();
const carService = require('../../../../services/car');
const { isValidPhone, sanitizePhone, toastError } = require('../../../../utils/validator');

Page({
  data: {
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

  async onShow() {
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
      return toastError('请输入车款名称');
    }
    if (isAcq && !String(f.brand || '').trim()) {
      return toastError('收车登记必须填写车辆品牌');
    }
    if (!String(f.plateNo || '').trim()) {
      return toastError('请输入牌照号');
    }
    if (isAcq && !String(f.frameNo || '').trim()) {
      return toastError('收车登记必须填写车架号');
    }

    if (isAcq) {
      if (!f.photoFront) return toastError('请上传车辆前照');
      if (!f.photoSide) return toastError('请上传车辆侧照');
      if (!f.photoBack) return toastError('请上传车辆后照');
      if (!f.frameNoPhoto) return toastError('请上传车架号照片');
      if (!f.plateNoPhoto) return toastError('请上传牌照号照片');

      if (!String(f.originOwnerName || '').trim()) {
        return toastError('请输入原车主姓名');
      }
      if (!isValidPhone(f.originOwnerPhone)) {
        return toastError('请输入正确的 11 位原车主手机号');
      }
      if (!f.originOwnerIdFront) {
        return toastError('请上传原车主身份证正面');
      }
      if (!f.originOwnerIdBack) {
        return toastError('请上传原车主身份证反面');
      }
      if (!Array.isArray(f.acquisitionAgreementPhotos) || f.acquisitionAgreementPhotos.length === 0) {
        return toastError('请上传二手车转让协议照片');
      }
      if (!Array.isArray(f.legalCommitmentPhotos) || f.legalCommitmentPhotos.length === 0) {
        return toastError('请上传车辆来源承诺书照片');
      }
    }

    return true;
  },

  async onSubmit() {
    if (this.data.submitting) return;
    if (!this.validateForm()) return;

    this.setData({ submitting: true });
    wx.showLoading({ title: '正在校验并提交...', mask: true });

    try {
      const [plateDup, frameDup] = await Promise.all([
        carService.isPlateDuplicate(this.data.form.plateNo),
        carService.isFrameNoDuplicate(this.data.form.frameNo),
      ]);
      if (plateDup) {
        wx.hideLoading();
        this.setData({ submitting: false });
        toastError('该牌照号已在车库中，请核对后重试');
        return;
      }
      if (frameDup) {
        wx.hideLoading();
        this.setData({ submitting: false });
        toastError('该车架号已在车库中，请核对后重试');
        return;
      }

      await carService.addCar(this.data.form);
      wx.hideLoading();
      wx.showToast({
        title: this.data.form.sourceType === 'acquisition' ? '收车登记成功' : '自有车入库成功',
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
      toastError(err.message || '提交失败，请重试');
    }
  },
});
