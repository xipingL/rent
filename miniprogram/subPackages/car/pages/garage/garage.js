const app = getApp();
const carService = require('../../../../services/car');
const { CAR_STATUS } = require('../../../../config/constants');

const SELECT_MODE_META = {
  rental: {
    title: '选择租赁车辆',
    subtitle: '仅显示空闲在库车辆',
    bannerTitle: '请选择一辆空闲车辆办理租赁',
    bannerDesc: '点击车辆卡片即可填写租赁信息',
  },
  sale: {
    title: '选择出售车辆',
    subtitle: '仅显示空闲在库车辆',
    bannerTitle: '请选择一辆空闲车辆办理出售',
    bannerDesc: '售出后车辆不可修改，完整保留车辆流转记录',
  },
  renew: {
    title: '选择续租车辆',
    subtitle: '显示租赁中与待结算车辆',
    bannerTitle: '请选择租赁中或待结算车辆办理续租',
    bannerDesc: '点击车辆卡片即可延长租期',
  },
  settle: {
    title: '选择结算车辆',
    subtitle: '待结算车辆优先靠前',
    bannerTitle: '已将待结算车辆排在前面，点击办理还车结算',
    bannerDesc: '结算后车辆将自动恢复为空闲在库状态',
  },
};

Page({
  data: {
    loading: true,
    selectMode: '',
    navTitle: '我的车库',
    navSubtitle: '车辆管理',
    bannerTitle: '',
    bannerDesc: '',
    activeStatus: 'all', // 'all' | 0 | 1 | 2 | 3 | 4
    keyword: '',
    allCars: [],
    filteredCars: [],
    tabs: [
      { key: 'all', label: '全部', count: 0 },
      { key: CAR_STATUS.IDLE, label: '空闲', count: 0 },
      { key: CAR_STATUS.RENTING, label: '租赁中', count: 0 },
      { key: CAR_STATUS.PENDING_SETTLE, label: '待结算', count: 0 },
      { key: CAR_STATUS.MAINTENANCE, label: '维修中', count: 0 },
      { key: CAR_STATUS.SOLD, label: '已售出', count: 0 },
    ],
  },

  onLoad(options) {
    const mode = options && options.selectMode ? String(options.selectMode).trim() : '';
    if (mode && SELECT_MODE_META[mode]) {
      const meta = SELECT_MODE_META[mode];
      this.setData({
        selectMode: mode,
        navTitle: meta.title,
        navSubtitle: meta.subtitle,
        bannerTitle: meta.bannerTitle,
        bannerDesc: meta.bannerDesc,
      });
      return;
    }

    if (options && options.status !== undefined && options.status !== '') {
      const statusNum = Number(options.status);
      const validStatuses = [
        CAR_STATUS.IDLE,
        CAR_STATUS.RENTING,
        CAR_STATUS.PENDING_SETTLE,
        CAR_STATUS.MAINTENANCE,
        CAR_STATUS.SOLD,
      ];
      if (validStatuses.includes(statusNum)) {
        this.setData({ activeStatus: statusNum });
      }
    }
  },

  async onShow() {
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    await this.loadCars();
  },

  async onPullDownRefresh() {
    await this.loadCars();
    wx.stopPullDownRefresh();
  },

  async loadCars() {
    try {
      const cars = await carService.listCars(false);
      this.setData({ allCars: cars, loading: false }, () => {
        this.applyFilters();
      });
    } catch (err) {
      console.error('加载车库列表失败:', err);
      this.setData({ loading: false });
      wx.showToast({ title: '加载车辆失败', icon: 'none' });
    }
  },

  applyFilters() {
    const { allCars, selectMode, activeStatus, keyword } = this.data;
    const kw = String(keyword || '').trim().toLowerCase();

    const matchesKeyword = (car) => {
      if (!kw) return true;
      const fields = [car.plateNo, car.frameNo, car.name, car.brand];
      return fields.some((f) => String(f || '').toLowerCase().includes(kw));
    };

    if (selectMode) {
      let scoped = allCars.filter((c) => {
        if (selectMode === 'rental' || selectMode === 'sale') {
          return c.status === CAR_STATUS.IDLE;
        }
        if (selectMode === 'renew' || selectMode === 'settle') {
          return c.status === CAR_STATUS.RENTING || c.status === CAR_STATUS.PENDING_SETTLE;
        }
        return true;
      });

      if (selectMode === 'settle') {
        scoped = scoped.slice().sort((a, b) => {
          const aPri = a.status === CAR_STATUS.PENDING_SETTLE ? 0 : 1;
          const bPri = b.status === CAR_STATUS.PENDING_SETTLE ? 0 : 1;
          if (aPri !== bPri) return aPri - bPri;
          return new Date(b.createTime || 0) - new Date(a.createTime || 0);
        });
      }

      const filteredCars = scoped.filter(matchesKeyword);
      this.setData({ filteredCars });
      return;
    }

    // 正常管理模式：计算各状态数量与筛选结果
    const counts = {
      all: allCars.length,
      [CAR_STATUS.IDLE]: 0,
      [CAR_STATUS.RENTING]: 0,
      [CAR_STATUS.PENDING_SETTLE]: 0,
      [CAR_STATUS.MAINTENANCE]: 0,
      [CAR_STATUS.SOLD]: 0,
    };
    allCars.forEach((c) => {
      if (counts[c.status] !== undefined) {
        counts[c.status] += 1;
      }
    });

    const tabs = [
      { key: 'all', label: '全部', count: counts.all },
      { key: CAR_STATUS.IDLE, label: '空闲', count: counts[CAR_STATUS.IDLE] },
      { key: CAR_STATUS.RENTING, label: '租赁中', count: counts[CAR_STATUS.RENTING] },
      { key: CAR_STATUS.PENDING_SETTLE, label: '待结算', count: counts[CAR_STATUS.PENDING_SETTLE] },
      { key: CAR_STATUS.MAINTENANCE, label: '维修中', count: counts[CAR_STATUS.MAINTENANCE] },
      { key: CAR_STATUS.SOLD, label: '已售出', count: counts[CAR_STATUS.SOLD] },
    ];

    const filteredCars = allCars.filter((c) => {
      const statusOk = activeStatus === 'all' ? true : c.status === activeStatus;
      return statusOk && matchesKeyword(c);
    });

    this.setData({ tabs, filteredCars });
  },

  onTabChange(e) {
    const rawKey = e.currentTarget.dataset.key;
    const activeStatus = rawKey === 'all' ? 'all' : Number(rawKey);
    if (activeStatus === this.data.activeStatus) return;
    this.setData({ activeStatus }, () => {
      this.applyFilters();
    });
  },

  onSearchInput(e) {
    this.setData({ keyword: e.detail.value }, () => {
      this.applyFilters();
    });
  },

  onClearSearch() {
    this.setData({ keyword: '' }, () => {
      this.applyFilters();
    });
  },

  onCardTap(e) {
    const carId = e.currentTarget.dataset.id;
    if (!carId) return;
    const { selectMode } = this.data;
    if (selectMode) {
      wx.navigateTo({
        url: `/subPackages/business/pages/${selectMode}/${selectMode}?id=${carId}`,
      });
      return;
    }
    wx.navigateTo({
      url: `/subPackages/car/pages/garage-detail/garage-detail?id=${carId}`,
    });
  },

  goToAddCar() {
    wx.navigateTo({ url: '/subPackages/car/pages/car-add/car-add' });
  },

  goToDetail(e) {
    const carId = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/subPackages/car/pages/garage-detail/garage-detail?id=${carId}` });
  },

  goToEdit(e) {
    const carId = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/subPackages/car/pages/garage-edit/garage-edit?id=${carId}` });
  },

  goToBusiness(e) {
    const carId = e.currentTarget.dataset.id;
    const type = e.currentTarget.dataset.type;
    if (!carId || !type) return;
    wx.navigateTo({ url: `/subPackages/business/pages/${type}/${type}?id=${carId}` });
  },

  onToggleMaintenance(e) {
    const carId = e.currentTarget.dataset.id;
    const toMaintenance = e.currentTarget.dataset.to === '1';
    const car = this.data.allCars.find((c) => c._id === carId);
    if (!car) return;

    const title = toMaintenance ? '标记为维修中' : '恢复空闲在库';
    const content = toMaintenance
      ? `确定将 ${car.name}（${car.plateNo}）标记为维修中？维修期间不可办理租赁与出售。`
      : `确认 ${car.name}（${car.plateNo}）已完成维修并恢复为空闲可租状态？`;

    wx.showModal({
      title,
      content,
      confirmText: toMaintenance ? '确认维修' : '恢复空闲',
      confirmColor: '#0066cc',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '更新状态...' });
        try {
          await carService.setMaintenanceStatus(car, toMaintenance);
          wx.hideLoading();
          wx.showToast({
            title: toMaintenance ? '已标记维修中' : '已恢复空闲',
            icon: 'success',
          });
          await this.loadCars();
        } catch (err) {
          wx.hideLoading();
          console.error('更新维修状态失败:', err);
          wx.showToast({ title: err.message || '操作失败', icon: 'none' });
        }
      },
    });
  },

  onDeleteCar(e) {
    const carId = e.currentTarget.dataset.id;
    const car = this.data.allCars.find((c) => c._id === carId);
    if (!car) return;

    if (car.status !== CAR_STATUS.IDLE && car.status !== CAR_STATUS.MAINTENANCE) {
      wx.showToast({ title: '仅空闲或维修中车辆允许删除', icon: 'none' });
      return;
    }

    wx.showModal({
      title: '确认删除车辆',
      content: `确定要删除 ${car.name}（${car.plateNo}）吗？删除后将从车库列表中移除。`,
      confirmText: '确认删除',
      confirmColor: '#ff3b30',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '正在删除...' });
        try {
          await carService.softDeleteCar(car);
          wx.hideLoading();
          wx.showToast({ title: '已删除车辆', icon: 'success' });
          await this.loadCars();
        } catch (err) {
          wx.hideLoading();
          console.error('删除车辆失败:', err);
          wx.showToast({ title: err.message || '删除失败', icon: 'none' });
        }
      },
    });
  },
});
