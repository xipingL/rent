const app = getApp();
const carService = require('../../../../services/car');
const rentalService = require('../../../../services/rental');
const saleService = require('../../../../services/sale');
const { CAR_STATUS, RENTAL_STATUS } = require('../../../../config/constants');
const { formatDate, formatDateTime, toDate } = require('../../../../utils/date');

const VALID_TABS = ['car', 'origin', 'buyer', 'rental', 'sale'];
const PAGE_SIZE = 15;

const TAB_PLACEHOLDERS = {
  car: '搜索车名 / 品牌 / 牌照号 / 车架号',
  origin: '搜索原车主姓名 / 电话 / 牌照号 / 车架号',
  buyer: '搜索新车主姓名 / 电话 / 区域住址 / 牌照号',
  rental: '搜索租客姓名 / 电话 / 车名 / 牌照号 / 车架号',
  sale: '搜索牌照号 / 车架号 / 新车主姓名 / 电话',
};

const TAB_DATE_LABELS = {
  car: '入库日期',
  origin: '收车日期',
  buyer: '售出日期',
  rental: '起租日期',
  sale: '售出日期',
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
    loading: true,
    refreshing: false,
    activeTab: 'car',
    tabs: [
      { key: 'car', label: '查车辆', count: 0 },
      { key: 'origin', label: '查原车主', count: 0 },
      { key: 'buyer', label: '查新车主', count: 0 },
      { key: 'rental', label: '查出租', count: 0 },
      { key: 'sale', label: '查出售', count: 0 },
    ],
    carStatusOptions: [
      { value: -1, label: '全部状态' },
      { value: CAR_STATUS.IDLE, label: '空闲' },
      { value: CAR_STATUS.RENTING, label: '出租中' },
      { value: CAR_STATUS.PENDING_SETTLE, label: '待结算' },
      { value: CAR_STATUS.MAINTENANCE, label: '维修中' },
      { value: CAR_STATUS.SOLD, label: '已售出' },
    ],
    carSourceOptions: [
      { value: 'all', label: '全部来源' },
      { value: 'acquisition', label: '二手收车' },
      { value: 'self_owned', label: '自有车' },
    ],
    rentalStatusOptions: [
      { value: -1, label: '全部状态' },
      { value: RENTAL_STATUS.RENTING, label: '出租中' },
      { value: RENTAL_STATUS.PENDING_SETTLE, label: '待结算' },
      { value: RENTAL_STATUS.SETTLED, label: '已结算' },
    ],
    keyword: '',
    startDate: '',
    endDate: '',
    carStatus: -1,
    carSource: 'all',
    rentalStatus: -1,
    searchPlaceholder: TAB_PLACEHOLDERS.car,
    dateLabel: TAB_DATE_LABELS.car,
    hasActiveFilters: false,
    totalCount: 0,
    displayList: [],
    hasMore: false,
  },

  _loaded: false,
  _cars: [],
  _originCars: [],
  _rentals: [],
  _sales: [],
  _filteredList: [],
  _page: 1,

  onLoad(options) {
    if (options && VALID_TABS.includes(options.tab)) {
      this.setData({
        activeTab: options.tab,
        searchPlaceholder: TAB_PLACEHOLDERS[options.tab],
        dateLabel: TAB_DATE_LABELS[options.tab],
      });
    }
  },

  async onShow() {
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    if (!this._loaded) {
      await this.loadAllData(false);
    }
  },

  async onPullDownRefresh() {
    await this.loadAllData(true);
    wx.stopPullDownRefresh();
  },

  onReachBottom() {
    this.loadMore();
  },

  async loadAllData(isRefresh) {
    this.setData(isRefresh ? { refreshing: true } : { loading: true });
    try {
      const [carsRaw, rentalsRaw, salesRaw] = await Promise.all([
        carService.listCars(false),
        rentalService.listAllRentals(),
        saleService.listSales(),
      ]);

      const carsMap = {};
      const cars = carsRaw.map((c) => {
        const isAcq = c.sourceType === 'acquisition';
        const acqTime = c.acquisitionTime || c.createTime;
        const originDocPack = buildDocs([
          { label: '身份证正面', url: c.originOwnerIdFrontUrl },
          { label: '身份证反面', url: c.originOwnerIdBackUrl },
          ...(c.acquisitionAgreementUrls || []).map((url, idx) => ({
            label: c.acquisitionAgreementUrls.length > 1 ? `转让协议${idx + 1}` : '转让协议',
            url,
          })),
          ...(c.legalCommitmentUrls || []).map((url, idx) => ({
            label: c.legalCommitmentUrls.length > 1 ? `合法来源书${idx + 1}` : '合法来源书',
            url,
          })),
        ]);

        const item = {
          ...c,
          sourceLabel: isAcq ? '二手收车' : '自有车',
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
          const carName = car.name || snap.name || '未知车辆';
          const carPlateNo = car.plateNo || snap.plateNo || '-';
          const carFrameNo = car.frameNo || snap.frameNo || '-';
          const expireMs = getTimeMs(r.expireTime);
          const displayStatus =
            r.status === RENTAL_STATUS.RENTING && expireMs > 0 && expireMs < nowMs
              ? RENTAL_STATUS.PENDING_SETTLE
              : r.status;

          const docPack = buildDocs([
            { label: '人车合影', url: r.personCarPhotoUrl },
            { label: '身份证正面', url: r.idCardFrontUrl },
            { label: '身份证反面', url: r.idCardBackUrl },
            ...(r.settlePhotoUrls || []).map((url, idx) => ({
              label: r.settlePhotoUrls.length > 1 ? `还车照${idx + 1}` : '还车照',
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
            typeLabel: r.type === 1 ? '续租' : '首租',
            isRenew: r.type === 1,
            periodEndStr:
              r.status === RENTAL_STATUS.SETTLED && r.settleTimeStr
                ? r.settleTimeStr
                : r.expireDateStr || formatDate(r.expireTime),
            periodEndLabel: r.status === RENTAL_STATUS.SETTLED ? '结算' : '到期',
            durationText: r.durationDays ? `${r.durationDays}天` : '-',
            rentalDocs: docPack.docs,
            rentalDocUrls: docPack.urls,
          };
        })
        .sort((a, b) => getTimeMs(b.startTime) - getTimeMs(a.startTime));

      const sales = salesRaw
        .map((s) => {
          const snap = s.carSnapshot || {};
          const car = carsMap[s.carId] || {};
          const carName = snap.name || car.name || '未知车辆';
          const carBrand = snap.brand || car.brand || '';
          const carPlateNo = snap.plateNo || car.plateNo || '-';
          const carFrameNo = snap.frameNo || car.frameNo || '-';
          const fullAddress = [s.buyerRegionText, s.buyerAddress].filter(Boolean).join(' ') || '-';

          const buyerDocPack = buildDocs([
            { label: '买家身份证正', url: s.buyerIdCardFrontUrl },
            { label: '买家身份证反', url: s.buyerIdCardBackUrl },
            ...(s.saleAgreementUrls || []).map((url, idx) => ({
              label: s.saleAgreementUrls.length > 1 ? `转让协议${idx + 1}` : '转让协议',
              url,
            })),
          ]);

          const agreementDocPack = buildDocs(
            (s.saleAgreementUrls || []).map((url, idx) => ({
              label: s.saleAgreementUrls.length > 1 ? `门店转让协议${idx + 1}` : '门店转让协议',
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
      this._loaded = true;

      this.setData({
        loading: false,
        refreshing: false,
        tabs: [
          { key: 'car', label: '查车辆', count: cars.length },
          { key: 'origin', label: '查原车主', count: originCars.length },
          { key: 'buyer', label: '查新车主', count: sales.length },
          { key: 'rental', label: '查出租', count: rentals.length },
          { key: 'sale', label: '查出售', count: sales.length },
        ],
      });

      this.applyFilters(true);
    } catch (err) {
      console.error('加载综合查询数据失败:', err);
      this.setData({ loading: false, refreshing: false });
      wx.showToast({ title: '加载数据失败', icon: 'none' });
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
      searchPlaceholder: TAB_PLACEHOLDERS[tab] || '',
      dateLabel: TAB_DATE_LABELS[tab] || '日期',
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
    const hasActiveFilters = Boolean(
      kw ||
        startDate ||
        endDate ||
        (activeTab === 'car' && (carStatus !== -1 || carSource !== 'all')) ||
        (activeTab === 'rental' && rentalStatus !== -1)
    );

    this.setData({
      totalCount: filtered.length,
      displayList,
      hasMore: displayList.length < filtered.length,
      hasActiveFilters,
    });
  },

  loadMore() {
    if (!this.data.hasMore) return;
    this._page += 1;
    const displayList = this._filteredList.slice(0, this._page * PAGE_SIZE);
    this.setData({
      displayList,
      hasMore: displayList.length < this._filteredList.length,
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
