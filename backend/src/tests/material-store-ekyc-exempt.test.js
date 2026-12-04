const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { verificationDocsReady } = require('../services/contractorService');

function mockProfile(docTypes) {
  return {
    documents: docTypes.map((type) => ({ type, url: `/uploads/${type}.jpg` })),
  };
}

describe('Partner Onboarding & eKYC Role Separation', () => {
  describe('Contractor Document & eKYC Requirements (Must be 100% Preserved)', () => {
    it('rejects contractor without documents', () => {
      assert.equal(verificationDocsReady(mockProfile([]), 'CONTRACTOR'), false);
    });

    it('rejects contractor with only CCCD_FRONT', () => {
      assert.equal(verificationDocsReady(mockProfile(['CCCD_FRONT']), 'CONTRACTOR'), false);
    });

    it('rejects contractor with only CCCD (front and back) but missing business license', () => {
      assert.equal(
        verificationDocsReady(mockProfile(['CCCD_FRONT', 'CCCD_BACK']), 'CONTRACTOR'),
        false
      );
    });

    it('rejects contractor missing certificate', () => {
      assert.equal(
        verificationDocsReady(
          mockProfile(['CCCD_FRONT', 'CCCD_BACK', 'BUSINESS_LICENSE']),
          'CONTRACTOR'
        ),
        false
      );
    });

    it('accepts contractor only when all 4 documents (CCCD_FRONT, CCCD_BACK, BUSINESS_LICENSE, CERTIFICATE) are provided', () => {
      assert.equal(
        verificationDocsReady(
          mockProfile(['CCCD_FRONT', 'CCCD_BACK', 'BUSINESS_LICENSE', 'CERTIFICATE']),
          'CONTRACTOR'
        ),
        true
      );
    });
  });

  describe('Material Store Owner eKYC Exemption (Business License Required Only)', () => {
    it('rejects material store without documents', () => {
      assert.equal(verificationDocsReady(mockProfile([]), 'MATERIAL_STORE_OWNER'), false);
    });

    it('rejects material store with only certificate or store image but missing business license', () => {
      assert.equal(
        verificationDocsReady(mockProfile(['CERTIFICATE', 'STORE_IMAGE']), 'MATERIAL_STORE_OWNER'),
        false
      );
    });

    it('accepts material store with ONLY business license (no CCCD/eKYC required)', () => {
      assert.equal(
        verificationDocsReady(mockProfile(['BUSINESS_LICENSE']), 'MATERIAL_STORE_OWNER'),
        true
      );
    });

    it('accepts material store with business license and optional certificate / store images', () => {
      assert.equal(
        verificationDocsReady(
          mockProfile(['BUSINESS_LICENSE', 'CERTIFICATE', 'STORE_IMAGE']),
          'MATERIAL_STORE_OWNER'
        ),
        true
      );
    });
  });
});
