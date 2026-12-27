/**
 * 突破微信云数据库小程序端单次 .get() 最多 20 条的限制，自动循环分批拉取
 */
async function fetchAll(collectionName, whereObj = {}, orderField = '', orderDir = 'desc', maxPages = 30) {
  const db = wx.cloud.database();
  const batchSize = 20;
  let all = [];
  for (let page = 0; page < maxPages; page++) {
    let query = db.collection(collectionName).where(whereObj);
    if (orderField) {
      query = query.orderBy(orderField, orderDir);
    }
    const res = await query.skip(page * batchSize).limit(batchSize).get();
    const rows = res.data || [];
    all = all.concat(rows);
    if (rows.length < batchSize) break;
  }
  return all;
}

module.exports = {
  fetchAll,
};
