// apps/api/test/database.js
// The tests delete their databases before and after. They always use databases of their own,
// named sportjournal_..._test, whatever database the address points to.
import assert from 'node:assert/strict';

const LOCAL = 'mongodb://127.0.0.1:27017';

export function testDatabase(name, address = process.env.TEST_MONGODB_URI ?? LOCAL) {
  assert.match(name, /^[a-z]+$/i);
  const uri = new URL(address);
  const original = uri.pathname.slice(1);
  // Without authSource, MongoDB looks for the user in the database in the address, which changes here
  if (uri.username && uri.protocol === 'mongodb:' && !uri.searchParams.has('authSource')) {
    uri.searchParams.set('authSource', original || 'admin');
  }
  uri.pathname = `/sportjournal_${name}_test`;
  return uri.href;
}
