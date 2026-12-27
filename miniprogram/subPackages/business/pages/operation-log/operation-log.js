const app = getApp();
const logService = require('../../../../services/log');
const { toDate } = require('../../../../utils/date');

const PAGE_SIZE = 20;

const ACTION_OPTIONS = [
  { key: '', label: '全部操作' },
  { key: 'create', label: '车辆入库' },
  { key: 'update', label: '编辑车辆' },
  { key: 'delete', label: '删除车辆' },
  { key: 'maintenance', label: '维修变更' },
  { key: 'rent', label: '办理租赁' },
  { key: 'renew', label: '办理续租' },
  { key: 'settle', label: '还车结算' },
  { key: 'sale', label: '二手车销售' },
];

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

const COLLECTION_LABEL = {
  car: '车辆档案',
  rental: '租赁业务',
  sale: '销售业务',
};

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
    loading: true,
    actionOptions: ACTION_OPTIONS,
    actionIndex: 0,
    keyword: '',
    startDate: '',
    endDate: '',
    hasActiveFilters: false,
    totalCount: 0,
    displayLogs: [],
    hasMore: false,
  },

  _allLogs: [],
  _filteredLogs: [],
  _page: 1,

  async onShow() {
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    await this.loadLogs();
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
          collectionLabel: COLLECTION_LABEL[item.collection] || '业务记录',
          canOpenCar: Boolean(item.car_id && item.action !== 'delete'),
        }))
        .sort((a, b) => getTimeMs(b.createTime) - getTimeMs(a.createTime));

      this._allLogs = sorted;
      this.setData({ loading: false });
      this.applyFilters(true);
    } catch (err) {
      console.error('加载操作日志失败:', err);
      this.setData({ loading: false });
      wx.showToast({ title: '加载日志失败', icon: 'none' });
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
      wx.showToast({ title: '开始日期不能晚于结束日期', icon: 'none' });
      return;
    }
    this.setData({ startDate: val });
    this.applyFilters(true);
  },

  onEndDateChange(e) {
    const val = e.detail.value;
    if (this.data.startDate && val < this.data.startDate) {
      wx.showToast({ title: '结束日期不能早于开始日期', icon: 'none' });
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
    const { actionIndex, keyword, startDate, endDate } = this.data;
    const actionKey = (ACTION_OPTIONS[actionIndex] && ACTION_OPTIONS[actionIndex].key) || '';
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

    const displayLogs = filtered.slice(0, this._page * PAGE_SIZE);
    this.setData({
      totalCount: filtered.length,
      displayLogs,
      hasMore: displayLogs.length < filtered.length,
      hasActiveFilters: Boolean(actionKey || kw || startDate || endDate),
    });
  },

  loadMore() {
    if (!this.data.hasMore) return;
    this._page += 1;
    const displayLogs = this._filteredLogs.slice(0, this._page * PAGE_SIZE);
    this.setData({
      displayLogs,
      hasMore: displayLogs.length < this._filteredLogs.length,
    });
  },

  goToCarDetail(e) {
    const carId = e.currentTarget.dataset.carId;
    if (!carId) return;
    wx.navigateTo({ url: `/subPackages/car/pages/garage-detail/garage-detail?id=${carId}` });
  },
});
