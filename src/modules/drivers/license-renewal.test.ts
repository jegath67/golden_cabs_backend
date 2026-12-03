import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isLicenseExpiredDate, isValidUploadedDocUrl } from './license-renewal.service';

describe('License Renewal Service Helpers', () => {
  it('validates uploaded document URLs', () => {
    assert.equal(isValidUploadedDocUrl('https://res.cloudinary.com/demo/image.jpg'), true);
    assert.equal(isValidUploadedDocUrl('/uploads/license.jpg'), true);
    assert.equal(isValidUploadedDocUrl(''), false);
    assert.equal(isValidUploadedDocUrl('file:///local/path.jpg'), false);
  });

  it('detects expired vs valid license dates', () => {
    assert.equal(isLicenseExpiredDate('2020-01-01'), true);
    assert.equal(isLicenseExpiredDate('01/01/2020'), true);
    assert.equal(isLicenseExpiredDate('2099-12-31'), false);
    assert.equal(isLicenseExpiredDate('31/12/2099'), false);
  });
});
