const { z } = require('zod');
const { PROGRESS_STATUS } = require('../utils/order.rules');
const { finiteNumber } = require('../utils/validator');

const progressSchema = z.object({
  status: z.enum(Object.values(PROGRESS_STATUS)),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  images: z.preprocess((value) => {
    if (value == null || value === '') return undefined;
    return Array.isArray(value) ? value : [value];
  }, z.array(z.string()).optional()),
  lat: finiteNumber().min(-90).max(90).optional(),
  lng: finiteNumber().min(-180).max(180).optional(),
});

const cancelOrderSchema = z.object({
  reason: z.string().trim().min(4, 'Reason must be at least 4 characters').max(500),
  confirmForfeiture: z.boolean().optional(),
});

const contractorDeclineSchema = z.object({
  reason: z.string().trim().min(4, 'Lý do từ chối phải có ít nhất 4 ký tự').max(80),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
});

const contractorIssueSchema = z.object({
  reason: z.string().trim().min(4, 'Lý do báo sự cố phải có ít nhất 4 ký tự').max(80),
  description: z.string().trim().min(10, 'Mô tả chi tiết sự cố phải có ít nhất 10 ký tự').max(2000),
  attachments: z.array(z.string()).max(6).optional(),
});

module.exports = {
  progressSchema,
  cancelOrderSchema,
  contractorDeclineSchema,
  contractorIssueSchema,
};
