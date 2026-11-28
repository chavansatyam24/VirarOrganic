import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import app from '../src/app.js';
import { User, Product, Order, Lead, Payment, PaymentEvent, Session } from '../src/models.js';

const testUri = process.env.MONGODB_TEST_URI;
const validTestDatabase = (() => {
  if (!testUri) return false;
  try { return /-test$/i.test(new URL(testUri).pathname.split('/').filter(Boolean)[0] || ''); }
  catch { return false; }
})();

test('last unit is sold at most once and role permissions are enforced', { skip: !validTestDatabase && 'Set MONGODB_TEST_URI to a dedicated database ending in -test to run transaction integration checks' }, async t => {
  await mongoose.connect(testUri);
  await Promise.all([Session.deleteMany({}), PaymentEvent.deleteMany({}), Payment.deleteMany({}), Order.deleteMany({}), Lead.deleteMany({}), Product.deleteMany({}), User.deleteMany({})]);
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  await t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  await User.create({ name: 'Test Admin', email: 'admin@example.test', passwordHash: await bcrypt.hash('TestAdmin@12345', 4), role: 'admin' });
  await User.collection.insertOne({ name: 'Test Sales', email: 'sales@example.test', passwordHash: await bcrypt.hash('TestSales@12345', 4), role: 'Sales Executive', createdAt: new Date(), updatedAt: new Date() });
  const missingAccount = await fetch(`${baseUrl}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'missing@example.test', password: 'any-password' }) });
  assert.equal(missingAccount.status, 404);
  assert.equal((await missingAccount.json()).code, 'ACCOUNT_NOT_FOUND');
  const adminSession = await authenticate('admin@example.test', 'TestAdmin@12345');
  const salesSession = await authenticate('sales@example.test', 'TestSales@12345');
  assert.equal(await User.findOne({ email: 'sales@example.test' }).then(user => user.role), 'sales');
  const productResponse = await request('/products', adminSession, { method: 'POST', body: { name: 'Concurrency Test Lentils', category: 'Pulses', description: 'Test product', price: 100, stock: 1, images: [], isActive: true } });
  assert.equal(productResponse.status, 201);
  const productId = productResponse.body._id;

  for (const path of ['/admin/products', '/orders', '/admin/dashboard']) {
    const response = await request(path, salesSession);
    assert.equal(response.status, 403, `sales must be denied ${path}`);
  }
  assert.equal((await request('/products', salesSession)).status, 403);
  const deniedProductWrite = await request('/products', salesSession, { method: 'POST', body: { name: 'Unauthorized', category: 'Pantry', price: 1, stock: 1 } });
  assert.equal(deniedProductWrite.status, 403);
  assert.equal((await request(`/products/${productId}/restock`, salesSession, { method: 'POST', body: { quantity: 1 } })).status, 403);

  const firstCustomer = await registerCustomer('one@example.test');
  const secondCustomer = await registerCustomer('two@example.test');
  assert.equal((await request('/admin/dashboard', firstCustomer)).status, 403);
  const roleEscalationAttempt = await fetch(`${baseUrl}/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Escalation Attempt', email: 'escalation@example.test', phone: '+919876501234', password: 'Customer@12345', role: 'admin' }) });
  assert.equal(roleEscalationAttempt.status, 400);
  assert.equal(await User.exists({ email: 'escalation@example.test' }), false);
  const missingCsrfToken = await fetch(`${baseUrl}/products`, { method: 'POST', headers: { cookie: Object.entries(adminSession).map(([name, value]) => `${name}=${value}`).join('; '), 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Missing CSRF', category: 'Pantry', price: 1, stock: 1 }) });
  assert.equal(missingCsrfToken.status, 403);
  const rollbackProduct = await Product.create({ name: 'Rollback Test Beans', slug: 'rollback-test-beans', category: 'Pulses', price: 50, stock: 2, isActive: true });
  const unavailableProduct = await Product.create({ name: 'Unavailable Test Beans', slug: 'unavailable-test-beans', category: 'Pulses', price: 50, stock: 0, isActive: true });
  const multiItemFailure = await request('/orders', firstCustomer, { method: 'POST', body: { ...orderRequest(rollbackProduct._id.toString()), items: [{ productId: rollbackProduct._id.toString(), quantity: 1 }, { productId: unavailableProduct._id.toString(), quantity: 1 }] } });
  assert.equal(multiItemFailure.status, 409);
  assert.equal(await Product.findById(rollbackProduct._id).then(product => product.stock), 2);
  const firstRequest = orderRequest(productId);
  const [firstResult, secondResult] = await Promise.all([
    request('/orders', firstCustomer, { method: 'POST', body: firstRequest }),
    request('/orders', secondCustomer, { method: 'POST', body: orderRequest(productId) })
  ]);
  assert.deepEqual([firstResult.status, secondResult.status].sort(), [201, 409]);
  assert.equal(await Product.findById(productId).then(product => product.stock), 0);
  assert.equal(await Order.countDocuments({ 'items.product': productId }), 1);
  const firstOrders = await request('/orders/mine', firstCustomer);
  const secondOrders = await request('/orders/mine', secondCustomer);
  assert.equal(firstOrders.body.length + secondOrders.body.length, 1);
  assert.equal(await Lead.countDocuments(), 0);
  const ownedOrder = firstOrders.body[0] || secondOrders.body[0];
  assert.equal((await request(`/orders/${ownedOrder._id}/status`, adminSession, { method: 'PATCH', body: { status: 'cancelled' } })).status, 200);
  assert.equal(await Product.findById(productId).then(product => product.stock), 1);
  assert.equal((await request(`/orders/${ownedOrder._id}/status`, adminSession, { method: 'PATCH', body: { status: 'cancelled' } })).status, 409);
  assert.equal(await Product.findById(productId).then(product => product.stock), 1);
  assert.equal((await request(`/products/${productId}/restock`, adminSession, { method: 'POST', body: { quantity: 5 } })).status, 200);
  assert.equal(await Product.findById(productId).then(product => product.stock), 6);
  assert.equal((await request(`/products/${productId}/restock`, adminSession, { method: 'POST', body: { quantity: 0 } })).status, 400);
  assert.equal(await Product.findById(productId).then(product => product.stock), 6);

  const leadResponse = await request('/leads', {}, { method: 'POST', body: { name: 'Bulk Test Buyer', phone: '+919876501234', email: 'buyer@example.test', product: 'Red Rice', quantity: 12, message: 'Please send wholesale details.' } });
  assert.equal(leadResponse.status, 201);
  assert.equal(await Lead.countDocuments(), 1);
  const followUpDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const updatedLead = await request(`/leads/${leadResponse.body._id}`, salesSession, { method: 'PATCH', body: { status: 'contacted', followUpDate } });
  assert.equal(updatedLead.status, 200);
  assert.ok(updatedLead.body.assignedTo);
  assert.equal((await request(`/leads/${leadResponse.body._id}/notes`, salesSession, { method: 'POST', body: { body: 'Called and shared the rate card.' } })).status, 201);
  const leadDetails = await request(`/leads/${leadResponse.body._id}`, salesSession);
  assert.equal(leadDetails.body.status, 'contacted');
  assert.equal(leadDetails.body.notes[0].body, 'Called and shared the rate card.');
  assert.equal((await request(`/leads/${leadResponse.body._id}`, salesSession, { method: 'PATCH', body: { status: 'new' } })).status, 409);
  const followUps = await request('/leads/follow-ups', salesSession);
  assert.ok(followUps.body.today.some(lead => lead._id === leadResponse.body._id));

  const onlineProduct = await Product.create({ name: 'Webhook Test Oats', slug: 'webhook-test-oats', category: 'Grains', price: 100, stock: 0, isActive: true });
  const capturedOrder = await Order.create({ orderNumber: 'VO-WEBHOOK-CAPTURE', customer: await User.findOne({ email: 'one@example.test' }).then(user => user._id), items: [{ product: onlineProduct._id, name: onlineProduct.name, price: onlineProduct.price, quantity: 1 }], deliveryAddress: orderRequest(onlineProduct._id.toString()).deliveryAddress, subtotal: 100, totalAmount: 100, paymentMethod: 'razorpay', paymentStatus: 'unpaid', orderStatus: 'pending', reservationStatus: 'reserved', reservationExpiresAt: new Date(Date.now() + 900_000) });
  const capturedPayment = await Payment.create({ order: capturedOrder._id, providerOrderId: 'order_test_capture', amount: 100, currency: 'INR' });
  const capturedPayload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_test_capture', order_id: capturedPayment.providerOrderId, amount: 10000, currency: 'INR' } } } };
  const originalWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = 'test-webhook-secret';
  const invalidWebhook = await sendWebhook(capturedPayload, 'invalid-signature', 'evt-invalid');
  assert.equal(invalidWebhook.status, 400);
  const capturedEvent = await signWebhook(capturedPayload, 'evt-captured');
  assert.equal(capturedEvent.status, 200);
  assert.equal((await signWebhook(capturedPayload, 'evt-captured')).status, 200);
  assert.equal((await signWebhook(capturedPayload, 'evt-captured-retry')).status, 200);
  assert.equal(await Payment.findById(capturedPayment._id).then(payment => payment.status), 'paid');
  const paidOrder = await Order.findById(capturedOrder._id);
  assert.equal(paidOrder.orderStatus, 'paid');
  assert.equal(paidOrder.paymentStatus, 'paid');
  assert.equal(paidOrder.reservationStatus, 'fulfilled');
  assert.equal(paidOrder.statusHistory.filter(entry => entry.status === 'paid').length, 1);
  assert.equal(await PaymentEvent.countDocuments({ providerEventId: 'evt-captured' }), 1);
  assert.equal(await PaymentEvent.countDocuments({ providerEventId: 'evt-captured-retry' }), 1);

  const failureProduct = await Product.create({ name: 'Failure Test Rice', slug: 'failure-test-rice', category: 'Grains', price: 100, stock: 0, isActive: true });
  const failedOrder = await Order.create({ orderNumber: 'VO-WEBHOOK-FAIL', customer: capturedOrder.customer, items: [{ product: failureProduct._id, name: failureProduct.name, price: failureProduct.price, quantity: 1 }], deliveryAddress: capturedOrder.deliveryAddress, subtotal: 100, totalAmount: 100, paymentMethod: 'razorpay', paymentStatus: 'unpaid', orderStatus: 'pending', reservationStatus: 'reserved', reservationExpiresAt: new Date(Date.now() + 900_000) });
  const failedPayment = await Payment.create({ order: failedOrder._id, providerOrderId: 'order_test_failure', amount: 100, currency: 'INR' });
  const failedPayload = { event: 'payment.failed', payload: { payment: { entity: { id: 'pay_test_failure', order_id: failedPayment.providerOrderId, amount: 10000, currency: 'INR' } } } };
  assert.equal((await signWebhook(failedPayload, 'evt-failed')).status, 200);
  assert.equal((await signWebhook(failedPayload, 'evt-failed')).status, 200);
  assert.equal(await Product.findById(failureProduct._id).then(product => product.stock), 1);
  assert.equal(await Order.findById(failedOrder._id).then(order => order.orderStatus), 'cancelled');
  assert.equal(await Payment.findById(failedPayment._id).then(payment => payment.status), 'failed');
  const lateCapturePayload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_test_late_capture', order_id: failedPayment.providerOrderId, amount: 10000, currency: 'INR' } } } };
  assert.equal((await signWebhook(lateCapturePayload, 'evt-late-capture')).status, 200);
  assert.equal(await Payment.findById(failedPayment._id).then(payment => payment.status), 'review');
  assert.equal(await Order.findById(failedOrder._id).then(order => order.orderStatus), 'cancelled');
  assert.equal(await Product.findById(failureProduct._id).then(product => product.stock), 1);
  if (originalWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
  else process.env.RAZORPAY_WEBHOOK_SECRET = originalWebhookSecret;

  async function authenticate(email, password) {
    const result = await fetch(`${baseUrl}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
    assert.equal(result.status, 200);
    return cookieJar(result);
  }

  async function registerCustomer(email) {
    const result = await fetch(`${baseUrl}/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Test Customer', email, phone: '+919876501234', password: 'Customer@12345' }) });
    assert.equal(result.status, 201);
    const data = await result.json();
    assert.equal(data.user.role, 'customer');
    return cookieJar(result);
  }

  function cookieJar(response) {
    return Object.fromEntries(response.headers.getSetCookie().map(cookie => cookie.split(';')[0].split(/=(.*)/s).slice(0, 2)));
  }

  async function request(path, cookies, options = {}) {
    const method = options.method || 'GET';
    const headers = { cookie: Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join('; '), 'content-type': 'application/json' };
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) headers['x-csrf-token'] = cookies.vo_csrf;
    const response = await fetch(`${baseUrl}${path}`, { method, headers, body: options.body ? JSON.stringify(options.body) : undefined });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }

  async function sendWebhook(payload, signature, eventId) {
    return fetch(`${baseUrl}/webhooks/razorpay`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature, 'x-razorpay-event-id': eventId }, body: JSON.stringify(payload) });
  }

  async function signWebhook(payload, eventId) {
    const rawBody = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', 'test-webhook-secret').update(rawBody).digest('hex');
    return fetch(`${baseUrl}/webhooks/razorpay`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature, 'x-razorpay-event-id': eventId }, body: rawBody });
  }

  function orderRequest(productId) {
    return { items: [{ productId, quantity: 1 }], paymentMethod: 'cod', deliveryAddress: { name: 'Test Customer', phone: '+919876501234', address: '12 Test Lane', city: 'Mumbai', state: 'Maharashtra', postalCode: '400001' } };
  }
});
