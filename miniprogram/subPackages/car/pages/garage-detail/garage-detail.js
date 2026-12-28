const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const saleService = require('../../../../services/sale');
const { CAR_STATUS } = require('../../../../config/constants');
const { formatDateTime } = require('../../../../utils/date');

Page({
  data: {
    loading: true,
    carId: '',
    car: null,
    createTimeStr: '',
    acquisitionTimeStr: '',
    vehicleGallery: [], // [{ label, url }]
    originDocs: {
      idCards: [],      // [{ label, url }]
      agreements: [],   // [url]
      commitments: [],  // [url]
    },
    rentals: [],
    sale: null,
    saleIdCards: [],    // [{ label, url }]
  },

  onLoad(options) {
    const carId = options && options.id ? String(options.id) : '';
    this.setData({ carId });
  },

  async onShow() {
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    if (!this.data.carId) {
      this.setData({ loading: false });
      return;
    }
    await this.loadDetail();
  },

  async loadDetail() {
    this.setData({ loading: true });
    try {
      const carId = this.data.carId;
      const [car, rawRentals, sale] = await Promise.all([
        carService.getCarById(carId),
        rentalService.listCarRentals(carId, false),
        saleService.getCarSale(carId),
      ]);

      if (!car) {
        this.setData({ loading: false, car: null });
        return;
      }

      // 构建车辆实拍图库
      const vehicleGallery = [];
      if (car.photoFrontUrl) vehicleGallery.push({ label: '车辆前照', url: car.photoFrontUrl });
      if (car.photoSideUrl) vehicleGallery.push({ label: '车辆侧照', url: car.photoSideUrl });
      if (car.photoBackUrl) vehicleGallery.push({ label: '车辆后照', url: car.photoBackUrl });
      if (car.frameNoPhotoUrl) vehicleGallery.push({ label: '车架号照', url: car.frameNoPhotoUrl });
      if (car.plateNoPhotoUrl) vehicleGallery.push({ label: '牌照号照', url: car.plateNoPhotoUrl });
      (car.extraPhotoUrls || []).forEach((url, idx) => {
        if (url) vehicleGallery.push({ label: `补充照 ${idx + 1}`, url });
      });

      // 构建原车主与协议照片
      const originIdCards = [];
      if (car.originOwnerIdFrontUrl) originIdCards.push({ label: '身份证正面', url: car.originOwnerIdFrontUrl });
      if (car.originOwnerIdBackUrl) originIdCards.push({ label: '身份证反面', url: car.originOwnerIdBackUrl });

      const originDocs = {
        idCards: originIdCards,
        agreements: (car.acquisitionAgreementUrls || []).filter(Boolean),
        commitments: (car.legalCommitmentUrls || []).filter(Boolean),
      };

      // 为每条出租记录汇总可点击照片列表
      const rentals = (rawRentals || []).map((r) => {
        const photos = [];
        if (r.personCarPhotoUrl) photos.push({ label: '人车合影', url: r.personCarPhotoUrl });
        if (r.idCardFrontUrl) photos.push({ label: '身份证正面', url: r.idCardFrontUrl });
        if (r.idCardBackUrl) photos.push({ label: '身份证反面', url: r.idCardBackUrl });
        (r.vehiclePhotoUrls || []).forEach((url, idx) => {
          if (url) photos.push({ label: `车况照 ${idx + 1}`, url });
        });
        (r.settlePhotoUrls || []).forEach((url, idx) => {
          if (url) photos.push({ label: `还车照 ${idx + 1}`, url });
        });
        return {
          ...r,
          typeLabel: r.type === 1 ? '续租' : '首次租赁',
          photos,
        };
      });

      // 售出记录身份证照
      const saleIdCards = [];
      if (sale) {
        if (sale.buyerIdCardFrontUrl) saleIdCards.push({ label: '新车主身份证正面', url: sale.buyerIdCardFrontUrl });
        if (sale.buyerIdCardBackUrl) saleIdCards.push({ label: '新车主身份证反面', url: sale.buyerIdCardBackUrl });
      }

      this.setData({
        loading: false,
        car,
        createTimeStr: formatDateTime(car.createTime),
        acquisitionTimeStr: formatDateTime(car.acquisitionTime || car.createTime),
        vehicleGallery,
        originDocs,
        rentals,
        sale,
        saleIdCards,
      });
    } catch (err) {
      console.error('加载车辆详情失败:', err);
      this.setData({ loading: false });
      wx.showToast({ title: '加载详情失败', icon: 'none' });
    }
  },

  previewImageGroup(e) {
    const { group, current, index } = e.currentTarget.dataset;
    let urls = [];

    if (group === 'vehicle') {
      urls = this.data.vehicleGallery.map((x) => x.url);
    } else if (group === 'originId') {
      urls = this.data.originDocs.idCards.map((x) => x.url);
    } else if (group === 'originAgreement') {
      urls = this.data.originDocs.agreements;
    } else if (group === 'originCommitment') {
      urls = this.data.originDocs.commitments;
    } else if (group === 'rental') {
      const r = this.data.rentals[Number(index)];
      urls = r ? r.photos.map((x) => x.url) : [];
    } else if (group === 'saleId') {
      urls = this.data.saleIdCards.map((x) => x.url);
    } else if (group === 'saleAgreement') {
      urls = this.data.sale ? (this.data.sale.saleAgreementUrls || []).filter(Boolean) : [];
    } else if (current) {
      urls = [current];
    }

    if (!urls.length) return;
    wx.previewImage({
      current: current || urls[0],
      urls,
    });
  },

  onCallPhone(e) {
    const phone = e.currentTarget.dataset.phone;
    if (!phone) return;
    wx.makePhoneCall({ phoneNumber: String(phone) });
  },

  onCopyText(e) {
    const { value, label } = e.currentTarget.dataset;
    const text = String(value || '').trim();
    if (!text) return;
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: `已复制${label || '内容'}`, icon: 'none' });
      },
    });
  },

  goToEdit() {
    const { car } = this.data;
    if (!car) return;
    if (car.status === CAR_STATUS.SOLD) {
      wx.showToast({ title: '已售出车辆不可编辑', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: `/subPackages/car/pages/garage-edit/garage-edit?id=${car._id}` });
  },

  goToBusiness(e) {
    const type = e.currentTarget.dataset.type;
    const { car } = this.data;
    if (!car || !type) return;
    wx.navigateTo({ url: `/subPackages/business/pages/${type}/${type}?id=${car._id}` });
  },

  goBackGarage() {
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack();
    } else {
      wx.redirectTo({ url: '/subPackages/car/pages/garage/garage' });
    }
  },

  onToggleMaintenance() {
    const { car } = this.data;
    if (!car) return;
    const toMaintenance = car.status === CAR_STATUS.IDLE;
    const title = toMaintenance ? '标记为维修中' : '恢复空闲在库';
    const content = toMaintenance
      ? `确定将 ${car.name}（${car.plateNo}）标记为维修中？`
      : `确认 ${car.name}（${car.plateNo}）已完成维修并恢复空闲？`;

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
          await this.loadDetail();
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: err.message || '操作失败', icon: 'none' });
        }
      },
    });
  },

  onDeleteCar() {
    const { car } = this.data;
    if (!car) return;
    if (car.status !== CAR_STATUS.IDLE && car.status !== CAR_STATUS.MAINTENANCE) {
      wx.showToast({ title: '仅空闲或维修中车辆允许删除', icon: 'none' });
      return;
    }

    wx.showModal({
      title: '确认删除车辆',
      content: `确定删除 ${car.name}（${car.plateNo}）吗？删除后将无法在车库列表中查看。`,
      confirmText: '确认删除',
      confirmColor: '#ff3b30',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '正在删除...' });
        try {
          await carService.softDeleteCar(car);
          wx.hideLoading();
          wx.showToast({ title: '已删除车辆', icon: 'success' });
          setTimeout(() => {
            this.goBackGarage();
          }, 500);
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: err.message || '删除失败', icon: 'none' });
        }
      },
    });
  },
});
