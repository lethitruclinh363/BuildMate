const { env } = require('../config/env');
const repo = require('../repositories/materialRequirement.postgres');
const service = require('./material-requirement.service');
const { CONFIRM_METHOD } = require('../utils/material-requirement.rules');

let schedulerTimer = null;
let isCycleRunning = false;

/**
 * Process a single cycle of auto-confirmations for Store Owner (24h)
 * When 24h expires from confirmed_at and store hasn't confirmed:
 * Transitions CONFIRMED -> DELIVERED with store_confirm_method = SYSTEM_AUTO.
 */
async function runAutoStoreConfirmCycle(options = {}) {
  const storeHours = options.storeHours != null ? options.storeHours : env.materialStoreAutoConfirmHours;
  const cutoff = options.storeCutoff || new Date(Date.now() - storeHours * 3600 * 1000);
  const activationDate = options.activationDate || env.materialAutoCompleteActivationDate;
  const limit = options.limit || 50;

  const eligibleLists = await repo.findListsEligibleForAutoStoreConfirm({
    cutoff,
    activationDate,
    limit,
  });

  const results = [];
  for (const list of eligibleLists) {
    try {
      const updated = await service.applyStoreCompletion({
        list,
        method: CONFIRM_METHOD.SYSTEM_AUTO,
        actorId: null,
      });
      results.push({ id: list.id, success: true, status: updated?.status });
    } catch (err) {
      console.error(`[MaterialAutoComplete] Failed to auto-confirm store completion for ${list.id}:`, err.message);
      results.push({ id: list.id, success: false, error: err.message });
    }
  }

  return {
    scanned: eligibleLists.length,
    processed: results.filter((r) => r.success).length,
    results,
  };
}

/**
 * Process a single cycle of auto-completions for Customer (48h)
 * When 48h expires from store_completed_at and customer hasn't confirmed:
 * Transitions DELIVERED -> COMPLETED with customer_confirm_method = SYSTEM_AUTO.
 */
async function runAutoCustomerCompleteCycle(options = {}) {
  const customerHours = options.customerHours != null ? options.customerHours : env.materialCustomerAutoCompleteHours;
  const cutoff = options.customerCutoff || new Date(Date.now() - customerHours * 3600 * 1000);
  const activationDate = options.activationDate || env.materialAutoCompleteActivationDate;
  const limit = options.limit || 50;

  const eligibleLists = await repo.findListsEligibleForAutoCustomerComplete({
    cutoff,
    activationDate,
    limit,
  });

  const results = [];
  for (const list of eligibleLists) {
    try {
      const updated = await service.applyCustomerCompletion({
        list,
        method: CONFIRM_METHOD.SYSTEM_AUTO,
        actorId: null,
      });
      results.push({ id: list.id, success: true, status: updated?.status });
    } catch (err) {
      console.error(`[MaterialAutoComplete] Failed to auto-complete customer receipt for ${list.id}:`, err.message);
      results.push({ id: list.id, success: false, error: err.message });
    }
  }

  return {
    scanned: eligibleLists.length,
    processed: results.filter((r) => r.success).length,
    results,
  };
}

/**
 * Executes a full cycle of automatic material order completion:
 * 1. Store auto-confirmation (CONFIRMED -> DELIVERED, 24h)
 * 2. Customer auto-completion (DELIVERED -> COMPLETED, 48h)
 */
async function runMaterialAutoCompleteCycle(options = {}) {
  if (isCycleRunning) {
    return { skipped: true, reason: 'Cycle already in progress' };
  }
  isCycleRunning = true;
  try {
    const storeStep = await runAutoStoreConfirmCycle(options);
    const customerStep = await runAutoCustomerCompleteCycle(options);

    if (storeStep.processed > 0 || customerStep.processed > 0) {
      console.log(
        `[MaterialAutoComplete] Cycle complete: ${storeStep.processed} store auto-confirmed, ${customerStep.processed} customer auto-completed`
      );
    }

    return {
      success: true,
      storeStep,
      customerStep,
    };
  } finally {
    isCycleRunning = false;
  }
}

/**
 * Starts background scheduler in backend runtime.
 * Executes periodically every MATERIAL_AUTO_COMPLETE_INTERVAL_MS (default 60s).
 */
function startMaterialAutoCompleteScheduler() {
  if (!env.materialAutoCompleteEnabled) {
    console.log('[MaterialAutoComplete] Scheduler disabled by configuration');
    return null;
  }

  if (schedulerTimer) {
    return schedulerTimer;
  }

  const intervalMs = env.materialAutoCompleteIntervalMs || 60000;
  console.log(
    `[MaterialAutoComplete] Starting background scheduler (interval: ${intervalMs}ms, storeAutoConfirm: ${env.materialStoreAutoConfirmHours}h, customerAutoComplete: ${env.materialCustomerAutoCompleteHours}h)`
  );

  // Trigger initial pass shortly after startup
  setTimeout(() => {
    runMaterialAutoCompleteCycle().catch((err) => {
      console.error('[MaterialAutoComplete] Initial cycle error:', err);
    });
  }, 5000);

  schedulerTimer = setInterval(() => {
    runMaterialAutoCompleteCycle().catch((err) => {
      console.error('[MaterialAutoComplete] Periodic cycle error:', err);
    });
  }, intervalMs);

  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }

  return schedulerTimer;
}

/**
 * Stops background scheduler.
 */
function stopMaterialAutoCompleteScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
    console.log('[MaterialAutoComplete] Scheduler stopped');
  }
}

module.exports = {
  startMaterialAutoCompleteScheduler,
  stopMaterialAutoCompleteScheduler,
  runMaterialAutoCompleteCycle,
  runAutoStoreConfirmCycle,
  runAutoCustomerCompleteCycle,
};
