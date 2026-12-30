const app = getApp();
const authService = require('../../../../services/auth');
const storage = require('../../../../services/storage');
const { STORE_STATUS } = require('../../../../config/constants');
const { formatDateTime } = require('../../../../utils/date');
const i18n = require('../../../../i18n/index');

function getRejectPresets() {
  const presets = i18n.t('admin.rejectPresets');
  return Array.isArray(presets) ? presets : [];
}

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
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
    rejectPresets: getRejectPresets(),
  },

  _storeId: '',

  onLoad(options) {
    i18n.applyI18n(this);
    this.setData({ rejectPresets: getRejectPresets() });
    this._unsubI18n = i18n.subscribe(() => {
      this.refreshI18n();
    });
    this._storeId = (options && options.id) || '';
  },

  async onShow() {
    this.refreshI18n();
    await app.waitForReady();
    if (app.globalData.role !== 'admin') {
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    await this.loadStore();
  },

  onUnload() {
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  refreshI18n() {
    i18n.applyI18n(this);
    this.setData({
      rejectPresets: getRejectPresets(),
    });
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
      wx.showToast({ title: i18n.t('common.loadFailed'), icon: 'none' });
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
      rejectPresets: getRejectPresets(),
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
      wx.showToast({ title: i18n.t('admin.valRejectReason'), icon: 'none' });
      return;
    }
    await this.executeReview(STORE_STATUS.REJECTED, reason, i18n.t('admin.rejectDone'));
    this.setData({ showRejectModal: false, rejectReasonInput: '' });
  },

  onApprove() {
    if (this.data.submitting || !this.data.store) return;
    const name = this.data.store.storeName || i18n.t('admin.unnamedStore');
    wx.showModal({
      title: i18n.t('admin.approveTitle'),
      content: i18n.t('admin.approveContent', { name }),
      confirmText: i18n.t('admin.btnApprove'),
      cancelText: i18n.t('common.cancel'),
      confirmColor: '#0066cc',
      success: (res) => {
        if (res.confirm) {
          this.executeReview(STORE_STATUS.APPROVED, '', i18n.t('admin.approveDone'));
        }
      },
    });
  },

  onDisableStore() {
    if (this.data.submitting || !this.data.store) return;
    const name = this.data.store.storeName || i18n.t('admin.unnamedStore');
    wx.showModal({
      title: i18n.t('admin.disableTitle'),
      content: i18n.t('admin.disableContent', { name }),
      confirmText: i18n.t('admin.btnDisable'),
      cancelText: i18n.t('common.cancel'),
      confirmColor: '#ff3b30',
      success: (res) => {
        if (res.confirm) {
          this.executeReview(STORE_STATUS.DISABLED, '', i18n.t('admin.disableDone'));
        }
      },
    });
  },

  onEnableStore() {
    if (this.data.submitting || !this.data.store) return;
    const name = this.data.store.storeName || i18n.t('admin.unnamedStore');
    wx.showModal({
      title: i18n.t('admin.enableTitle'),
      content: i18n.t('admin.enableContent', { name }),
      confirmText: i18n.t('admin.btnEnable'),
      cancelText: i18n.t('common.cancel'),
      confirmColor: '#0066cc',
      success: (res) => {
        if (res.confirm) {
          this.executeReview(STORE_STATUS.APPROVED, '', i18n.t('admin.enableDone'));
        }
      },
    });
  },

  async executeReview(nextStatus, rejectReason, successMsg) {
    this.setData({ submitting: true });
    wx.showLoading({ title: i18n.t('admin.submittingReview') });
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
      wx.showToast({ title: err.message || i18n.t('common.opFailed'), icon: 'none' });
    }
  },

  noop() {},
});
