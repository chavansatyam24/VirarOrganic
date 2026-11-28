import mongoose from 'mongoose';
import { Order, Payment, Product } from './models.js';

export async function releaseOrderReservation(order, session, note, actor) {
  if (order.stockRestored || order.reservationStatus !== 'reserved') return false;
  for (const item of order.items) await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } }, { session });
  order.stockRestored = true;
  order.reservationStatus = 'released';
  order.reservationExpiresAt = undefined;
  order.orderStatus = 'cancelled';
  order.statusHistory.push({ status: 'cancelled', note, changedBy: actor });
  await order.save({ session });
  return true;
}

export async function expireOnlineReservations(now = new Date()) {
  const expired = await Order.find({ paymentMethod: 'razorpay', paymentStatus: 'unpaid', reservationStatus: 'reserved', stockRestored: false, reservationExpiresAt: { $lte: now } }).select('_id').limit(100);
  let released = 0;
  for (const candidate of expired) {
    const session = await mongoose.startSession();
    try {
      const didRelease = await session.withTransaction(async () => {
        const order = await Order.findOne({ _id: candidate._id, paymentMethod: 'razorpay', paymentStatus: 'unpaid', reservationStatus: 'reserved', stockRestored: false, reservationExpiresAt: { $lte: now } }).session(session);
        if (!order) return false;
        const payment = await Payment.findOne({ order: order._id, status: 'created' }).session(session);
        if (payment) { payment.status = 'failed'; await payment.save({ session }); }
        order.paymentStatus = 'failed';
        return releaseOrderReservation(order, session, 'Online payment reservation expired');
      });
      if (didRelease) released += 1;
    } finally {
      await session.endSession();
    }
  }
  return released;
}
