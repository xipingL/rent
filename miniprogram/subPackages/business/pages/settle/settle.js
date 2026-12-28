const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const { calcRemainingInfo } = require('../../../../utils/date');
const { toastError } = require('../../../../utils/validator');

Page({
  data: {
    loading: true,
    submitting: false,
    car: null,
    activeChain: [],
    displayRecords: [],
    firstRental: null,
    latestRental: null,
    remainingText: '',
    isExpired: false,
    totalDurationDays: 0,
    personCarPhotoUrl: '',
    vehiclePhotoUrls: [],
    settlePhotos: [],
    settleRemark: '',
  },

  async onLoad(options) {
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;

    const carId = options && options.id;
    if (!carId) {
      toastError('缺少车辆参数');
      this.goBackDelayed();
      return;
    }

    await this.loadData(carId);
  },

  async loadData(carId) {
    try {
      const [car, activeChain] = await Promise.all([
        carService.getCarById(carId),
        rentalService.listCarRentals(carId, true),
      ]);

      if (!car) {
        toastError('未找到这辆车的记录');
        this.goBackDelayed();
        return;
      }

      if (!activeChain || activeChain.length === 0) {
        toastError('这辆车暂无待结算的出租记录');
        this.goBackDelayed();
        return;
      }

      const firstRental = activeChain.find((r) => r.type === 0) || activeChain[0];
      const latestRental = activeChain[activeChain.length - 1];
      const remaining = calcRemainingInfo(latestRental.expireTime);

      let renewIdx = 0;
      let totalDurationDays = 0;
      const displayRecords = activeChain.map((item) => {
        const isRenew = item.type === 1;
        if (isRenew) renewIdx += 1;
        totalDurationDays += Number(item.durationDays) || 0;
        return {
          ...item,
          typeLabel: isRenew ? `第${renewIdx}次续租` : '首次出租',
          typeTone: isRenew ? 'dark' : 'info',
        };
      });

      const personCarPhotoUrl = firstRental.personCarPhotoUrl || '';
      const vehiclePhotoUrls = Array.isArray(firstRental.vehiclePhotoUrls)
        ? firstRental.vehiclePhotoUrls.filter(Boolean)
        : [];

      this.setData({
        loading: false,
        car,
        activeChain,
        displayRecords,
        firstRental,
        latestRental,
        remainingText: remaining.text,
        isExpired: remaining.expired,
        totalDurationDays,
        personCarPhotoUrl,
        vehiclePhotoUrls,
      });
    } catch (err) {
      console.error('加载结算信息失败:', err);
      this.setData({ loading: false });
      toastError('加载结算信息失败');
      this.goBackDelayed();
    }
  },

  goBackDelayed() {
    setTimeout(() => {
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack();
      } else {
        wx.switchTab({ url: '/pages/orders/orders' });
      }
    }, 1200);
  },

  onCallRenter() {
    const phone = this.data.firstRental && this.data.firstRental.renterPhone;
    if (!phone) return;
    wx.makePhoneCall({ phoneNumber: phone });
  },

  onPreviewComparePhoto(e) {
    const current = e.currentTarget.dataset.url;
    const urls = [];
    if (this.data.personCarPhotoUrl) urls.push(this.data.personCarPhotoUrl);
    (this.data.vehiclePhotoUrls || []).forEach((u) => {
      if (u && urls.indexOf(u) === -1) urls.push(u);
    });
    if (!urls.length) return;
    wx.previewImage({
      current: current || urls[0],
      urls,
    });
  },

  onPhotosChange(e) {
    this.setData({ settlePhotos: e.detail.value || [] });
  },

  onRemarkInput(e) {
    this.setData({ settleRemark: e.detail.value });
  },

  onSubmit() {
    if (this.data.submitting || !this.data.car || !this.data.activeChain.length) return;

    wx.showModal({
      title: '确认还车结算',
      content: '确认车辆已归还且车况核对无误？结算后该车将恢复为空闲状态。',
      confirmText: '确认结算',
      confirmColor: '#0066cc',
      success: (res) => {
        if (res.confirm) {
          this.doSettle();
        }
      },
    });
  },

  async doSettle() {
    this.setData({ submitting: true });
    wx.showLoading({ title: '正在办理结算...' });
    try {
      await rentalService.settleCarRentals(this.data.car, this.data.activeChain, {
        settlePhotos: this.data.settlePhotos,
        settleRemark: this.data.settleRemark,
      });
      wx.hideLoading();
      wx.showToast({
        title: '结算成功，车辆已恢复空闲',
        icon: 'none',
        duration: 1800,
      });
      setTimeout(() => {
        wx.redirectTo({ url: '/subPackages/car/pages/garage/garage' });
      }, 1000);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      toastError(err.message || '结算失败，请重试');
    }
  },
});
