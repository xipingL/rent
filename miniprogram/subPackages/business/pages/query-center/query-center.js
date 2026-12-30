const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const saleService = require('../../../../services/sale');
const { CAR_STATUS, RENTAL_STATUS } = require('../../../../config/constants');
const { formatDate, formatDateTime, toDate } = require('../../../../utils/date');
const i18n = require('../../../../i18n/index');

const VALID_TABS = ['car', 'origin', 'buyer', 'rental', 'sale'];
const PAGE_SIZE = 15;

function getTabPlaceholder(tab) {
  return i18n.t(`query.placeholders.${tab}`) || '';
}

function getTabDateLabel(tab) {
  return i18n.t(`query.dateLabels.${tab}`) || '';
}

function buildTabs(counts) {
  const c = counts || {};
  return [
    { key: 'car', label: i18n.t('query.tabs.car'), count: c.car || 0 },
    { key: 'origin', label: i18n.t('query.tabs.origin'), count: c.origin || 0 },
    { key: 'buyer', label: i18n.t('query.tabs.buyer'), count: c.buyer || 0 },
    { key: 'rental', label: i18n.t('query.tabs.rental'), count: c.rental || 0 },
    { key: 'sale', label: i18n.t('query.tabs.sale'), count: c.sale || 0 },
  ];
}

function buildCarStatusOptions() {
  return [
    { value: -1, label: i18n.t('query.allStatus') },
    { value: CAR_STATUS.IDLE, label: i18n.t('status.carShort.0') },
    { value: CAR_STATUS.RENTING, label: i18n.t('status.carShort.1') },
    { value: CAR_STATUS.PENDING_SETTLE, label: i18n.t('status.carShort.2') },
    { value: CAR_STATUS.MAINTENANCE, label: i18n.t('status.carShort.3') },
    { value: CAR_STATUS.SOLD, label: i18n.t('status.carShort.4') },
  ];
}

function buildCarSourceOptions() {
  return [
    { value: 'all', label: i18n.t('status.source.all') },
    { value: 'acquisition', label: i18n.t('status.source.acquisition') },
    { value: 'self_owned', label: i18n.t('status.source.self_owned') },
  ];
}

function buildRentalStatusOptions() {
  return [
    { value: -1, label: i18n.t('query.allStatus') },
    { value: RENTAL_STATUS.RENTING, label: i18n.t('status.rental.0') },
    { value: RENTAL_STATUS.PENDING_SETTLE, label: i18n.t('status.rental.1') },
    { value: RENTAL_STATUS.SETTLED, label: i18n.t('status.rental.2') },
  ];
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

function matchDateRange(val, startMs, endMs) {
  if (!startMs && !endMs) return true;
  const ts = getTimeMs(val);
  if (!ts) return false;
  if (startMs && ts < startMs) return false;
  if (endMs && ts > endMs) return false;
  return true;
}

function buildDocs(entries) {
  const docs = entries.filter((item) => item && item.url);
  return {
    docs,
    urls: docs.map((item) => item.url),
  };
}

Page({
  data: {
    lang: i18n.getLang(),
    i18n: i18n.getDict(),
    loading: true,
    refreshing: false,
    activeTab: 'car',
    tabs: buildTabs(),
    carStatusOptions: buildCarStatusOptions(),
    carSourceOptions: buildCarSourceOptions(),
    rentalStatusOptions: buildRentalStatusOptions(),
    keyword: '',
    startDate: '',
    endDate: '',
    carStatus: -1,
    carSource: 'all',
    rentalStatus: -1,
    searchPlaceholder: getTabPlaceholder('car'),
    dateLabel: getTabDateLabel('car'),
    hasActiveFilters: false,
    totalCount: 0,
    displayList: [],
    hasMore: false,
    loadMoreText: '',
    allShownText: '',
  },

  _loaded: false,
  _carsRaw: [],
  _rentalsRaw: [],
  _salesRaw: [],
  _cars: [],
  _originCars: [],
  _rentals: [],
  _sales: [],
  _filteredList: [],
  _page: 1,

  onLoad(options) {
    i18n.applyI18n(this);
    this._unsubI18n = i18n.subscribe(() => {
      this.refreshI18n();
    });

    const tab = options && VALID_TABS.includes(options.tab) ? options.tab : 'car';
    this.setData({
      activeTab: tab,
      searchPlaceholder: getTabPlaceholder(tab),
      dateLabel: getTabDateLabel(tab),
    });
  },

  async onShow() {
    this.refreshI18n();
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    await this.loadAllData(this._loaded);
  },

  onUnload() {
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  refreshI18n() {
    i18n.applyI18n(this);
    const activeTab = this.data.activeTab || 'car';
    this.setData({
      carStatusOptions: buildCarStatusOptions(),
      carSourceOptions: buildCarSourceOptions(),
      rentalStatusOptions: buildRentalStatusOptions(),
      searchPlaceholder: getTabPlaceholder(activeTab),
      dateLabel: getTabDateLabel(activeTab),
    });
    if (this._loaded) {
      this.rebuildFormattedData();
      this.applyFilters(false);
    } else {
      this.setData({ tabs: buildTabs() });
    }
  },

  async onPullDownRefresh() {
    await this.loadAllData(true);
    wx.stopPullDownRefresh();
  },

  onReachBottom() {
    this.loadMore();
  },

  rebuildFormattedData() {
    const carsRaw = this._carsRaw || [];
    const rentalsRaw = this._rentalsRaw || [];
    const salesRaw = this._salesRaw || [];
    const isZh = i18n.getLang() === 'zh';
    const daysUnit = i18n.t('common.daysUnit');
    const docIdFront = i18n.t('query.docLabels.idFront');
    const docIdBack = i18n.t('query.docLabels.idBack');
    const docAgree = i18n.t('query.docLabels.agree');
    const docCommit = i18n.t('query.docLabels.commit');
    const docPersonCar = i18n.t('query.docLabels.personCar');
    const docReturnPhoto = i18n.t('query.docLabels.returnPhoto');
    const docBuyerIdFront = i18n.t('query.docLabels.buyerIdFront');
    const docBuyerIdBack = i18n.t('query.docLabels.buyerIdBack');
    const docStoreAgree = i18n.t('query.docLabels.storeAgree');
    const unknownCar = i18n.t('common.unknownCar');
    const srcAcq = i18n.t('status.source.acquisition');
    const srcSelf = i18n.t('status.source.self_owned');
    const firstShort = i18n.t('query.firstShort');
    const renewShort = i18n.t('query.renewShort');
    const settleWord = i18n.t('query.settleWord');
    const expireWord = i18n.t('query.expireWord');

    const carsMap = {};
    const cars = carsRaw.map((c) => {
      const isAcq = c.sourceType === 'acquisition';
      const acqTime = c.acquisitionTime || c.createTime;
      const originDocPack = buildDocs([
        { label: docIdFront, url: c.originOwnerIdFrontUrl },
        { label: docIdBack, url: c.originOwnerIdBackUrl },
        ...(c.acquisitionAgreementUrls || []).map((url, idx) => ({
          label: c.acquisitionAgreementUrls.length > 1 ? `${docAgree} ${idx + 1}` : docAgree,
          url,
        })),
        ...(c.legalCommitmentUrls || []).map((url, idx) => ({
          label: c.legalCommitmentUrls.length > 1 ? `${docCommit} ${idx + 1}` : docCommit,
          url,
        })),
      ]);

      const item = {
        ...c,
        sourceLabel: isAcq ? srcAcq : srcSelf,
        createTimeStr: formatDateTime(c.createTime),
        acquisitionTimeStr: formatDateTime(acqTime),
        acquisitionDateVal: acqTime,
        originDocs: originDocPack.docs,
        originDocUrls: originDocPack.urls,
      };
      carsMap[c._id] = item;
      return item;
    });

    const originCars = cars
      .filter((c) => c.sourceType === 'acquisition')
      .sort((a, b) => getTimeMs(b.acquisitionDateVal) - getTimeMs(a.acquisitionDateVal));

    const nowMs = Date.now();
    const rentals = rentalsRaw
      .map((r) => {
        const snap = r.carSnapshot || {};
        const car = carsMap[r.carId] || {};
        const carName = car.name || snap.name || unknownCar;
        const carPlateNo = car.plateNo || snap.plateNo || '-';
        const carFrameNo = car.frameNo || snap.frameNo || '-';
        const expireMs = getTimeMs(r.expireTime);
        const displayStatus =
          r.status === RENTAL_STATUS.RENTING && expireMs > 0 && expireMs < nowMs
            ? RENTAL_STATUS.PENDING_SETTLE
            : r.status;

        const docPack = buildDocs([
          { label: docPersonCar, url: r.personCarPhotoUrl },
          { label: docIdFront, url: r.idCardFrontUrl },
          { label: docIdBack, url: r.idCardBackUrl },
          ...(r.settlePhotoUrls || []).map((url, idx) => ({
            label: r.settlePhotoUrls.length > 1 ? `${docReturnPhoto} ${idx + 1}` : docReturnPhoto,
            url,
          })),
        ]);

        return {
          ...r,
          carName,
          carPlateNo,
          carFrameNo,
          carCoverUrl: car.coverUrl || '',
          displayStatus,
          typeLabel: r.type === 1 ? renewShort : firstShort,
          isRenew: r.type === 1,
          periodEndStr:
            r.status === RENTAL_STATUS.SETTLED && r.settleTimeStr
              ? r.settleTimeStr
              : r.expireDateStr || formatDate(r.expireTime),
          periodEndLabel: r.status === RENTAL_STATUS.SETTLED ? settleWord : expireWord,
          durationText: r.durationDays
            ? (isZh ? `${r.durationDays}${daysUnit}` : `${r.durationDays} ${daysUnit}`)
            : '-',
          rentalDocs: docPack.docs,
          rentalDocUrls: docPack.urls,
        };
      })
      .sort((a, b) => getTimeMs(b.startTime) - getTimeMs(a.startTime));

    const sales = salesRaw
      .map((s) => {
        const snap = s.carSnapshot || {};
        const car = carsMap[s.carId] || {};
        const carName = snap.name || car.name || unknownCar;
        const carBrand = snap.brand || car.brand || '';
        const carPlateNo = snap.plateNo || car.plateNo || '-';
        const carFrameNo = snap.frameNo || car.frameNo || '-';
        const fullAddress = [s.buyerRegionText, s.buyerAddress].filter(Boolean).join(' ') || '-';

        const buyerDocPack = buildDocs([
          { label: docBuyerIdFront, url: s.buyerIdCardFrontUrl },
          { label: docBuyerIdBack, url: s.buyerIdCardBackUrl },
          ...(s.saleAgreementUrls || []).map((url, idx) => ({
            label: s.saleAgreementUrls.length > 1 ? `${docAgree} ${idx + 1}` : docAgree,
            url,
          })),
        ]);

        const agreementDocPack = buildDocs(
          (s.saleAgreementUrls || []).map((url, idx) => ({
            label: s.saleAgreementUrls.length > 1 ? `${docStoreAgree} ${idx + 1}` : docStoreAgree,
            url,
          }))
        );

        return {
          ...s,
          carName,
          carBrand,
          carPlateNo,
          carFrameNo,
          carCoverUrl: s.carCoverUrl || car.coverUrl || '',
          fullAddress,
          saleDateVal: s.saleTime || s.createTime,
          buyerDocs: buyerDocPack.docs,
          buyerDocUrls: buyerDocPack.urls,
          agreementDocs: agreementDocPack.docs,
          agreementDocUrls: agreementDocPack.urls,
        };
      })
      .sort((a, b) => getTimeMs(b.saleDateVal) - getTimeMs(a.saleDateVal));

    this._cars = cars;
    this._originCars = originCars;
    this._rentals = rentals;
    this._sales = sales;

    this.setData({
      tabs: buildTabs({
        car: cars.length,
        origin: originCars.length,
        buyer: sales.length,
        rental: rentals.length,
        sale: sales.length,
      }),
    });
  },

  async loadAllData(isRefresh) {
    this.setData(isRefresh ? { refreshing: true } : { loading: true });
    try {
      const [carsRaw, rentalsRaw, salesRaw] = await Promise.all([
        carService.listCars(false),
        rentalService.listAllRentals(),
        saleService.listSales(),
      ]);

      this._carsRaw = carsRaw;
      this._rentalsRaw = rentalsRaw;
      this._salesRaw = salesRaw;
      this._loaded = true;

      this.rebuildFormattedData();
      this.setData({
        loading: false,
        refreshing: false,
      });

      this.applyFilters(true);
    } catch (err) {
      console.error('加载综合查询数据失败:', err);
      this.setData({ loading: false, refreshing: false });
      wx.showToast({ title: i18n.t('common.loadFailed'), icon: 'none' });
    }
  },

  onRefresh() {
    if (this.data.refreshing) return;
    this.loadAllData(true);
  },

  onSwitchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeTab) return;
    this.setData({
      activeTab: tab,
      searchPlaceholder: getTabPlaceholder(tab),
      dateLabel: getTabDateLabel(tab),
    });
    this.applyFilters(true);
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
    this.applyFilters(true);
  },

  onSearchConfirm() {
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

  onSelectCarStatus(e) {
    const val = Number(e.currentTarget.dataset.val);
    this.setData({ carStatus: val });
    this.applyFilters(true);
  },

  onSelectCarSource(e) {
    const val = e.currentTarget.dataset.val;
    this.setData({ carSource: val });
    this.applyFilters(true);
  },

  onSelectRentalStatus(e) {
    const val = Number(e.currentTarget.dataset.val);
    this.setData({ rentalStatus: val });
    this.applyFilters(true);
  },

  onResetFilters() {
    this.setData({
      keyword: '',
      startDate: '',
      endDate: '',
      carStatus: -1,
      carSource: 'all',
      rentalStatus: -1,
    });
    this.applyFilters(true);
  },

  applyFilters(resetPage) {
    const {
      activeTab,
      keyword,
      startDate,
      endDate,
      carStatus,
      carSource,
      rentalStatus,
    } = this.data;

    const kw = String(keyword || '').trim().toLowerCase();
    const startMs = parseDateBound(startDate, false);
    const endMs = parseDateBound(endDate, true);

    const includesKw = (...fields) => {
      if (!kw) return true;
      return fields.some((f) => String(f || '').toLowerCase().includes(kw));
    };

    let filtered = [];
    if (activeTab === 'car') {
      filtered = this._cars.filter((c) => {
        if (carStatus !== -1 && c.status !== carStatus) return false;
        if (carSource !== 'all' && c.sourceType !== carSource) return false;
        if (!matchDateRange(c.createTime, startMs, endMs)) return false;
        return includesKw(c.name, c.brand, c.plateNo, c.frameNo, c.color, c.battery);
      });
    } else if (activeTab === 'origin') {
      filtered = this._originCars.filter((c) => {
        if (!matchDateRange(c.acquisitionDateVal, startMs, endMs)) return false;
        return includesKw(c.originOwnerName, c.originOwnerPhone, c.plateNo, c.frameNo, c.name);
      });
    } else if (activeTab === 'buyer') {
      filtered = this._sales.filter((s) => {
        if (!matchDateRange(s.saleDateVal, startMs, endMs)) return false;
        return includesKw(
          s.buyerName,
          s.buyerPhone,
          s.buyerRegionText,
          s.buyerAddress,
          s.carPlateNo,
          s.carFrameNo,
          s.carName
        );
      });
    } else if (activeTab === 'rental') {
      filtered = this._rentals.filter((r) => {
        if (rentalStatus !== -1 && r.displayStatus !== rentalStatus) return false;
        if (!matchDateRange(r.startTime, startMs, endMs)) return false;
        return includesKw(r.renterName, r.renterPhone, r.carPlateNo, r.carFrameNo, r.carName);
      });
    } else if (activeTab === 'sale') {
      filtered = this._sales.filter((s) => {
        if (!matchDateRange(s.saleDateVal, startMs, endMs)) return false;
        return includesKw(s.carPlateNo, s.carFrameNo, s.buyerName, s.buyerPhone, s.carName);
      });
    }

    if (resetPage) this._page = 1;
    this._filteredList = filtered;

    const endIndex = this._page * PAGE_SIZE;
    const displayList = filtered.slice(0, endIndex);
    const totalCount = filtered.length;
    const hasActiveFilters = Boolean(
      kw ||
        startDate ||
        endDate ||
        (activeTab === 'car' && (carStatus !== -1 || carSource !== 'all')) ||
        (activeTab === 'rental' && rentalStatus !== -1)
    );

    this.setData({
      totalCount,
      displayList,
      hasMore: displayList.length < totalCount,
      hasActiveFilters,
      loadMoreText: i18n.t('common.loadMore', { shown: displayList.length, total: totalCount }),
      allShownText: i18n.t('common.allShown', { total: totalCount }),
    });
  },

  loadMore() {
    if (!this.data.hasMore) return;
    this._page += 1;
    const totalCount = this._filteredList.length;
    const displayList = this._filteredList.slice(0, this._page * PAGE_SIZE);
    this.setData({
      displayList,
      hasMore: displayList.length < totalCount,
      loadMoreText: i18n.t('common.loadMore', { shown: displayList.length, total: totalCount }),
      allShownText: i18n.t('common.allShown', { total: totalCount }),
    });
  },

  goToCarDetail(e) {
    const carId = e.currentTarget.dataset.carId;
    if (!carId) return;
    wx.navigateTo({ url: `/subPackages/car/pages/garage-detail/garage-detail?id=${carId}` });
  },

  onPreviewDoc(e) {
    const current = e.currentTarget.dataset.url;
    const urls = e.currentTarget.dataset.urls || (current ? [current] : []);
    if (!current || urls.length === 0) return;
    wx.previewImage({
      current,
      urls,
    });
  },

  onCallPhone(e) {
    const phone = e.currentTarget.dataset.phone;
    if (!phone || phone === '-') return;
    wx.makePhoneCall({ phoneNumber: String(phone) });
  },
});
