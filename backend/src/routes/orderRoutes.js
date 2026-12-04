const { authenticate } = require('../middleware/authMiddleware');
const { allowRole, authorize } = require('../middleware/roleMiddleware');
const { validate } = require('../utils/validator');
const { cancelOrderSchema, contractorDeclineSchema, contractorIssueSchema } = require('../validators/order.validator');
const orderController = require('../controllers/orderController');

const router = require('express').Router();

router.use(authenticate);

router.get('/customer', allowRole('CUSTOMER'), orderController.listCustomer);
router.get('/contractor', authorize('CONTRACTOR'), orderController.listContractor);
router.post('/:id/complete', allowRole('CUSTOMER'), orderController.complete);
router.post('/:id/settle-escrow', allowRole('ADMIN'), orderController.settleEscrow);
router.post('/:id/cancel', validate(cancelOrderSchema), orderController.cancel);
router.post(
  '/:id/contractor-decline',
  authorize('CONTRACTOR'),
  validate(contractorDeclineSchema),
  orderController.contractorDecline
);
router.post(
  '/:id/contractor-issue',
  authorize('CONTRACTOR'),
  validate(contractorIssueSchema),
  orderController.contractorIssue
);
router.get('/:id', orderController.getOne);

module.exports = router;
