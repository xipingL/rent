const app = getApp();
const logService = require('../../../../services/log');
const { toDate } = require('../../../../utils/date');
const i18n = require('../../../../i18n/index');

const PAGE_SIZE = 20;

const ACTION_KEYS = ['', 'create', 'update', 'delete', 'maintenance', 'rent', 'renew', 'settle', 'sale'];

const ACTION_TONE = {
  create: 'positive',
  update: 'neutral',
  delete: 'negative',
  maintenance: 'warning',
  rent: 'info',
  renew: 'info',
  settle: 'positive',
  sale: 'dark',
};

function buildActionOptions() {
  return ACTION_KEYS.map((key) => ({
    key,
    label: key ? i18n.t(`status.action.${key}`) : i18n.t('status.action.all'),
  }));
}

function getActionLabel(action) {
  if (!action) return i18n.t('status.action.default');
  const key = `status.action.${action}`;
  const val = i18n.t(key);
  return val !== key ? val : i18n.t('status.action.default');
}

function getCollectionLabel(collection) {
  if (!collection) return i18n.t('status.collection.default');
  const key = `status.collection.${collection}`;
  const val = i18n.t(key);
  return val !== key ? val : i18n.t('status.collection.default');
}

function parseDateBound(dateStr, isEnd) {
  if (!dateStr) return null;
  const parts = String(dateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return isEnd
    ? new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999).getTime()
    : new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0).getTime();
}

function getTimeMs(val) {
  const d = toDate(val);
  return d ? d.getTime() : 0;
}

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
    loading: true,
    actionOptions: buildActionOptions(),
    actionIndex: 0,
    keyword: '',
    startDate: '',
    endDate: '',
    hasActiveFilters: false,
    totalCount: 0,
    displayLogs: [],
    hasMore: false,
    loadMoreText: '',
    allShownText: '',
  },

  _allLogs: [],
  _filteredLogs: [],
  _page: 1,

  onLoad() {
    i18n.applyI18n(this);
    this._unsubI18n = i18n.subscribe(() => {
      this.refreshI18n();
    });
  },

  async onShow() {
    this.refreshI18n();
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    await this.loadLogs();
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
      actionOptions: buildActionOptions(),
    });
    if (this._allLogs.length > 0) {
      this._allLogs = this._allLogs.map((item) => ({
        ...item,
        actionLabel: getActionLabel(item.action),
        collectionLabel: getCollectionLabel(item.collection),
      }));
      this.applyFilters(false);
    }
  },

  async onPullDownRefresh() {
    await this.loadLogs();
    wx.stopPullDownRefresh();
  },

  onReachBottom() {
    this.loadMore();
  },

  async loadLogs() {
    try {
      const raw = await logService.listLogs();
      const sorted = raw
        .map((item) => ({
          ...item,
          tone: ACTION_TONE[item.action] || 'neutral',
          actionLabel: getActionLabel(item.action),
          collectionLabel: getCollectionLabel(item.collection),
          canOpenCar: Boolean(item.car_id && item.action !== 'delete'),
        }))
        .sort((a, b) => getTimeMs(b.createTime) - getTimeMs(a.createTime));

      this._allLogs = sorted;
      this.setData({ loading: false });
      this.applyFilters(true);
    } catch (err) {
      console.error('加载操作记录失败:', err);
      this.setData({ loading: false });
      wx.showToast({ title: i18n.t('common.loadFailed'), icon: 'none' });
    }
  },

  onActionChange(e) {
    const idx = Number(e.detail.value) || 0;
    this.setData({ actionIndex: idx });
    this.applyFilters(true);
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
    this.applyFilters(true);
  },

  onClearKeyword() {
    this.setData({ keyword: '' });
    this.applyFilters(true);
  },

  onStartDateChange(e) {
    const val = e.detail.value;
    if (this.data.endDate && val > this.data.endDate) {
      wx.showToast({ title: i18n.t('common.startAfterEnd'), icon: 'none' });
      return;
    }
    this.setData({ startDate: val });
    this.applyFilters(true);
  },

  onEndDateChange(e) {
    const val = e.detail.value;
    if (this.data.startDate && val < this.data.startDate) {
      wx.showToast({ title: i18n.t('common.endBeforeStart'), icon: 'none' });
      return;
    }
    this.setData({ endDate: val });
    this.applyFilters(true);
  },

  onResetFilters() {
    this.setData({
      actionIndex: 0,
      keyword: '',
      startDate: '',
      endDate: '',
    });
    this.applyFilters(true);
  },

  applyFilters(resetPage) {
    const { actionIndex, keyword, startDate, endDate, actionOptions } = this.data;
    const actionKey = (actionOptions[actionIndex] && actionOptions[actionIndex].key) || '';
    const kw = String(keyword || '').trim().toLowerCase();
    const startMs = parseDateBound(startDate, false);
    const endMs = parseDateBound(endDate, true);

    const filtered = this._allLogs.filter((item) => {
      if (actionKey && item.action !== actionKey) return false;
      if (kw && !String(item.remark || '').toLowerCase().includes(kw)) return false;
      if (startMs || endMs) {
        const ts = getTimeMs(item.createTime);
        if (!ts) return false;
        if (startMs && ts < startMs) return false;
        if (endMs && ts > endMs) return false;
      }
      return true;
    });

    if (resetPage) this._page = 1;
    this._filteredLogs = filtered;

    const totalCount = filtered.length;
    const displayLogs = filtered.slice(0, this._page * PAGE_SIZE);
    this.setData({
      totalCount,
      displayLogs,
      hasMore: displayLogs.length < totalCount,
      hasActiveFilters: Boolean(actionKey || kw || startDate || endDate),
      loadMoreText: i18n.t('common.loadMore', { shown: displayLogs.length, total: totalCount }),
      allShownText: i18n.t('common.allShown', { total: totalCount }),
    });
  },

  loadMore() {
    if (!this.data.hasMore) return;
    this._page += 1;
    const totalCount = this._filteredLogs.length;
    const displayLogs = this._filteredLogs.slice(0, this._page * PAGE_SIZE);
    this.setData({
      displayLogs,
      hasMore: displayLogs.length < totalCount,
      loadMoreText: i18n.t('common.loadMore', { shown: displayLogs.length, total: totalCount }),
      allShownText: i18n.t('common.allShown', { total: totalCount }),
    });
  },

  goToCarDetail(e) {
    const carId = e.currentTarget.dataset.carId;
    if (!carId) return;
    wx.navigateTo({ url: `/subPackages/car/pages/garage-detail/garage-detail?id=${carId}` });
  },
});
