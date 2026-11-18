const { z } = require('zod');
const { MESSAGE_TYPE } = require('../models/Message');
const { QUOTE_ITEM_TYPE } = require('../models/Quotation');
const { finiteNumber } = require('../utils/validator');
const { preferredTimeValuesFor } = require('../utils/preferredRepairTime');

function blankToUndefined(value) {
  if (value === '' || value === null || value === undefined) return undefined;
  return value;
}

const createRepairSchema = z
  .object({
    contractorId: z.string().min(8),
    storeId: z.string().optional().or(z.literal('')),
    category: z.string().trim().min(2).max(40),
    catalogServiceId: z.string().trim().max(80).optional().or(z.literal('')),
    serviceName: z.string().trim().max(80).optional().or(z.literal('')),
    title: z.string().trim().min(4).max(140),
    description: z.string().trim().min(8).max(2000),
    preferredTimeUnit: z.preprocess(blankToUndefined, z.enum(['HOUR', 'DAY']).optional()),
    preferredTimeValue: z.preprocess(blankToUndefined, finiteNumber().int().optional()),
    address: z.string().trim().max(200).optional().or(z.literal('')),
    lat: finiteNumber().min(-90).max(90).optional(),
    lng: finiteNumber().min(-180).max(180).optional(),
    locationConfirmed: z.union([z.boolean(), z.literal('true'), z.literal('false')]).optional(),
    locationSource: z.enum(['VIETMAP_PLACE', 'GPS', 'MANUAL_PIN', 'VIETMAP_AUTOCOMPLETE', 'MAP_PIN']).optional(),
    providerRefId: z.string().trim().max(2000).optional(),
  })
  .superRefine((value, ctx) => {
    const hasUnit = value.preferredTimeUnit != null;
    const hasValue = value.preferredTimeValue != null;
    if (hasUnit !== hasValue) {
      ctx.addIssue({
        code: 'custom',
        path: hasUnit ? ['preferredTimeValue'] : ['preferredTimeUnit'],
        message: 'Preferred time unit and value must be provided together',
      });
      return;
    }
    if (!hasUnit) return;
    if (!preferredTimeValuesFor(value.preferredTimeUnit).includes(value.preferredTimeValue)) {
      ctx.addIssue({
        code: 'custom',
        path: ['preferredTimeValue'],
        message: 'Preferred time value is not allowed for the selected unit',
      });
    }
  })
  .transform((value) => ({
    ...value,
    preferredTimeUnit: value.preferredTimeUnit ?? null,
    preferredTimeValue: value.preferredTimeValue ?? null,
  }));

const chatLocationSchema = z.object({
  lat: finiteNumber().min(-90).max(90),
  lng: finiteNumber().min(-180).max(180),
  address: z.string().max(300).optional().default(''),
  label: z.string().max(120).optional().default(''),
});

const sendMessageSchema = z
  .object({
    type: z.enum(Object.values(MESSAGE_TYPE)).optional(),
    content: z.string().max(4000).optional().default(''),
    location: chatLocationSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.type === MESSAGE_TYPE.LOCATION && !value.location) {
      ctx.addIssue({ code: 'custom', path: ['location'], message: 'Coordinates are invalid' });
    }
    if (
      (value.type === MESSAGE_TYPE.IMAGE || value.type === MESSAGE_TYPE.VIDEO)
      && !String(value.content || '').trim()
    ) {
      ctx.addIssue({ code: 'custom', path: ['content'], message: 'Media cannot be empty' });
    }
  });

const quotationItemSchema = z.object({
  type: z.literal(QUOTE_ITEM_TYPE.LABOR),
  name: z.string().trim().min(2).max(140),
  quantity: finiteNumber().int().min(1).max(100000).optional(),
  unit: z.string().trim().max(40).optional().or(z.literal('')),
  price: finiteNumber().min(0).max(1_000_000_000),
  catalogId: z.string().trim().max(80).nullish().or(z.literal('')),
});

const createQuotationSchema = z.object({
  requestId: z.string().min(8),
  items: z.array(quotationItemSchema).min(1),
  transportCost: finiteNumber().min(0).max(1_000_000_000).optional(),
  estimatedDays: finiteNumber().int().min(1).max(180).optional(),
  note: z.string().max(1000).optional().or(z.literal('')),
});

const modifyQuotationSchema = z.object({
  note: z.string().trim().min(4).max(1000),
});

module.exports = {
  createRepairSchema,
  sendMessageSchema,
  createQuotationSchema,
  modifyQuotationSchema,
};
