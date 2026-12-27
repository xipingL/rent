const app = getApp();
const authService = require('../../../../services/auth');
const { STORE_STATUS, SUBSCRIBE_TEMPLATES } = require('../../../../config/constants');
const { formatDateTime, toDate } = require('../../../../utils/date');

function getTimeMs(val) {
  const d = toDate(val);
  return d ? d.getTime() : 0;
}

Page({
  data: {
    loading: true,
    demoMode: false,
    activeStatus: STORE_STATUS.PENDING,
    keyword: '',
    counts: {
      pending: 0,
      approved: 0,
      rejected: 0,
      disabled: 0,
    },
    tabs: [
      { key: STORE_STATUS.PENDING, label: '待审核', count: 0 },
      { key: STORE_STATUS.APPROVED, label: '已通过', count: 0 },
      { key: STORE_STATUS.REJECTED, label: '已驳回', count: 0 },
      { key: STORE_STATUS.DISABLED, label: '已停用', count: 0 },
    ],
    displayStores: [],
  },

  _allStores: [],

  async onShow() {
    await app.waitForReady();
    if (app.globalData.role !== 'admin') {
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    this.setData({ demoMode: Boolean(app.globalData.demoMode) });
    await this.loadStores();
  },

  async onPullDownRefresh() {
    await this.loadStores();
    wx.stopPullDownRefresh();
  },

  async loadStores() {
    try {
      const raw = await authService.listAllStores();
      const stores = raw
        .map((s) => {
          const regionText = Array.isArray(s.region) ? s.region.join(' ') : '';
          const fullAddress = [regionText, s.street].filter(Boolean).join(' ') || '-';
          return {
            ...s,
            regionText,
            fullAddress,
            submitTimeStr: formatDateTime(s.submitTime || s.createTime),
          };
        })
        .sort((a, b) => getTimeMs(b.submitTime || b.createTime) - getTimeMs(a.submitTime || a.createTime));

      const counts = {
        pending: 0,
        approved: 0,
        rejected: 0,
        disabled: 0,
      };
      stores.forEach((s) => {
        if (s.status === STORE_STATUS.PENDING) counts.pending += 1;
        else if (s.status === STORE_STATUS.APPROVED) counts.approved += 1;
        else if (s.status === STORE_STATUS.REJECTED) counts.rejected += 1;
        else if (s.status === STORE_STATUS.DISABLED) counts.disabled += 1;
      });

      this._allStores = stores;
      this.setData({
        loading: false,
        counts,
        tabs: [
          { key: STORE_STATUS.PENDING, label: '待审核', count: counts.pending },
          { key: STORE_STATUS.APPROVED, label: '已通过', count: counts.approved },
          { key: STORE_STATUS.REJECTED, label: '已驳回', count: counts.rejected },
          { key: STORE_STATUS.DISABLED, label: '已停用', count: counts.disabled },
        ],
      });
      this.applyFilters();
    } catch (err) {
      console.error('加载门店审核列表失败:', err);
      this.setData({ loading: false });
      wx.showToast({ title: '加载门店列表失败', icon: 'none' });
    }
  },

  onSwitchStatus(e) {
    const status = e.currentTarget.dataset.status;
    if (!status || status === this.data.activeStatus) return;
    this.setData({ activeStatus: status });
    this.applyFilters();
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
    this.applyFilters();
  },

  onClearKeyword() {
    this.setData({ keyword: '' });
    this.applyFilters();
  },

  applyFilters() {
    const { activeStatus, keyword } = this.data;
    const kw = String(keyword || '').trim().toLowerCase();

    const list = this._allStores.filter((s) => {
      if (s.status !== activeStatus) return false;
      if (!kw) return true;
      return [s.storeName, s.legalPersonName, s.regionText, s.street, s.legalPersonPhone].some(
        (field) => String(field || '').toLowerCase().includes(kw)
      );
    });

    this.setData({ displayStores: list });
  },

  onSubscribeReview() {
    if (app.globalData.demoMode || !wx.requestSubscribeMessage) {
      wx.showToast({ title: '演示模式已模拟开启待审核提醒', icon: 'none' });
      return;
    }
    wx.requestSubscribeMessage({
      tmplIds: [SUBSCRIBE_TEMPLATES.ADMIN_PENDING_REVIEW],
      success: () => {
        wx.showToast({ title: '已订阅待审核提醒', icon: 'success' });
      },
      fail: () => {
        wx.showToast({ title: '请先配置待审核订阅消息模板', icon: 'none' });
      },
    });
  },

  goToReview(e) {
    const storeId = e.currentTarget.dataset.id;
    if (!storeId) return;
    wx.navigateTo({ url: `/subPackages/admin/pages/admin-review/admin-review?id=${storeId}` });
  },

  onBackToMerchantDemo() {
    if (!app.globalData.demoMode) return;
    authService.switchDemoRole('merchant', STORE_STATUS.APPROVED);
    wx.switchTab({ url: '/pages/home/home' });
  },
});
