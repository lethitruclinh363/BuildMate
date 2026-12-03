const { z } = require('zod');
const { finiteNumber } = require('../utils/validator');

const itemBody = z.object({
  name: z.string().trim().min(2).max(140),
  specification: z.string().trim().max(200).optional().or(z.literal('')),
  unit: z.string().trim().max(40).optional().or(z.literal('')),
  quantity: finiteNumber()
    .gt(0)
    .lte(1000000)
    .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-8, 'Quantity supports up to 3 decimal places'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

const contractorItemBody = itemBody.extend({
  unit: z.string().trim().min(1).max(40),
});

const createListSchema = z.object({
  requestId: z.string().min(8).max(40),
  note: z.string().trim().max(1000).optional().or(z.literal('')),
  items: z.array(contractorItemBody).max(40).optional(),
});

const updateListSchema = z.object({
  note: z.string().trim().max(1000).optional().or(z.literal('')),
  title: z.string().trim().max(140).optional().or(z.literal('')),
});

const sendListSchema = z.object({
  storeId: z.string().min(8).max(40),
});

const directRequestSchema = z.object({
  storeId: z.string().min(8).max(40),
  title: z.string().trim().max(140).optional().or(z.literal('')),
  note: z.string().trim().max(1000).optional().or(z.literal('')),
  items: z.array(itemBody).min(1).max(40),
});

const quoteItemSchema = z.object({
  itemId: z.string().min(1).max(40),
  unitPrice: finiteNumber()
    .gt(0, 'Vui lòng nhập đơn giá lớn hơn 0')
    .max(1000000000, 'Đơn giá vượt quá giới hạn'),
  availableQty: finiteNumber()
    .gt(0, 'Vui lòng nhập số lượng hợp lệ')
    .max(1000000, 'Số lượng vượt quá giới hạn')
    .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-8, 'Số lượng tối đa 3 chữ số thập phân'),
  note: z.string().trim().max(500).optional().or(z.literal('')),
});

const createQuoteSchema = z.object({
  items: z.array(quoteItemSchema).min(1, 'Báo giá phải có ít nhất một vật liệu hợp lệ'),
  deliveryFee: finiteNumber().min(0, 'Phí giao hàng không được nhỏ hơn 0').max(100000000).optional(),
  distanceKm: finiteNumber().min(0, 'Khoảng cách giao hàng không được nhỏ hơn 0').max(500).optional(),
  note: z.string().trim().max(1000).optional().or(z.literal('')),
});

const fulfillmentSchema = z.object({
  status: z.enum(['PREPARING', 'DELIVERING', 'DELIVERED']),
});

module.exports = {
  itemBody,
  createListSchema,
  updateListSchema,
  sendListSchema,
  directRequestSchema,
  contractorItemBody,
  createQuoteSchema,
  fulfillmentSchema,
};
