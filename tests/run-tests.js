/**
 * YeaRent v2.0 端到端业务与工具自动化测试
 * 运行方式：node tests/run-tests.js
 */
const assert = require('assert');

// 模拟微信小程序全局 API（getApp / wx）
const mockApp = {
  globalData: {
    env: '',
    demoMode: true,
    openId: 'demo_merchant_openid_001',
    userInfo: null,
    role: 'merchant',
    store: null,
    storeId: 'store_demo_001',
  },
  async refreshStore() {
    return this.globalData.store;
  },
};
global.getApp = () => mockApp;
const storageMem = {};
global.wx = {
  showToast: () => {},
  showLoading: () => {},
  hideLoading: () => {},
  getStorageSync: (k) => storageMem[k],
  setStorageSync: (k, v) => { storageMem[k] = v; },
};

const i18n = require('../miniprogram/i18n/index');
const dateUtil = require('../miniprogram/utils/date');
const validator = require('../miniprogram/utils/validator');
const authService = require('../miniprogram/services/auth');
const carService = require('../miniprogram/services/car');
const rentalService = require('../miniprogram/services/rental');
const saleService = require('../miniprogram/services/sale');
const logService = require('../miniprogram/services/log');
const statsService = require('../miniprogram/services/stats');
const { CAR_STATUS, STORE_STATUS, RENTAL_STATUS } = require('../miniprogram/config/constants');

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

(async () => {
  console.log('=== YeaRent v2.0 自动化测试开始 ===');

  await test('日期计算：按自然月顺延且月末自动对齐（1月31日 + 1月 = 2月28日）', () => {
    const start = new Date(2026, 0, 31, 10, 0, 0).getTime();
    const res = dateUtil.calcExpireTime(start, { unit: 'month', value: 1 });
    assert.strictEqual(dateUtil.formatDate(res.expireTime), '2026-02-28');
    assert.strictEqual(res.durationDays, 28);
  });

  await test('日期计算：自定义 1年2月3天准确顺延', () => {
    const start = new Date(2026, 0, 1, 9, 0, 0).getTime();
    const res = dateUtil.calcExpireTime(start, { unit: 'custom', custom: { years: 1, months: 2, days: 3 } });
    assert.strictEqual(dateUtil.formatDate(res.expireTime), '2027-03-04');
  });

  await test('表单校验：手机号与身份证号格式验证', () => {
    assert.strictEqual(validator.isValidPhone('13800138000'), true);
    assert.strictEqual(validator.isValidPhone('123456'), false);
    assert.strictEqual(validator.sanitizePhone('138-0013-8000999'), '13800138000');
    assert.strictEqual(validator.isValidIdCard(''), true);
    assert.strictEqual(validator.isValidIdCard('44030119920512123X'), true);
    assert.strictEqual(validator.isValidIdCard('12345'), false);
  });

  await test('静默登录初始化：获取门店认证信息与角色', async () => {
    const session = await authService.initSession(true);
    mockApp.globalData.userInfo = session.userInfo;
    mockApp.globalData.store = session.store;
    mockApp.globalData.storeId = session.store._id;
    assert.strictEqual(session.role, 'merchant');
    assert.strictEqual(session.store.status, STORE_STATUS.APPROVED);
  });

  await test('管理员审核闭环：审核不通过写入原因 → 审核通过 → 停用/恢复', async () => {
    const stores = await authService.listAllStores();
    const pending = stores.find((s) => s.status === STORE_STATUS.PENDING);
    assert.ok(pending, '演示数据中应存在待审门店');

    await authService.reviewStore(pending._id, STORE_STATUS.REJECTED, '营业执照模糊');
    let updated = await authService.getStoreById(pending._id);
    assert.strictEqual(updated.status, STORE_STATUS.REJECTED);
    assert.strictEqual(updated.rejectReason, '营业执照模糊');

    await authService.reviewStore(pending._id, STORE_STATUS.APPROVED);
    updated = await authService.getStoreById(pending._id);
    assert.strictEqual(updated.status, STORE_STATUS.APPROVED);
    assert.strictEqual(updated.rejectReason, '');

    await authService.reviewStore(pending._id, STORE_STATUS.DISABLED);
    updated = await authService.getStoreById(pending._id);
    assert.strictEqual(updated.status, STORE_STATUS.DISABLED);

    await authService.reviewStore(pending._id, STORE_STATUS.PENDING); // 还原初始演示状态
  });

  let newCarId = '';
  await test('二手车收车登记 + 车牌/车架号同店唯一性校验与自动大写', async () => {
    assert.strictEqual(await carService.isPlateDuplicate('粤B88201'), true);
    assert.strictEqual(await carService.isPlateDuplicate('粤B99999'), false);
    assert.strictEqual(await carService.isFrameNoDuplicate(''), false);

    newCarId = await carService.addCar({
      sourceType: 'acquisition',
      name: '小刀长征版',
      brand: '小刀',
      frameNo: 'xd202612280001',
      plateNo: '粤b99999',
      color: '墨绿',
      battery: '60V20Ah',
      photoFront: 'data:front',
      photoSide: 'data:side',
      photoBack: 'data:back',
      frameNoPhoto: 'data:frame',
      plateNoPhoto: 'data:plate',
      originOwnerName: '测试原车主',
      originOwnerPhone: '13811112222',
      originOwnerIdFront: 'data:idf',
      originOwnerIdBack: 'data:idb',
      acquisitionAgreementPhotos: ['data:agree'],
      legalCommitmentPhotos: ['data:commit'],
    });
    const car = await carService.getCarById(newCarId);
    assert.strictEqual(car.status, CAR_STATUS.IDLE);
    assert.strictEqual(car.plateNo, '粤B99999');
    assert.strictEqual(car.frameNo, 'XD202612280001');
    assert.strictEqual(await carService.isPlateDuplicate('粤B99999'), true);
    assert.strictEqual(await carService.isPlateDuplicate('粤B99999', newCarId), false);
    assert.strictEqual(await carService.isFrameNoDuplicate('xd202612280001'), true);
    assert.strictEqual(await carService.isFrameNoDuplicate('XD202612280001', newCarId), false);
  });

  await test('租赁 → 续租（过期恢复状态）→ 无图还车结算（settlePhotos 为 []）全闭环', async () => {
    const car = await carService.getCarById(newCarId);
    const now = Date.now();
    await rentalService.createRental(car, {
      renterName: '测试租客',
      renterPhone: '13900001111',
      idCardFront: 'data:r_idf',
      idCardBack: 'data:r_idb',
      personCarPhoto: 'data:pc',
      vehiclePhotos: [],
      startTime: now - 2 * 86400000,
      expireTime: now - 3600000, // 模拟已过期
      durationUnit: 'day',
      durationValue: 2,
      durationDays: 2,
      remark: '头盔1顶',
    });

    let c1 = await carService.getCarById(newCarId);
    assert.strictEqual(c1.status, CAR_STATUS.RENTING);

    // 禁止删除租赁中车辆
    let deleteBlocked = false;
    try {
      await carService.softDeleteCar(c1);
    } catch (e) {
      deleteBlocked = true;
    }
    assert.strictEqual(deleteBlocked, true, '租赁中车辆必须禁止删除');

    // 模拟云函数置为待结算后，办理续租应自动恢复为租赁中(1)
    c1.status = CAR_STATUS.PENDING_SETTLE;
    const chain = await rentalService.listCarRentals(newCarId, true);
    assert.strictEqual(chain.length, 1);

    await rentalService.createRenew(c1, chain, {
      expireTime: now + 30 * 86400000,
      durationUnit: 'month',
      durationValue: 1,
      durationDays: 30,
      remark: '续租1个月',
    });
    const c2 = await carService.getCarById(newCarId);
    assert.strictEqual(c2.status, CAR_STATUS.RENTING, '过期车续租后必须恢复为租赁中');

    // 结算全部活跃租单（无还车照片，验证 settlePhotos 为 [] 而非 [[]]）
    const activeChain = await rentalService.listCarRentals(newCarId, true);
    assert.strictEqual(activeChain.length, 2);
    await rentalService.settleCarRentals(c2, activeChain, {
      settlePhotos: [],
      settleRemark: '正常归还',
    });

    const c3 = await carService.getCarById(newCarId);
    assert.strictEqual(c3.status, CAR_STATUS.IDLE, '结算后车辆应恢复空闲');
    const settled = await rentalService.listCarRentals(newCarId, false);
    assert.ok(settled.every((r) => r.status === RENTAL_STATUS.SETTLED));
    assert.deepStrictEqual(settled[0].settlePhotos, []);
  });

  await test('二手车销售录入 → 车辆锁定已售出(4)且禁止再次出租/出售/删除', async () => {
    const car = await carService.getCarById(newCarId);
    await saleService.createSale(car, {
      buyerName: '测试新车主',
      buyerPhone: '13755556666',
      buyerIdCardNo: '440301199501011234',
      buyerIdCardFront: 'data:b_idf',
      buyerIdCardBack: 'data:b_idb',
      buyerRegion: ['广东省', '深圳市', '福田区'],
      buyerAddress: '梅林街道测试地址 88 号',
      saleAgreementPhotos: ['data:sale_agree'],
      saleTime: Date.now(),
      remark: '移交2把钥匙',
    });

    const soldCar = await carService.getCarById(newCarId);
    assert.strictEqual(soldCar.status, CAR_STATUS.SOLD);

    const sale = await saleService.getCarSale(newCarId);
    assert.strictEqual(sale.buyerName, '测试新车主');

    // 已售出车辆禁止删除、租赁、再售
    let errCount = 0;
    try { await carService.softDeleteCar(soldCar); } catch (e) { errCount++; }
    try { await rentalService.createRental(soldCar, {}); } catch (e) { errCount++; }
    try { await saleService.createSale(soldCar, {}); } catch (e) { errCount++; }
    assert.strictEqual(errCount, 3, '已售出车辆必须拦截删除/租赁/再次出售');
  });

  await test('经营统计看板与操作记录汇总准确', async () => {
    const { todayStats, weekStats, monthStats } = await statsService.getStatsBundle();
    assert.ok(todayStats.totalCars >= 6);
    assert.ok(todayStats.soldCars >= 2);
    assert.strictEqual(weekStats.chartData.length, 7);
    assert.ok(monthStats.daysInMonth >= 28 && monthStats.daysInMonth <= 31);

    const logs = await logService.listLogs();
    const actions = new Set(logs.map((l) => l.action));
    assert.ok(actions.has('create') && actions.has('rent') && actions.has('renew') && actions.has('settle') && actions.has('sale'));
  });

  await test('冷启动门禁配置校验：auth-gate 必须是 app.json pages[0]', () => {
    const appJson = require('../miniprogram/app.json');
    assert.strictEqual(appJson.pages[0], 'pages/auth-gate/auth-gate');
    assert.strictEqual(appJson.tabBar.custom, true);
    assert.strictEqual(appJson.usingComponents['lang-switcher'], '/components/lang-switcher/index');
  });

  await test('多语言切换：默认汉语，支持吉尔吉斯语(ky)与乌兹别克语(uz)，三语键位 100% 对齐', async () => {
    // 1. 默认汉语
    assert.strictEqual(i18n.getLang(), 'zh');
    assert.strictEqual(i18n.t('tab.home'), '首页');

    // 2. 递归校验 zh / ky / uz 键位完全一致且无空值
    function collectKeys(obj, prefix = '') {
      const keys = [];
      Object.keys(obj).forEach((k) => {
        const path = prefix ? `${prefix}.${k}` : k;
        const val = obj[k];
        if (Array.isArray(val)) {
          keys.push(`${path}[len=${val.length}]`);
          val.forEach((item, idx) => {
            assert.ok(typeof item === 'string' && item.trim().length > 0, `空数组项: ${path}[${idx}]`);
          });
        } else if (val && typeof val === 'object') {
          keys.push(...collectKeys(val, path));
        } else {
          assert.ok(typeof val === 'string' && val.trim().length > 0, `空翻译值: ${path}`);
          keys.push(path);
        }
      });
      return keys.sort();
    }
    const zhKeys = collectKeys(i18n.DICTS.zh);
    const kyKeys = collectKeys(i18n.DICTS.ky);
    const uzKeys = collectKeys(i18n.DICTS.uz);
    assert.deepStrictEqual(kyKeys, zhKeys, '吉尔吉斯语字典键位必须与汉语完全一致');
    assert.deepStrictEqual(uzKeys, zhKeys, '乌兹别克语字典键位必须与汉语完全一致');

    // 3. 订阅通知、持久化、插值与运行时服务多语言输出
    let notified = [];
    const unsub = i18n.subscribe((lang) => notified.push(lang));

    i18n.setLang('ky');
    assert.strictEqual(i18n.getLang(), 'ky');
    assert.strictEqual(storageMem[i18n.STORAGE_KEY], 'ky');
    assert.strictEqual(mockApp.globalData.lang, 'ky');
    assert.strictEqual(i18n.t('tab.home'), 'Башкы');
    assert.ok(i18n.t('home.overdueTitle', { count: 3 }).includes('3'));
    assert.ok(dateUtil.calcRemainingInfo(Date.now() + 90 * 60000).text.includes('саат'));
    let bundleKy = await statsService.getStatsBundle();
    assert.strictEqual(bundleKy.weekStats.chartLabels[0], 'Дүй');

    i18n.setLang('uz');
    assert.strictEqual(i18n.getLang(), 'uz');
    assert.strictEqual(storageMem[i18n.STORAGE_KEY], 'uz');
    assert.strictEqual(i18n.t('tab.home'), 'Bosh sahifa');
    assert.ok(dateUtil.calcRemainingInfo(Date.now() + 90 * 60000).text.includes('soat'));
    let bundleUz = await statsService.getStatsBundle();
    assert.strictEqual(bundleUz.weekStats.chartLabels[0], 'Du');
    let logsUz = await logService.listLogs();
    assert.ok(logsUz.length > 0 && !/[\u4e00-\u9fff]/.test(logsUz[0].actionLabel));

    // 4. 非法语言回退默认汉语，并还原为汉语
    i18n.setLang('invalid_lang');
    assert.strictEqual(i18n.getLang(), 'zh');
    assert.deepStrictEqual(notified, ['ky', 'uz', 'zh']);
    unsub();
  });

  console.log(`=== 测试完成：${passed} 项全部通过 ===`);
})();
