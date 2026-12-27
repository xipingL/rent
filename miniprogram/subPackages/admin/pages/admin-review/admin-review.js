const app = getApp();
const authService = require('../../../../services/auth');
const storage = require('../../../../services/storage');
const { STORE_STATUS } = require('../../../../config/constants');
const { formatDateTime } = require('../../../../utils/date');

const REJECT_PRESETS = [
  '营业执照照片反光或边缘不清，请重新拍摄上传',
  '法人身份证正反面信息不清晰，请重新上传',
  '门店名称或详细地址与营业执照信息不一致',
];

Page({
  data: {
    loading: true,
    submitting: false,
    store: null,
    regionText: '',
    submitTimeStr: '',
    reviewTimeStr: '',
    businessLicenseUrl: '',
    legalIdCardFrontUrl: '',
    legalIdCardBackUrl: '',
    previewUrls: [],
    showRejectModal: false,
    rejectReasonInput: '',
    rejectPresets: REJECT_PRESETS,
  },

  _storeId: '',

  onLoad(options) {
    this._storeId = (options && options.id) || '';
  },

  async onShow() {
    await app.waitForReady();
    if (app.globalData.role !== 'admin') {
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    await this.loadStore();
  },

  async loadStore() {
    if (!this._storeId) {
      this.setData({ loading: false, store: null });
      return;
    }
    this.setData({ loading: true });
    try {
      const store = await authService.getStoreById(this._storeId);
      if (!store) {
        this.setData({ loading: false, store: null });
        return;
      }

      const map = await storage.resolveTempUrls([
        store.businessLicense,
        store.legalIdCardFront,
        store.legalIdCardBack,
      ]);
      const tr = (v) => (v && map[v] ? map[v] : v || '');

      const businessLicenseUrl = tr(store.businessLicense);
      const legalIdCardFrontUrl = tr(store.legalIdCardFront);
      const legalIdCardBackUrl = tr(store.legalIdCardBack);
      const previewUrls = [businessLicenseUrl, legalIdCardFrontUrl, legalIdCardBackUrl].filter(Boolean);

      this.setData({
        loading: false,
        store,
        regionText: Array.isArray(store.region) ? store.region.join(' ') : '-',
        submitTimeStr: formatDateTime(store.submitTime || store.createTime),
        reviewTimeStr: store.reviewTime ? formatDateTime(store.reviewTime) : '',
        businessLicenseUrl,
        legalIdCardFrontUrl,
        legalIdCardBackUrl,
        previewUrls,
      });
    } catch (err) {
      console.error('加载门店详情失败:', err);
      this.setData({ loading: false });
      wx.showToast({ title: '加载门店资料失败', icon: 'none' });
    }
  },

  onPreviewImage(e) {
    const current = e.currentTarget.dataset.url;
    const urls = this.data.previewUrls;
    if (!current || urls.length === 0) return;
    wx.previewImage({
      current,
      urls,
    });
  },

  onCallPhone(e) {
    const phone = e.currentTarget.dataset.phone;
    if (!phone) return;
    wx.makePhoneCall({ phoneNumber: String(phone) });
  },

  onOpenRejectModal() {
    this.setData({
      showRejectModal: true,
      rejectReasonInput: '',
    });
  },

  onCloseRejectModal() {
    if (this.data.submitting) return;
    this.setData({ showRejectModal: false });
  },

  onRejectInput(e) {
    this.setData({ rejectReasonInput: e.detail.value });
  },

  onPickRejectPreset(e) {
    const text = e.currentTarget.dataset.text || '';
    this.setData({ rejectReasonInput: text });
  },

  async onConfirmReject() {
    if (this.data.submitting) return;
    const reason = String(this.data.rejectReasonInput || '').trim();
    if (!reason) {
      wx.showToast({ title: '请填写明确的驳回原因', icon: 'none' });
      return;
    }
    await this.executeReview(STORE_STATUS.REJECTED, reason, '已驳回申请');
    this.setData({ showRejectModal: false, rejectReasonInput: '' });
  },

  onApprove() {
    if (this.data.submitting || !this.data.store) return;
    const isFromRejected = this.data.store.status === STORE_STATUS.REJECTED;
    wx.showModal({
      title: isFromRejected ? '确认直接审核通过' : '确认审核通过',
      content: `核验无误后将放行「${this.data.store.storeName}」进入门店工作台，是否继续？`,
      confirmText: '确认通过',
      success: (res) => {
        if (res.confirm) {
          this.executeReview(STORE_STATUS.APPROVED, '', '已审核通过');
        }
      },
    });
  },

  onDisableStore() {
    if (this.data.submitting || !this.data.store) return;
    wx.showModal({
      title: '确认停用门店',
      content: `停用后「${this.data.store.storeName}」将暂停使用业务功能，历史档案仍完整保留。是否继续？`,
      confirmText: '确认停用',
      confirmColor: '#d03238',
      success: (res) => {
        if (res.confirm) {
          this.executeReview(STORE_STATUS.DISABLED, '', '已停用该门店');
        }
      },
    });
  },

  onEnableStore() {
    if (this.data.submitting || !this.data.store) return;
    wx.showModal({
      title: '确认重新启用',
      content: `重新启用后「${this.data.store.storeName}」将恢复正常营业操作权限，是否继续？`,
      confirmText: '确认启用',
      success: (res) => {
        if (res.confirm) {
          this.executeReview(STORE_STATUS.APPROVED, '', '已重新启用门店');
        }
      },
    });
  },

  async executeReview(nextStatus, rejectReason, successMsg) {
    this.setData({ submitting: true });
    wx.showLoading({ title: '提交审核结果...' });
    try {
      await authService.reviewStore(this._storeId, nextStatus, rejectReason);
      wx.hideLoading();
      wx.showToast({ title: successMsg, icon: 'success' });
      this.setData({ submitting: false });
      await this.loadStore();
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      console.error('审核操作失败:', err);
      wx.showToast({ title: err.message || '操作失败，请重试', icon: 'none' });
    }
  },

  noop() {},
});
