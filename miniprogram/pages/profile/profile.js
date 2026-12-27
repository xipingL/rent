const app = getApp();
const authService = require('../../services/auth');
const storage = require('../../services/storage');
const { STORE_STATUS, SUBSCRIBE_TEMPLATES } = require('../../config/constants');
const { isValidPhone, sanitizePhone, toastError } = require('../../utils/validator');

Page({
  data: {
    userInfo: { name: '商家用户', avatarUrl: '' },
    store: null,
    regionText: '',
    demoMode: false,
    showEditStore: false,
    editForm: {
      storeName: '',
      region: [],
      street: '',
      reporterName: '',
      reporterPhone: '',
    },
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ active: 3 });
    }
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    await this.loadProfile();
  },

  async loadProfile() {
    const user = app.globalData.userInfo || { name: '商家用户', avatar: '' };
    const store = app.globalData.store || null;

    let avatarUrl = user.avatar || '';
    if (avatarUrl && storage.isCloudFile(avatarUrl)) {
      const map = await storage.resolveTempUrls([avatarUrl]);
      avatarUrl = map[avatarUrl] || avatarUrl;
    }

    this.setData({
      userInfo: { name: user.name || '商家用户', avatarUrl },
      store,
      regionText: store && Array.isArray(store.region) ? store.region.join(' ') : '',
      demoMode: app.globalData.demoMode,
    });
  },

  onChooseAvatar() {
    const handlePath = async (localPath) => {
      if (!localPath) return;
      wx.showLoading({ title: '上传头像...' });
      try {
        await authService.updateUserProfile({ avatar: localPath });
        await this.loadProfile();
        wx.hideLoading();
        wx.showToast({ title: '头像已更新', icon: 'success' });
      } catch (err) {
        wx.hideLoading();
        toastError('上传头像失败');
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
      title: '修改昵称',
      editable: true,
      placeholderText: '请输入商家显示名称',
      content: this.data.userInfo.name || '',
      success: async (res) => {
        if (res.confirm && res.content && res.content.trim()) {
          await authService.updateUserProfile({ name: res.content.trim() });
          await this.loadProfile();
          wx.showToast({ title: '名称已更新', icon: 'success' });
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
    if (!f.storeName.trim()) return toastError('请输入门店名称');
    if (!f.region || f.region.length < 2) return toastError('请选择门店区域');
    if (!f.street.trim()) return toastError('请输入街道/乡镇');
    if (!f.reporterName.trim()) return toastError('请输入填报人姓名');
    if (!isValidPhone(f.reporterPhone)) return toastError('请输入正确的手机号');

    wx.showLoading({ title: '保存中...' });
    try {
      await authService.updateStoreBasic(this.data.store._id, f);
      wx.hideLoading();
      this.setData({ showEditStore: false });
      await this.loadProfile();
      wx.showToast({ title: '门店信息已更新', icon: 'success' });
    } catch (err) {
      wx.hideLoading();
      toastError('更新失败');
    }
  },

  onSubscribeExpire() {
    if (app.globalData.demoMode || !wx.requestSubscribeMessage) {
      wx.showToast({ title: '演示模式已模拟开启到期提醒', icon: 'none' });
      return;
    }
    wx.requestSubscribeMessage({
      tmplIds: [SUBSCRIBE_TEMPLATES.RENTAL_EXPIRE],
      success: () => wx.showToast({ title: '已订阅到期提醒', icon: 'success' }),
      fail: () => wx.showToast({ title: '请先配置订阅消息模板', icon: 'none' }),
    });
  },

  goToQueryCenter() {
    wx.navigateTo({ url: '/subPackages/business/pages/query-center/query-center' });
  },

  goToOperationLog() {
    wx.navigateTo({ url: '/subPackages/business/pages/operation-log/operation-log' });
  },

  // 演示模式下切换体验不同角色与门禁窗口
  onDemoSwitchAdmin() {
    authService.switchDemoRole('admin');
    wx.reLaunch({ url: '/subPackages/admin/pages/admin-home/admin-home' });
  },

  onDemoSwitchAuthGate() {
    authService.switchDemoRole('merchant', STORE_STATUS.UNSUBMITTED);
    wx.reLaunch({ url: '/pages/auth-gate/auth-gate' });
  },
});
