const { asyncHandler } = require('../utils/asyncHandler');
const { success, created, paginated } = require('../utils/response');
const service = require('../services/material-requirement.service');

const create = asyncHandler(async (req, res) => {
  const data = await service.createList(req.user, req.body);
  return created(res, data, 'Material requirement list created');
});

const createDirect = asyncHandler(async (req, res) => {
  const data = await service.createDirectRequest(req.user, req.body);
  return created(res, data, 'Material requirement list sent');
});

const mine = asyncHandler(async (req, res) => {
  const result = await service.listMine(req.user, {
    repairRequestId: req.query.repairRequestId,
    page: req.query.page,
    limit: req.query.limit,
    status: req.query.status,
    search: req.query.search,
    storeId: req.query.storeId,
    sort: req.query.sort,
  });
  if (result && result.items && result.pagination) {
    return paginated(res, result.items, result.pagination, 'Material requirement lists retrieved', 200, { stores: result.stores });
  }
  if (result && Array.isArray(result.items)) {
    return res.status(200).json({
      success: true,
      message: 'Material requirement lists retrieved',
      data: result.items,
      stores: result.stores || [],
      meta: { stores: result.stores || [] },
    });
  }
  return success(res, result, 'Material requirement lists retrieved');
});

const getOne = asyncHandler(async (req, res) => {
  const data = await service.getOne(req.user, req.params.id);
  return success(res, data, 'Material requirement list retrieved');
});

const addItem = asyncHandler(async (req, res) => {
  const data = await service.addItem(req.user, req.params.id, req.body);
  return created(res, data, 'Item added');
});

const updateItem = asyncHandler(async (req, res) => {
  const data = await service.updateItem(req.user, req.params.id, req.params.itemId, req.body);
  return success(res, data, 'Item updated');
});

const removeItem = asyncHandler(async (req, res) => {
  const data = await service.removeItem(req.user, req.params.id, req.params.itemId);
  return success(res, data, 'Item removed');
});

const save = asyncHandler(async (req, res) => {
  const data = await service.saveForCustomer(req.user, req.params.id);
  return success(res, data, 'Material list saved');
});

const updateSaved = asyncHandler(async (req, res) => {
  const data = await service.updateSavedMeta(req.user, req.params.id, req.body);
  return success(res, data, 'Material list updated');
});

const send = asyncHandler(async (req, res) => {
  const data = await service.sendToStore(req.user, req.params.id, req.body.storeId);
  return success(res, data, 'Material requirement list sent');
});

const sendToCustomer = asyncHandler(async (req, res) => {
  const data = await service.sendToCustomer(req.user, req.params.id);
  return success(res, data, 'Material requirement list sent to customer');
});

const cancel = asyncHandler(async (req, res) => {
  const data = await service.cancelList(req.user, req.params.id);
  return success(res, data, 'Material requirement list cancelled');
});

const catalog = asyncHandler(async (req, res) => {
  const data = await service.suggestCatalog(req.user, req.params.id);
  return success(res, data, 'Catalog matches retrieved');
});

const eligibleStores = asyncHandler(async (req, res) => {
  const data = await service.listEligibleStores(req.user, req.params.id);
  return success(res, data, 'Eligible material stores retrieved');
});

const quote = asyncHandler(async (req, res) => {
  const data = await service.createStoreQuote(req.user, req.params.id, req.body);
  return created(res, data, 'Material quote sent');
});

const confirm = asyncHandler(async (req, res) => {
  const data = await service.confirmQuote(req.user, req.params.id);
  return success(res, data, 'Material quote confirmed');
});

const reject = asyncHandler(async (req, res) => {
  const data = await service.rejectQuote(req.user, req.params.id, req.body);
  return success(res, data, 'Material requirement rejected');
});

const fulfill = asyncHandler(async (req, res) => {
  const data = await service.advanceFulfillment(req.user, req.params.id, req.body.status);
  return success(res, data, 'Delivery status updated');
});

const storeComplete = asyncHandler(async (req, res) => {
  const data = await service.storeComplete(req.user, req.params.id);
  return success(res, data, 'Material order completion confirmed by store');
});

const customerComplete = asyncHandler(async (req, res) => {
  const data = await service.customerComplete(req.user, req.params.id);
  return success(res, data, 'Material receipt confirmed by customer');
});

module.exports = {
  create,
  createDirect,
  mine,
  getOne,
  addItem,
  updateItem,
  removeItem,
  save,
  updateSaved,
  send,
  sendToCustomer,
  cancel,
  catalog,
  eligibleStores,
  quote,
  confirm,
  reject,
  fulfill,
  storeComplete,
  customerComplete,
};
