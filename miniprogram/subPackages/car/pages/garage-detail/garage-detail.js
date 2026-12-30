const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const saleService = require('../../../../services/sale');
const { CAR_STATUS } = require('../../../../config/constants');
const { formatDateTime } = require('../../../../utils/date');
const i18n = require('../../../../i18n/index');

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
    loading: true,
    carId: '',
    car: null,
    createTimeStr: '',
    acquisitionTimeStr: '',
    vehicleGallery: [], // [{ label, url }]
    viewAllPhotosText: '',
    originDocs: {
      idCards: [],      // [{ label, url }]
      agreements: [],   // [url]
      commitments: [],  // [url]
    },
    originAgreementTitle: '',
    originCommitmentTitle: '',
    rentals: [],
    rentalTotalText: '',
    sale: null,
    saleIdCards: [],    // [{ label, url }]
    saleAgreementsTitle: '',
  },

  _rawRentals: [],

  onLoad(options) {
    i18n.applyI18n(this);
    this._unsubI18n = i18n.subscribe(() => {
      i18n.applyI18n(this);
      this.rebuildLocalizedView();
    });
    const carId = options && options.id ? String(options.id) : '';
    this.setData({ carId });
  },

  onUnload() {
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  async onShow() {
    i18n.applyI18n(this);
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    if (!this.data.carId) {
      this.setData({ loading: false });
      return;
    }
    await this.loadDetail();
  },

  buildLocalizedData(car, rawRentals, sale) {
    // 构建车辆实拍图库
    const vehicleGallery = [];
    if (car.photoFrontUrl) vehicleGallery.push({ label: i18n.t('carDetail.photoLabels.front'), url: car.photoFrontUrl });
    if (car.photoSideUrl) vehicleGallery.push({ label: i18n.t('carDetail.photoLabels.side'), url: car.photoSideUrl });
    if (car.photoBackUrl) vehicleGallery.push({ label: i18n.t('carDetail.photoLabels.back'), url: car.photoBackUrl });
    if (car.frameNoPhotoUrl) vehicleGallery.push({ label: i18n.t('carDetail.photoLabels.frame'), url: car.frameNoPhotoUrl });
    if (car.plateNoPhotoUrl) vehicleGallery.push({ label: i18n.t('carDetail.photoLabels.plate'), url: car.plateNoPhotoUrl });
    (car.extraPhotoUrls || []).forEach((url, idx) => {
      if (url) vehicleGallery.push({ label: i18n.t('carDetail.photoLabels.extra', { idx: idx + 1 }), url });
    });

    // 构建原车主与协议照片
    const originIdCards = [];
    if (car.originOwnerIdFrontUrl) originIdCards.push({ label: i18n.t('carDetail.photoLabels.idFront'), url: car.originOwnerIdFrontUrl });
    if (car.originOwnerIdBackUrl) originIdCards.push({ label: i18n.t('carDetail.photoLabels.idBack'), url: car.originOwnerIdBackUrl });

    const originDocs = {
      idCards: originIdCards,
      agreements: (car.acquisitionAgreementUrls || []).filter(Boolean),
      commitments: (car.legalCommitmentUrls || []).filter(Boolean),
    };

    // 为每条出租记录汇总可点击照片列表
    const rentals = (rawRentals || []).map((r) => {
      const photos = [];
      if (r.personCarPhotoUrl) photos.push({ label: i18n.t('carDetail.photoLabels.personCar'), url: r.personCarPhotoUrl });
      if (r.idCardFrontUrl) photos.push({ label: i18n.t('carDetail.photoLabels.idFront'), url: r.idCardFrontUrl });
      if (r.idCardBackUrl) photos.push({ label: i18n.t('carDetail.photoLabels.idBack'), url: r.idCardBackUrl });
      (r.vehiclePhotoUrls || []).forEach((url, idx) => {
        if (url) photos.push({ label: i18n.t('carDetail.photoLabels.carCond', { idx: idx + 1 }), url });
      });
      (r.settlePhotoUrls || []).forEach((url, idx) => {
        if (url) photos.push({ label: i18n.t('carDetail.photoLabels.returnCond', { idx: idx + 1 }), url });
      });
      return {
        ...r,
        typeLabel: r.type === 1 ? i18n.t('carDetail.renewLabel') : i18n.t('carDetail.firstRental'),
        photos,
        photosTitle: i18n.t('carDetail.rentalPhotos', { count: photos.length }),
      };
    });

    // 售出记录身份证照
    const saleIdCards = [];
    if (sale) {
      if (sale.buyerIdCardFrontUrl) saleIdCards.push({ label: i18n.t('carDetail.photoLabels.buyerIdFront'), url: sale.buyerIdCardFrontUrl });
      if (sale.buyerIdCardBackUrl) saleIdCards.push({ label: i18n.t('carDetail.photoLabels.buyerIdBack'), url: sale.buyerIdCardBackUrl });
    }

    const saleAgreementsCount = sale && Array.isArray(sale.saleAgreementUrls) ? sale.saleAgreementUrls.length : 0;

    return {
      vehicleGallery,
      viewAllPhotosText: i18n.t('carDetail.viewAllPhotos', { count: vehicleGallery.length }),
      originDocs,
      originAgreementTitle: i18n.t('carDetail.originAgreement', { count: originDocs.agreements.length }),
      originCommitmentTitle: i18n.t('carDetail.originCommitment', { count: originDocs.commitments.length }),
      rentals,
      rentalTotalText: i18n.t('carDetail.totalCount', { count: rentals.length }),
      saleIdCards,
      saleAgreementsTitle: i18n.t('carDetail.saleAgreements', { count: saleAgreementsCount }),
    };
  },

  rebuildLocalizedView() {
    const { car, sale } = this.data;
    if (!car) return;
    this.setData(this.buildLocalizedData(car, this._rawRentals, sale));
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
        this._rawRentals = [];
        this.setData({ loading: false, car: null });
        return;
      }

      this._rawRentals = rawRentals || [];
      const localized = this.buildLocalizedData(car, this._rawRentals, sale);

      this.setData({
        loading: false,
        car,
        sale,
        createTimeStr: formatDateTime(car.createTime),
        acquisitionTimeStr: formatDateTime(car.acquisitionTime || car.createTime),
        ...localized,
      });
    } catch (err) {
      console.error('加载车辆详情失败:', err);
      this.setData({ loading: false });
      wx.showToast({ title: i18n.t('common.loadFailed'), icon: 'none' });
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
    const { value, label, field } = e.currentTarget.dataset;
    const text = String(value || '').trim();
    if (!text) return;
    const resolvedLabel = field === 'plateNo'
      ? i18n.t('carAdd.plateNo')
      : (field === 'frameNo' ? i18n.t('carAdd.frameNo') : (label || ''));
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: i18n.t('common.copied', { label: resolvedLabel }), icon: 'none' });
      },
    });
  },

  goToEdit() {
    const { car } = this.data;
    if (!car) return;
    if (car.status === CAR_STATUS.SOLD) {
      wx.showToast({ title: i18n.t('carDetail.soldNoEdit'), icon: 'none' });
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
          await this.loadDetail();
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: err.message || i18n.t('common.opFailed'), icon: 'none' });
        }
      },
    });
  },

  onDeleteCar() {
    const { car } = this.data;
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
          setTimeout(() => {
            this.goBackGarage();
          }, 500);
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: err.message || i18n.t('garage.deleteFailed'), icon: 'none' });
        }
      },
    });
  },
});
