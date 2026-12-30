const app = getApp();
const authService = require('../../services/auth');
const storage = require('../../services/storage');
const i18n = require('../../i18n/index');
const { STORE_STATUS, SUBSCRIBE_TEMPLATES } = require('../../config/constants');
const { isValidPhone, sanitizePhone, toastError } = require('../../utils/validator');

Page({
  data: {
    lang: i18n.getLang(),
    langLabel: i18n.getLangMeta().label,
    languages: i18n.LANGUAGES,
    i18n: i18n.getDict(),
    userInfo: { name: i18n.t('profile.defaultUser'), avatarUrl: '' },
    store: null,
    regionText: '',
    demoMode: false,
    showEditStore: false,
    showLangModal: false,
    editForm: {
      storeName: '',
      region: [],
      street: '',
      reporterName: '',
      reporterPhone: '',
    },
  },

  onLoad() {
    this._unsubI18n = i18n.subscribe(() => {
      i18n.applyI18n(this);
      this.loadProfile();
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
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ active: 3 });
    }
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    await this.loadProfile();
  },

  async loadProfile() {
    const user = app.globalData.userInfo || { name: i18n.t('profile.defaultUser'), avatar: '' };
    const store = app.globalData.store || null;

    let avatarUrl = user.avatar || '';
    if (avatarUrl && storage.isCloudFile(avatarUrl)) {
      const map = await storage.resolveTempUrls([avatarUrl]);
      avatarUrl = map[avatarUrl] || avatarUrl;
    }

    this.setData({
      userInfo: { name: user.name || i18n.t('profile.defaultUser'), avatarUrl },
      store,
      regionText: store && Array.isArray(store.region) ? store.region.join(' ') : '',
      demoMode: app.globalData.demoMode,
    });
  },

  onOpenLangModal() {
    this.setData({ showLangModal: true });
  },

  onCloseLangModal() {
    this.setData({ showLangModal: false });
  },

  onSelectLang(e) {
    const code = e.currentTarget.dataset.code;
    if (!code) return;
    i18n.setLang(code);
    i18n.applyI18n(this);
    this.setData({ showLangModal: false });
    wx.showToast({ title: i18n.t('common.langSwitched'), icon: 'none' });
    this.loadProfile();
  },

  onChooseAvatar() {
    const handlePath = async (localPath) => {
      if (!localPath) return;
      wx.showLoading({ title: i18n.t('profile.uploadingAvatar') });
      try {
        await authService.updateUserProfile({ avatar: localPath });
        await this.loadProfile();
        wx.hideLoading();
        wx.showToast({ title: i18n.t('profile.avatarUpdated'), icon: 'success' });
      } catch (err) {
        wx.hideLoading();
        toastError(i18n.t('profile.avatarFailed'));
      }
    };

    if (wx.chooseMedia) {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sizeType: ['compressed'],
        success: (res) => handlePath(res.tempFiles && res.tempFiles[0] && res.tempFiles[0].tempFilePath),
      });
    } else {
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        success: (res) => handlePath(res.tempFilePaths && res.tempFilePaths[0]),
      });
    }
  },

  onEditName() {
    wx.showModal({
      title: i18n.t('profile.renameTitle'),
      editable: true,
      placeholderText: i18n.t('profile.renamePh'),
      content: this.data.userInfo.name || '',
      success: async (res) => {
        if (res.confirm && res.content && res.content.trim()) {
          await authService.updateUserProfile({ name: res.content.trim() });
          await this.loadProfile();
          wx.showToast({ title: i18n.t('profile.nameUpdated'), icon: 'success' });
        }
      },
    });
  },

  onOpenStoreEdit() {
    const s = this.data.store;
    if (!s) return;
    this.setData({
      showEditStore: true,
      editForm: {
        storeName: s.storeName || '',
        region: s.region || [],
        street: s.street || '',
        reporterName: s.reporterName || '',
        reporterPhone: s.reporterPhone || '',
      },
    });
  },

  onCloseStoreEdit() {
    this.setData({ showEditStore: false });
  },

  onEditInput(e) {
    const field = e.currentTarget.dataset.field;
    let val = e.detail.value;
    if (field === 'reporterPhone') val = sanitizePhone(val);
    this.setData({ [`editForm.${field}`]: val });
  },

  onEditRegion(e) {
    this.setData({ 'editForm.region': e.detail.value || [] });
  },

  async onSaveStoreBasic() {
    const f = this.data.editForm;
    if (!f.storeName.trim()) return toastError(i18n.t('auth.valStoreName'));
    if (!f.region || f.region.length < 2) return toastError(i18n.t('auth.valRegion'));
    if (!f.street.trim()) return toastError(i18n.t('auth.valStreet'));
    if (!f.reporterName.trim()) return toastError(i18n.t('auth.valReporterName'));
    if (!isValidPhone(f.reporterPhone)) return toastError(i18n.t('auth.valReporterPhone'));

    wx.showLoading({ title: i18n.t('common.saving') });
    try {
      await authService.updateStoreBasic(this.data.store._id, f);
      wx.hideLoading();
      this.setData({ showEditStore: false });
      await this.loadProfile();
      wx.showToast({ title: i18n.t('profile.storeUpdated'), icon: 'success' });
    } catch (err) {
      wx.hideLoading();
      toastError(i18n.t('profile.updateFailed'));
    }
  },

  onSubscribeExpire() {
    if (app.globalData.demoMode || !wx.requestSubscribeMessage) {
      wx.showToast({ title: i18n.t('profile.demoNotifyOn'), icon: 'none' });
      return;
    }
    wx.requestSubscribeMessage({
      tmplIds: [SUBSCRIBE_TEMPLATES.RENTAL_EXPIRE],
      success: () => wx.showToast({ title: i18n.t('profile.notifyOn'), icon: 'success' }),
      fail: () => wx.showToast({ title: i18n.t('profile.notifyConfigTip'), icon: 'none' }),
    });
  },

  goToQueryCenter() {
    wx.navigateTo({ url: '/subPackages/business/pages/query-center/query-center' });
  },

  goToOperationLog() {
    wx.navigateTo({ url: '/subPackages/business/pages/operation-log/operation-log' });
  },

  // 演示模式下快捷切换未认证页面与管理员审核
  onDemoSwitchAdmin() {
    authService.switchDemoRole('admin');
    wx.reLaunch({ url: '/subPackages/admin/pages/admin-home/admin-home' });
  },

  onDemoSwitchAuthGate() {
    authService.switchDemoRole('merchant', STORE_STATUS.UNSUBMITTED);
    wx.reLaunch({ url: '/pages/auth-gate/auth-gate' });
  },
});
