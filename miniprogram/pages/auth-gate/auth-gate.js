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
    showForm: false,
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

  _origFileMap: {},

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
    const origFileMap = {};
    if (store) {
      const urls = await storage.resolveTempUrls([
        store.businessLicense,
        store.legalIdCardFront,
        store.legalIdCardBack,
      ]);
      const tr = (v) => (v && urls[v] ? urls[v] : v || '');
      const bindOrig = (field, raw) => {
        const display = tr(raw);
        if (raw && display) {
          origFileMap[field] = { fileId: raw, url: display };
        }
        return display;
      };
      form = {
        storeName: store.storeName || '',
        region: store.region || [],
        street: store.street || '',
        reporterName: store.reporterName || '',
        reporterPhone: store.reporterPhone || '',
        businessLicense: bindOrig('businessLicense', store.businessLicense),
        legalPersonName: store.legalPersonName || '',
        legalPersonPhone: store.legalPersonPhone || '',
        legalIdCardFront: bindOrig('legalIdCardFront', store.legalIdCardFront),
        legalIdCardBack: bindOrig('legalIdCardBack', store.legalIdCardBack),
      };
    }
    this._origFileMap = origFileMap;

    const resolvedStatus = store ? store.status : STORE_STATUS.UNSUBMITTED;
    this.setData({
      loading: false,
      demoMode: app.globalData.demoMode,
      status: resolvedStatus,
      showForm: resolvedStatus === STORE_STATUS.REJECTED ? true : this.data.showForm,
      rejectReason: (store && store.rejectReason) || '',
      submitTimeStr: store && store.submitTime ? formatDateTime(store.submitTime) : formatDateTime(Date.now()),
      form,
    });
  },

  onStartAuthForm() {
    this.setData({ showForm: true });
  },

  onBackToWelcome() {
    this.setData({ showForm: false });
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

  onCopyReporterToLegal() {
    const { reporterName, reporterPhone } = this.data.form;
    if (!String(reporterName || '').trim() && !String(reporterPhone || '').trim()) {
      toastError('请先填写填报人姓名和手机');
      return;
    }
    this.setData({
      'form.legalPersonName': reporterName || '',
      'form.legalPersonPhone': reporterPhone || '',
    });
    wx.showToast({ title: '已同步填报人信息', icon: 'none' });
  },

  onPhotoChange(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: e.detail.value || '' });
  },

  validate() {
    const f = this.data.form;
    if (!f.storeName.trim()) return toastError('请输入门店名称');
    if (!f.region || f.region.length < 2) return toastError('请选择门店区域');
    if (!f.street.trim()) return toastError('请输入街道或详细地址');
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

    const resolvePhoto = (field) => {
      const val = this.data.form[field] || '';
      const orig = this._origFileMap && this._origFileMap[field];
      if (orig && orig.url && val === orig.url) {
        return orig.fileId;
      }
      return val;
    };
    const submitForm = {
      ...this.data.form,
      businessLicense: resolvePhoto('businessLicense'),
      legalIdCardFront: resolvePhoto('legalIdCardFront'),
      legalIdCardBack: resolvePhoto('legalIdCardBack'),
    };

    this.setData({ submitting: true });
    wx.showLoading({ title: '提交审核中...' });
    try {
      await authService.submitStoreAuth(submitForm);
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

  // 演示模式下切换未授权欢迎页、填表、审核中、未通过、已停用与角色
  onDemoPreviewStatus(e) {
    const targetStatus = e.currentTarget.dataset.status;
    const openForm = e.currentTarget.dataset.form === '1';
    if (!targetStatus) return;
    authService.switchDemoRole('merchant', targetStatus);
    const nextData = {
      status: targetStatus,
      showForm: targetStatus === STORE_STATUS.REJECTED ? true : openForm,
      submitTimeStr: this.data.submitTimeStr || formatDateTime(Date.now()),
    };
    if (targetStatus === STORE_STATUS.REJECTED && !this.data.rejectReason) {
      nextData.rejectReason = '营业执照边角有反光，请重新拍摄清晰照片';
    }
    this.setData(nextData);
  },

  onDemoEnterMerchant() {
    authService.switchDemoRole('merchant', STORE_STATUS.APPROVED);
    wx.switchTab({ url: '/pages/home/home' });
  },

  onDemoEnterAdmin() {
    authService.switchDemoRole('admin');
    wx.reLaunch({ url: '/subPackages/admin/pages/admin-home/admin-home' });
  },
});
