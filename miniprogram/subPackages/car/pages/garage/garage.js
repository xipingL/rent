const app = getApp();
const carService = require('../../../../services/car');
const { CAR_STATUS } = require('../../../../config/constants');
const i18n = require('../../../../i18n/index');

const VALID_SELECT_MODES = ['rental', 'sale', 'renew', 'settle'];

function getSelectModeMeta(mode) {
  if (!mode || !VALID_SELECT_MODES.includes(mode)) return null;
  return {
    title: i18n.t(`garage.selectModes.${mode}.title`),
    subtitle: i18n.t(`garage.selectModes.${mode}.subtitle`),
    bannerTitle: i18n.t(`garage.selectModes.${mode}.bannerTitle`),
    bannerDesc: i18n.t(`garage.selectModes.${mode}.bannerDesc`),
  };
}

function buildTabs(counts = {}) {
  return [
    { key: 'all', label: i18n.t('status.carShort.all'), count: counts.all || 0 },
    { key: CAR_STATUS.IDLE, label: i18n.t('status.carShort.0'), count: counts[CAR_STATUS.IDLE] || 0 },
    { key: CAR_STATUS.RENTING, label: i18n.t('status.carShort.1'), count: counts[CAR_STATUS.RENTING] || 0 },
    { key: CAR_STATUS.PENDING_SETTLE, label: i18n.t('status.carShort.2'), count: counts[CAR_STATUS.PENDING_SETTLE] || 0 },
    { key: CAR_STATUS.MAINTENANCE, label: i18n.t('status.carShort.3'), count: counts[CAR_STATUS.MAINTENANCE] || 0 },
    { key: CAR_STATUS.SOLD, label: i18n.t('status.carShort.4'), count: counts[CAR_STATUS.SOLD] || 0 },
  ];
}

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
    loading: true,
    selectMode: '',
    navTitle: i18n.t('garage.navTitle'),
    navSubtitle: i18n.t('garage.navSub'),
    bannerTitle: '',
    bannerDesc: '',
    activeStatus: 'all', // 'all' | 0 | 1 | 2 | 3 | 4
    keyword: '',
    allCars: [],
    filteredCars: [],
    tabs: buildTabs(),
  },

  syncI18n() {
    i18n.applyI18n(this);
    const meta = getSelectModeMeta(this.data.selectMode);
    if (meta) {
      this.setData({
        navTitle: meta.title,
        navSubtitle: meta.subtitle,
        bannerTitle: meta.bannerTitle,
        bannerDesc: meta.bannerDesc,
      });
    } else {
      this.setData({
        navTitle: i18n.t('garage.navTitle'),
        navSubtitle: i18n.t('garage.navSub'),
        bannerTitle: '',
        bannerDesc: '',
      });
    }
    this.applyFilters();
  },

  onLoad(options) {
    this._unsubI18n = i18n.subscribe(() => {
      this.syncI18n();
    });

    const mode = options && options.selectMode ? String(options.selectMode).trim() : '';
    if (mode && VALID_SELECT_MODES.includes(mode)) {
      this.setData({ selectMode: mode });
      this.syncI18n();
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
    this.syncI18n();
  },

  onUnload() {
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  async onShow() {
    this.syncI18n();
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
      wx.showToast({ title: i18n.t('common.loadFailed'), icon: 'none' });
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

    const tabs = buildTabs(counts);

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

    const title = toMaintenance ? i18n.t('garage.maintOnTitle') : i18n.t('garage.maintOffTitle');
    const content = toMaintenance
      ? i18n.t('garage.maintOnContent', { name: car.name, plate: car.plateNo })
      : i18n.t('garage.maintOffContent', { name: car.name, plate: car.plateNo });

    wx.showModal({
      title,
      content,
      confirmText: toMaintenance ? i18n.t('garage.maintOnConfirm') : i18n.t('garage.maintOffConfirm'),
      cancelText: i18n.t('common.cancel'),
      confirmColor: '#0066cc',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: i18n.t('garage.updatingStatus') });
        try {
          await carService.setMaintenanceStatus(car, toMaintenance);
          wx.hideLoading();
          wx.showToast({
            title: toMaintenance ? i18n.t('garage.maintOnDone') : i18n.t('garage.maintOffDone'),
            icon: 'success',
          });
          await this.loadCars();
        } catch (err) {
          wx.hideLoading();
          console.error('更新维修状态失败:', err);
          wx.showToast({ title: err.message || i18n.t('common.opFailed'), icon: 'none' });
        }
      },
    });
  },

  onDeleteCar(e) {
    const carId = e.currentTarget.dataset.id;
    const car = this.data.allCars.find((c) => c._id === carId);
    if (!car) return;

    if (car.status !== CAR_STATUS.IDLE && car.status !== CAR_STATUS.MAINTENANCE) {
      wx.showToast({ title: i18n.t('garage.deleteOnlyIdleErr'), icon: 'none' });
      return;
    }

    wx.showModal({
      title: i18n.t('garage.deleteTitle'),
      content: i18n.t('garage.deleteContent', { name: car.name, plate: car.plateNo }),
      confirmText: i18n.t('garage.deleteConfirm'),
      cancelText: i18n.t('common.cancel'),
      confirmColor: '#ff3b30',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: i18n.t('garage.deleting') });
        try {
          await carService.softDeleteCar(car);
          wx.hideLoading();
          wx.showToast({ title: i18n.t('garage.deletedDone'), icon: 'success' });
          await this.loadCars();
        } catch (err) {
          wx.hideLoading();
          console.error('删除车辆失败:', err);
          wx.showToast({ title: err.message || i18n.t('garage.deleteFailed'), icon: 'none' });
        }
      },
    });
  },
});
