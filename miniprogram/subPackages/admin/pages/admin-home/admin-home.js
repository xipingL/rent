const app = getApp();
const authService = require('../../../../services/auth');
const { STORE_STATUS, SUBSCRIBE_TEMPLATES } = require('../../../../config/constants');
const { formatDateTime, toDate } = require('../../../../utils/date');
const i18n = require('../../../../i18n/index');

function getTimeMs(val) {
  const d = toDate(val);
  return d ? d.getTime() : 0;
}

function buildTabs(counts) {
  const c = counts || {};
  return [
    { key: STORE_STATUS.PENDING, label: i18n.t('admin.tabPending'), count: c.pending || 0 },
    { key: STORE_STATUS.APPROVED, label: i18n.t('admin.tabApproved'), count: c.approved || 0 },
    { key: STORE_STATUS.REJECTED, label: i18n.t('admin.tabRejected'), count: c.rejected || 0 },
    { key: STORE_STATUS.DISABLED, label: i18n.t('admin.tabDisabled'), count: c.disabled || 0 },
  ];
}

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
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
    tabs: buildTabs(),
    displayStores: [],
  },

  _allStores: [],

  onLoad() {
    i18n.applyI18n(this);
    this._unsubI18n = i18n.subscribe(() => {
      this.refreshI18n();
    });
  },

  async onShow() {
    this.refreshI18n();
    await app.waitForReady();
    if (app.globalData.role !== 'admin') {
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    this.setData({ demoMode: Boolean(app.globalData.demoMode) });
    await this.loadStores();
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
      tabs: buildTabs(this.data.counts),
    });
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
        tabs: buildTabs(counts),
      });
      this.applyFilters();
    } catch (err) {
      console.error('加载门店审核列表失败:', err);
      this.setData({ loading: false });
      wx.showToast({ title: i18n.t('common.loadFailed'), icon: 'none' });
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
      wx.showToast({ title: i18n.t('admin.demoSubToast'), icon: 'none' });
      return;
    }
    wx.requestSubscribeMessage({
      tmplIds: [SUBSCRIBE_TEMPLATES.ADMIN_PENDING_REVIEW],
      success: () => {
        wx.showToast({ title: i18n.t('admin.subSuccess'), icon: 'success' });
      },
      fail: () => {
        wx.showToast({ title: i18n.t('admin.subConfigTip'), icon: 'none' });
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
    wx.reLaunch({ url: '/pages/home/home' });
  },
});
