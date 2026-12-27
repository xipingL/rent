const app = getApp();
const authService = require('../../services/auth');
const storage = require('../../services/storage');
const { STORE_STATUS, SUBSCRIBE_TEMPLATES } = require('../../config/constants');
const { formatDateTime } = require('../../utils/date');
const { isValidPhone, sanitizePhone, toastError } = require('../../utils/validator');

Page({
  data: {
    loading: true,
    demoMode: false,
    status: STORE_STATUS.UNSUBMITTED,
    rejectReason: '',
    submitTimeStr: '',
    submitting: false,
    form: {
      storeName: '',
      region: [],
      street: '',
      reporterName: '',
      reporterPhone: '',
      businessLicense: '',
      legalPersonName: '',
      legalPersonPhone: '',
      legalIdCardFront: '',
      legalIdCardBack: '',
    },
  },

  async onShow() {
    await app.waitForReady();
    if (app.globalData.role === 'admin') {
      wx.reLaunch({ url: '/subPackages/admin/pages/admin-home/admin-home' });
      return;
    }

    const store = await app.refreshStore();
    if (store && store.status === STORE_STATUS.APPROVED) {
      wx.switchTab({ url: '/pages/home/home' });
      return;
    }

    let form = { ...this.data.form };
    if (store) {
      const urls = await storage.resolveTempUrls([
        store.businessLicense,
        store.legalIdCardFront,
        store.legalIdCardBack,
      ]);
      const tr = (v) => (v && urls[v] ? urls[v] : v || '');
      form = {
        storeName: store.storeName || '',
        region: store.region || [],
        street: store.street || '',
        reporterName: store.reporterName || '',
        reporterPhone: store.reporterPhone || '',
        businessLicense: tr(store.businessLicense),
        legalPersonName: store.legalPersonName || '',
        legalPersonPhone: store.legalPersonPhone || '',
        legalIdCardFront: tr(store.legalIdCardFront),
        legalIdCardBack: tr(store.legalIdCardBack),
      };
    }

    this.setData({
      loading: false,
      demoMode: app.globalData.demoMode,
      status: store ? store.status : STORE_STATUS.UNSUBMITTED,
      rejectReason: (store && store.rejectReason) || '',
      submitTimeStr: store && store.submitTime ? formatDateTime(store.submitTime) : formatDateTime(Date.now()),
      form,
    });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    let val = e.detail.value;
    if (field === 'reporterPhone' || field === 'legalPersonPhone') {
      val = sanitizePhone(val);
    }
    this.setData({ [`form.${field}`]: val });
  },

  onRegionChange(e) {
    this.setData({ 'form.region': e.detail.value || [] });
  },

  onPhotoChange(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: e.detail.value || '' });
  },

  validate() {
    const f = this.data.form;
    if (!f.storeName.trim()) return toastError('请输入门店名称');
    if (!f.region || f.region.length < 2) return toastError('请选择门店区域');
    if (!f.street.trim()) return toastError('请输入街道/乡镇详细地址');
    if (!f.reporterName.trim()) return toastError('请输入填报人姓名');
    if (!isValidPhone(f.reporterPhone)) return toastError('请输入正确的填报人手机号');
    if (!f.businessLicense) return toastError('请上传营业执照照片');
    if (!f.legalPersonName.trim()) return toastError('请输入法人姓名');
    if (!isValidPhone(f.legalPersonPhone)) return toastError('请输入正确的法人联系电话');
    if (!f.legalIdCardFront) return toastError('请上传法人身份证正面');
    if (!f.legalIdCardBack) return toastError('请上传法人身份证反面');
    return true;
  },

  async onSubmit() {
    if (this.data.submitting || !this.validate()) return;

    // 引导门店订阅审核结果通知（无论授权与否均继续提交）
    if (!app.globalData.demoMode && wx.requestSubscribeMessage) {
      try {
        await wx.requestSubscribeMessage({
          tmplIds: [SUBSCRIBE_TEMPLATES.STORE_AUTH_RESULT],
        });
      } catch (e) {
        // 忽略用户拒绝
      }
    }

    this.setData({ submitting: true });
    wx.showLoading({ title: '提交审核中...' });
    try {
      await authService.submitStoreAuth(this.data.form);
      wx.hideLoading();
      wx.showToast({ title: '已提交，等待审核', icon: 'success' });
      this.setData({
        submitting: false,
        status: STORE_STATUS.PENDING,
        submitTimeStr: formatDateTime(Date.now()),
      });
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      toastError(err.message || '提交失败，请重试');
    }
  },

  onRefreshStatus() {
    this.onShow();
  },

  // 演示模式下便捷体验不同角色与状态
  onDemoEnterMerchant() {
    authService.switchDemoRole('merchant', STORE_STATUS.APPROVED);
    wx.switchTab({ url: '/pages/home/home' });
  },

  onDemoEnterAdmin() {
    authService.switchDemoRole('admin');
    wx.reLaunch({ url: '/subPackages/admin/pages/admin-home/admin-home' });
  },
});
